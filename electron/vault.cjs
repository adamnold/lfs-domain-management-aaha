const crypto = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { promisify } = require('node:util')

const pbkdf2 = promisify(crypto.pbkdf2)
const ITERATIONS = 250_000
const INDEX_VERSION = 2
const VAULT_VERSION = 2
const EXPORT_FORMAT = 'aaha-domain-vault-export'
const PROFILE_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/
const HEALTH_VALUES = new Set(['unknown', 'ok', 'warning', 'error'])

class VaultService {
  constructor({ app, safeStorage, onAutoLock = () => {} }) {
    this.app = app
    this.safeStorage = safeStorage
    this.onAutoLock = onAutoLock
    this.root = path.join(app.getPath('userData'), 'vault-v2')
    this.profilesDirectory = path.join(this.root, 'profiles')
    this.indexPath = path.join(this.root, 'profiles.json')
    this.rememberedPath = path.join(this.root, 'remembered-keys.json')
    this.migrationDirectory = path.join(this.root, 'migration-rollback')
    this.sessions = new Map()
    this.index = { version: INDEX_VERSION, profiles: [] }
    this.autoLockTimer = null
  }

  async initialize() {
    await fs.mkdir(this.profilesDirectory, { recursive: true, mode: 0o700 })
    await fs.mkdir(this.migrationDirectory, { recursive: true, mode: 0o700 })
    this.index = await this.#readIndex()
    this.autoLockTimer = setInterval(() => this.#lockExpiredSessions(), 15_000)
    this.autoLockTimer.unref?.()
  }

  close() {
    if (this.autoLockTimer) {
      clearInterval(this.autoLockTimer)
      this.autoLockTimer = null
    }
    for (const profileId of Array.from(this.sessions.keys())) {
      this.lockProfile(profileId)
    }
  }

  listProfiles() {
    return this.index.profiles.map(cloneJson)
  }

  inspectLegacyProfiles(raw) {
    if (typeof raw !== 'string' || raw.length > 20 * 1024 * 1024) {
      return []
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      return []
    }
    if (!Array.isArray(parsed)) {
      return []
    }
    const profiles = []
    for (const candidate of parsed.slice(0, 500)) {
      try {
        const record = validateLegacyProfile(candidate)
        profiles.push({
          id: record.id,
          name: record.name,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          legacy: true,
        })
      } catch {
        // Invalid legacy records are rejected without mutating renderer storage.
      }
    }
    return profiles
  }

  async createProfile({ name, passphrase, rememberUnlock = false }) {
    const normalizedName = validateProfileName(name)
    validatePassphrase(passphrase)
    const now = new Date().toISOString()
    const profile = {
      id: crypto.randomUUID(),
      name: normalizedName,
      createdAt: now,
      updatedAt: now,
    }
    const data = createEmptyVaultData()
    const salt = crypto.randomBytes(16)
    const key = await deriveKey(passphrase, salt)
    await this.#commitProfile(profile, data, key, salt)
    this.#setSession(profile.id, data, key, salt)
    if (rememberUnlock) {
      await this.#rememberKey(profile.id, key)
    }
    key.fill(0)
    return {
      profile: cloneJson(profile),
      data: cloneJson(data),
      secureStorage: this.secureStorageStatus(),
    }
  }

  async unlockProfile({ profileId, passphrase, rememberUnlock = false }) {
    validateProfileId(profileId)
    validatePassphrase(passphrase)
    const profile = this.#findProfile(profileId)
    const envelope = await this.#readEnvelope(profileId)
    const salt = decodeBase64(envelope.salt, 16, 'vault salt')
    const key = await deriveKey(passphrase, salt)
    let data
    try {
      data = decryptEnvelope(envelope, key)
    } catch {
      key.fill(0)
      throw new Error('Unable to unlock this profile. Check the passphrase or restore a valid backup.')
    }
    this.#setSession(profileId, data, key, salt)
    if (rememberUnlock) {
      await this.#rememberKey(profileId, key)
    }
    key.fill(0)
    return {
      profile: cloneJson(profile),
      data: cloneJson(data),
      secureStorage: this.secureStorageStatus(),
    }
  }

  async unlockRemembered(profileId) {
    validateProfileId(profileId)
    const secure = this.secureStorageStatus()
    if (!secure.available) {
      throw new Error(secure.reason)
    }
    const remembered = await this.#readRememberedKeys()
    const protectedKey = remembered.keys[profileId]
    if (typeof protectedKey !== 'string') {
      throw new Error('No device-protected unlock key is stored for this profile.')
    }
    let key
    try {
      const value = this.safeStorage.decryptString(Buffer.from(protectedKey, 'base64'))
      key = decodeBase64(value, 32, 'remembered unlock key')
    } catch {
      throw new Error('The device-protected unlock key could not be decrypted.')
    }
    const envelope = await this.#readEnvelope(profileId)
    const salt = decodeBase64(envelope.salt, 16, 'vault salt')
    let data
    try {
      data = decryptEnvelope(envelope, key)
    } catch {
      key.fill(0)
      throw new Error('The remembered unlock key no longer matches this vault.')
    }
    const profile = this.#findProfile(profileId)
    this.#setSession(profileId, data, key, salt)
    key.fill(0)
    return { profile: cloneJson(profile), data: cloneJson(data), secureStorage: secure }
  }

  async migrateLegacyProfile({ profile: rawProfile, passphrase, rememberUnlock = false }) {
    validatePassphrase(passphrase)
    const legacy = validateLegacyProfile(rawProfile)
    if (this.index.profiles.some((profile) => profile.id === legacy.id)) {
      const unlocked = await this.unlockProfile({ profileId: legacy.id, passphrase, rememberUnlock })
      return { ...unlocked, legacyCanDelete: true }
    }

    const legacySalt = decodeBase64(legacy.vault.salt, 16, 'legacy vault salt')
    const legacyKey = await deriveKey(passphrase, legacySalt)
    let data
    try {
      data = decryptEnvelope(legacy.vault, legacyKey)
    } catch {
      legacyKey.fill(0)
      throw new Error('Unable to unlock the legacy profile. Its rollback copy was not changed.')
    }
    legacyKey.fill(0)

    const rollbackPath = path.join(this.migrationDirectory, `${legacy.id}.legacy.json`)
    await atomicWriteJson(rollbackPath, legacy)
    const profile = {
      id: legacy.id,
      name: legacy.name,
      createdAt: legacy.createdAt,
      updatedAt: new Date().toISOString(),
    }
    const salt = crypto.randomBytes(16)
    const key = await deriveKey(passphrase, salt)
    await this.#commitProfile(profile, data, key, salt)

    // Prove the new main-process vault can be reopened before authorizing the
    // renderer to remove its legacy localStorage record.
    key.fill(0)
    const reopened = await this.unlockProfile({ profileId: profile.id, passphrase, rememberUnlock })
    await fs.rm(rollbackPath, { force: true })
    return { ...reopened, legacyCanDelete: true }
  }

  lockProfile(profileId) {
    validateProfileId(profileId)
    const session = this.sessions.get(profileId)
    if (session) {
      session.key.fill(0)
      session.salt.fill(0)
      this.sessions.delete(profileId)
    }
    return { profileId, unlocked: false }
  }

  vaultStatus(profileId) {
    validateProfileId(profileId)
    const session = this.sessions.get(profileId)
    return {
      profileId,
      unlocked: Boolean(session),
      remembered: false,
      secureStorage: this.secureStorageStatus(),
    }
  }

  async hasRememberedUnlock(profileId) {
    validateProfileId(profileId)
    const remembered = await this.#readRememberedKeys()
    return Boolean(remembered.keys[profileId]) && this.secureStorageStatus().available
  }

  getData(profileId) {
    const session = this.#requireSession(profileId)
    this.#touch(session)
    return cloneJson(session.data)
  }

  async saveData(profileId, rawData) {
    const session = this.#requireSession(profileId)
    const data = normalizeVaultData(rawData)
    const profile = this.#findProfile(profileId)
    const updatedProfile = { ...profile, updatedAt: new Date().toISOString() }
    await this.#commitProfile(updatedProfile, data, session.key, session.salt)
    session.data = data
    this.#touch(session)
    return { profile: cloneJson(updatedProfile), data: cloneJson(data) }
  }

  async renameProfile(profileId, name) {
    const profile = this.#findProfile(profileId)
    const renamed = {
      ...profile,
      name: validateProfileName(name),
      updatedAt: new Date().toISOString(),
    }
    const nextIndex = {
      version: INDEX_VERSION,
      profiles: this.index.profiles.map((candidate) =>
        candidate.id === profileId ? renamed : candidate,
      ),
    }
    await atomicWriteJson(this.indexPath, nextIndex)
    this.index = nextIndex
    return cloneJson(renamed)
  }

  async configureRememberUnlock(profileId, enabled) {
    if (!enabled) {
      await this.#forgetKey(profileId)
      return { remembered: false, secureStorage: this.secureStorageStatus() }
    }
    const session = this.#requireSession(profileId)
    await this.#rememberKey(profileId, session.key)
    this.#touch(session)
    return { remembered: true, secureStorage: this.secureStorageStatus() }
  }

  async deleteProfile(profileId) {
    validateProfileId(profileId)
    this.lockProfile(profileId)
    const existing = this.#findProfile(profileId)
    const nextIndex = {
      version: INDEX_VERSION,
      profiles: this.index.profiles.filter((profile) => profile.id !== profileId),
    }
    await atomicWriteJson(this.indexPath, nextIndex)
    this.index = nextIndex
    await fs.rm(this.#profilePath(profileId), { force: true })
    await fs.rm(`${this.#profilePath(profileId)}.previous`, { force: true })
    await this.#forgetKey(profileId)
    return { deleted: true, profile: cloneJson(existing) }
  }

  async exportProfile(profileId) {
    const profile = this.#findProfile(profileId)
    const vault = await this.#readEnvelope(profileId)
    return {
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: { ...cloneJson(profile), vault },
    }
  }

  async importProfile({ payload, passphrase, conflict = 'copy' }) {
    if (!payload || payload.format !== EXPORT_FORMAT || payload.version !== 1) {
      throw new Error('This file is not a supported encrypted AAHA domain-vault export.')
    }
    const imported = validateLegacyProfile(payload.profile)
    validatePassphrase(passphrase)
    const salt = decodeBase64(imported.vault.salt, 16, 'imported vault salt')
    const key = await deriveKey(passphrase, salt)
    let data
    try {
      data = decryptEnvelope(imported.vault, key)
    } catch {
      key.fill(0)
      throw new Error('The encrypted import is corrupt or the passphrase is incorrect.')
    }
    key.fill(0)

    const hasConflict = this.index.profiles.some((profile) => profile.id === imported.id)
    if (hasConflict && conflict === 'skip') {
      return { imported: false, skipped: true, conflict: true }
    }
    if (hasConflict && conflict !== 'copy' && conflict !== 'replace') {
      throw new Error('Choose copy, replace, or skip for the conflicting profile.')
    }
    if (hasConflict && conflict === 'replace') {
      await this.deleteProfile(imported.id)
    }

    const now = new Date().toISOString()
    const profile = {
      id: hasConflict && conflict === 'copy' ? crypto.randomUUID() : imported.id,
      name: hasConflict && conflict === 'copy' ? `${imported.name} (Imported)` : imported.name,
      createdAt: hasConflict && conflict === 'copy' ? now : imported.createdAt,
      updatedAt: now,
    }
    const newSalt = crypto.randomBytes(16)
    const newKey = await deriveKey(passphrase, newSalt)
    await this.#commitProfile(profile, data, newKey, newSalt)
    newKey.fill(0)
    newSalt.fill(0)
    return { imported: true, skipped: false, conflict: hasConflict, profile: cloneJson(profile) }
  }

  secureStorageStatus() {
    try {
      if (!this.safeStorage?.isEncryptionAvailable()) {
        return { available: false, backend: 'unavailable', reason: 'Operating-system secure storage is unavailable.' }
      }
      const backend =
        process.platform === 'linux' && typeof this.safeStorage.getSelectedStorageBackend === 'function'
          ? this.safeStorage.getSelectedStorageBackend()
          : process.platform === 'win32'
            ? 'dpapi'
            : process.platform === 'darwin'
              ? 'keychain'
              : 'platform'
      if (process.platform === 'linux' && backend === 'basic_text') {
        return {
          available: false,
          backend,
          reason: 'Remember unlock is disabled because Electron selected its insecure plaintext Linux backend.',
        }
      }
      return { available: true, backend, reason: '' }
    } catch {
      return { available: false, backend: 'error', reason: 'Secure-storage backend detection failed.' }
    }
  }

  async diagnostics() {
    const secure = this.secureStorageStatus()
    const remembered = await this.#readRememberedKeys()
    return {
      format: 'aaha-domain-diagnostics',
      version: 1,
      generatedAt: new Date().toISOString(),
      appVersion: this.app.getVersion(),
      platform: process.platform,
      architecture: process.arch,
      packaged: this.app.isPackaged,
      profileCount: this.index.profiles.length,
      unlockedProfileCount: this.sessions.size,
      rememberedProfileCount: Object.keys(remembered.keys).length,
      secureStorage: secure,
      redaction: 'Profile names, domains, registrar identifiers, credentials, paths, and vault contents are omitted.',
    }
  }

  async deleteAllLocalData(confirmation) {
    if (confirmation !== 'DELETE ALL LOCAL DATA') {
      throw new Error('The complete local-data deletion confirmation did not match.')
    }
    this.close()
    await fs.rm(this.root, { recursive: true, force: true })
    this.index = { version: INDEX_VERSION, profiles: [] }
    await fs.mkdir(this.profilesDirectory, { recursive: true, mode: 0o700 })
    await fs.mkdir(this.migrationDirectory, { recursive: true, mode: 0o700 })
    this.autoLockTimer = setInterval(() => this.#lockExpiredSessions(), 15_000)
    this.autoLockTimer.unref?.()
    return { deleted: true }
  }

  #findProfile(profileId) {
    validateProfileId(profileId)
    const profile = this.index.profiles.find((candidate) => candidate.id === profileId)
    if (!profile) {
      throw new Error('Profile not found.')
    }
    return profile
  }

  #requireSession(profileId) {
    validateProfileId(profileId)
    const session = this.sessions.get(profileId)
    if (!session) {
      throw new Error('The profile is locked. Unlock it again before continuing.')
    }
    return session
  }

  #setSession(profileId, data, key, salt) {
    this.lockProfile(profileId)
    this.sessions.set(profileId, {
      data: normalizeVaultData(data),
      key: Buffer.from(key),
      salt: Buffer.from(salt),
      lastAccessAt: Date.now(),
    })
  }

  #touch(session) {
    session.lastAccessAt = Date.now()
  }

  #lockExpiredSessions() {
    const now = Date.now()
    for (const [profileId, session] of this.sessions.entries()) {
      const minutes = session.data.settings.autoLockMinutes
      if (minutes > 0 && now - session.lastAccessAt >= minutes * 60_000) {
        this.lockProfile(profileId)
        this.onAutoLock(profileId)
      }
    }
  }

  #profilePath(profileId) {
    validateProfileId(profileId)
    return path.join(this.profilesDirectory, `${profileId}.vault.json`)
  }

  async #readIndex() {
    try {
      const value = JSON.parse(await fs.readFile(this.indexPath, 'utf8'))
      if (value?.version !== INDEX_VERSION || !Array.isArray(value.profiles)) {
        throw new Error('Unsupported profile index schema.')
      }
      return {
        version: INDEX_VERSION,
        profiles: value.profiles.map(validateProfileMetadata),
      }
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return { version: INDEX_VERSION, profiles: [] }
      }
      throw new Error(`The local profile index is invalid: ${error.message}`)
    }
  }

  async #readEnvelope(profileId) {
    try {
      return validateEnvelope(JSON.parse(await fs.readFile(this.#profilePath(profileId), 'utf8')))
    } catch (error) {
      if (error?.code === 'ENOENT') {
        throw new Error('The encrypted profile vault file is missing.')
      }
      throw error
    }
  }

  async #commitProfile(profile, data, key, salt) {
    const validatedProfile = validateProfileMetadata(profile)
    const validatedData = normalizeVaultData(data)
    const envelope = encryptEnvelope(validatedData, key, salt)
    const profilePath = this.#profilePath(validatedProfile.id)
    await atomicWriteVerifiedVault(profilePath, envelope, key)

    const profiles = this.index.profiles.some((item) => item.id === validatedProfile.id)
      ? this.index.profiles.map((item) => (item.id === validatedProfile.id ? validatedProfile : item))
      : [...this.index.profiles, validatedProfile]
    const nextIndex = { version: INDEX_VERSION, profiles }
    await atomicWriteJson(this.indexPath, nextIndex)
    this.index = nextIndex
  }

  async #rememberKey(profileId, key) {
    const secure = this.secureStorageStatus()
    if (!secure.available) {
      throw new Error(secure.reason)
    }
    const remembered = await this.#readRememberedKeys()
    remembered.keys[profileId] = this.safeStorage.encryptString(key.toString('base64')).toString('base64')
    await atomicWriteJson(this.rememberedPath, remembered)
  }

  async #forgetKey(profileId) {
    const remembered = await this.#readRememberedKeys()
    if (remembered.keys[profileId]) {
      delete remembered.keys[profileId]
      await atomicWriteJson(this.rememberedPath, remembered)
    }
  }

  async #readRememberedKeys() {
    try {
      const value = JSON.parse(await fs.readFile(this.rememberedPath, 'utf8'))
      if (value?.version !== 1 || !isStringRecord(value.keys)) {
        throw new Error('Invalid remembered-key index.')
      }
      return value
    } catch (error) {
      if (error?.code === 'ENOENT') {
        return { version: 1, keys: {} }
      }
      throw new Error(`The remembered-unlock store is invalid: ${error.message}`)
    }
  }
}

function createEmptyVaultData() {
  return {
    version: VAULT_VERSION,
    connections: [],
    domains: [],
    audit: [],
    settings: {
      expiryWarningDays: 30,
      enableLocalAlerts: true,
      syncOnUnlock: false,
      autoLockMinutes: 15,
      rememberUnlock: false,
    },
  }
}

function normalizeVaultData(raw) {
  if (!isPlainObject(raw) || (raw.version !== 1 && raw.version !== VAULT_VERSION)) {
    throw new Error('The decrypted vault uses an unsupported schema version.')
  }
  const connections = requireArray(raw.connections, 'connections', 5_000).map(normalizeConnection)
  const connectionIds = new Set(connections.map((connection) => connection.id))
  if (connectionIds.size !== connections.length) {
    throw new Error('The vault contains duplicate connection identifiers.')
  }
  const domains = requireArray(raw.domains, 'domains', 200_000).map(normalizeDomain)
  const audit = requireArray(raw.audit, 'audit', 100_000).map(normalizeAuditEvent)
  const settings = isPlainObject(raw.settings) ? raw.settings : {}
  return {
    version: VAULT_VERSION,
    connections,
    domains,
    audit,
    settings: {
      expiryWarningDays: boundedInteger(settings.expiryWarningDays, 1, 365, 30),
      enableLocalAlerts: settings.enableLocalAlerts !== false,
      syncOnUnlock: settings.syncOnUnlock === true,
      autoLockMinutes: boundedInteger(settings.autoLockMinutes, 0, 1_440, 15),
      rememberUnlock: settings.rememberUnlock === true,
    },
  }
}

function normalizeConnection(value) {
  if (!isPlainObject(value)) throw new Error('A registrar connection is invalid.')
  return {
    id: validateIdentifier(value.id, 'connection identifier'),
    registrar: requireShortString(value.registrar, 'registrar', 64),
    label: requireShortString(value.label, 'connection label', 200),
    credentials: validateCredentials(value.credentials),
    status: ['untested', 'healthy', 'error'].includes(value.status) ? value.status : 'untested',
    statusMessage: optionalString(value.statusMessage, 2_000),
    createdAt: validateIso(value.createdAt, 'connection creation date'),
    updatedAt: validateIso(value.updatedAt, 'connection update date'),
    lastCheckedAt: value.lastCheckedAt ? validateIso(value.lastCheckedAt, 'connection check date') : undefined,
    enabled: value.enabled !== false,
  }
}

function normalizeDomain(value) {
  if (!isPlainObject(value)) throw new Error('A managed-domain record is invalid.')
  const health = isPlainObject(value.health) ? value.health : {}
  return {
    id: validateIdentifier(value.id, 'domain identifier'),
    name: requireShortString(value.name, 'domain name', 253).toLowerCase(),
    registrar: requireShortString(value.registrar, 'domain registrar', 64),
    connectionId: validateIdentifier(value.connectionId, 'domain connection identifier'),
    expiresAt: value.expiresAt ? validateIso(value.expiresAt, 'domain expiration date') : undefined,
    autoRenew: typeof value.autoRenew === 'boolean' ? value.autoRenew : undefined,
    nameservers: requireArray(value.nameservers, 'nameservers', 100).map((item) => requireShortString(item, 'nameserver', 253)),
    dnsManaged: value.dnsManaged === true,
    tags: requireArray(value.tags, 'domain tags', 100).map((item) => requireShortString(item, 'domain tag', 200)),
    updatedAt: validateIso(value.updatedAt, 'domain update date'),
    health: {
      dns: HEALTH_VALUES.has(health.dns) ? health.dns : 'unknown',
      ssl: HEALTH_VALUES.has(health.ssl) ? health.ssl : 'unknown',
      mail: HEALTH_VALUES.has(health.mail) ? health.mail : 'unknown',
      security: HEALTH_VALUES.has(health.security) ? health.security : 'unknown',
    },
  }
}

function normalizeAuditEvent(value) {
  if (!isPlainObject(value)) throw new Error('An audit event is invalid.')
  return {
    id: validateIdentifier(value.id, 'audit identifier'),
    at: validateIso(value.at, 'audit date'),
    action: requireShortString(value.action, 'audit action', 200),
    target: optionalString(value.target, 500),
    detail: optionalString(value.detail, 4_000),
  }
}

function validateProfileMetadata(value) {
  if (!isPlainObject(value)) throw new Error('Profile metadata is invalid.')
  return {
    id: validateIdentifier(value.id, 'profile identifier'),
    name: validateProfileName(value.name),
    createdAt: validateIso(value.createdAt, 'profile creation date'),
    updatedAt: validateIso(value.updatedAt, 'profile update date'),
  }
}

function validateLegacyProfile(value) {
  const profile = validateProfileMetadata(value)
  return { ...profile, vault: validateEnvelope(value.vault) }
}

function validateEnvelope(value) {
  if (!isPlainObject(value) || ![1, VAULT_VERSION].includes(value.version)) {
    throw new Error('The encrypted vault envelope version is unsupported.')
  }
  if (value.algorithm !== 'AES-GCM' || value.kdf !== 'PBKDF2-SHA-256' || value.iterations !== ITERATIONS) {
    throw new Error('The encrypted vault algorithm parameters are unsupported.')
  }
  decodeBase64(value.salt, 16, 'vault salt')
  decodeBase64(value.iv, 12, 'vault IV')
  decodeBase64(value.ciphertext, 17, 'vault ciphertext', true)
  return {
    version: value.version,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA-256',
    iterations: ITERATIONS,
    salt: value.salt,
    iv: value.iv,
    ciphertext: value.ciphertext,
  }
}

async function deriveKey(passphrase, salt) {
  return Buffer.from(await pbkdf2(passphrase, salt, ITERATIONS, 32, 'sha256'))
}

function encryptEnvelope(data, key, salt) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(normalizeVaultData(data)), 'utf8'), cipher.final()])
  const combined = Buffer.concat([ciphertext, cipher.getAuthTag()])
  return {
    version: VAULT_VERSION,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA-256',
    iterations: ITERATIONS,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: combined.toString('base64'),
  }
}

function decryptEnvelope(rawEnvelope, key) {
  const envelope = validateEnvelope(rawEnvelope)
  const iv = decodeBase64(envelope.iv, 12, 'vault IV')
  const combined = decodeBase64(envelope.ciphertext, 17, 'vault ciphertext', true)
  const tag = combined.subarray(combined.length - 16)
  const ciphertext = combined.subarray(0, combined.length - 16)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  return normalizeVaultData(JSON.parse(plaintext))
}

async function atomicWriteVerifiedVault(targetPath, envelope, key) {
  const temporaryPath = `${targetPath}.${process.pid}.${crypto.randomUUID()}.candidate`
  await atomicWriteJson(temporaryPath, envelope, false)
  const candidate = validateEnvelope(JSON.parse(await fs.readFile(temporaryPath, 'utf8')))
  decryptEnvelope(candidate, key)
  try {
    await fs.copyFile(targetPath, `${targetPath}.previous`)
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  await fs.rename(temporaryPath, targetPath)
}

async function atomicWriteJson(targetPath, value, rename = true) {
  await fs.mkdir(path.dirname(targetPath), { recursive: true, mode: 0o700 })
  const temporaryPath = rename
    ? `${targetPath}.${process.pid}.${crypto.randomUUID()}.tmp`
    : targetPath
  const handle = await fs.open(temporaryPath, 'w', 0o600)
  try {
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  if (rename) {
    await fs.rename(temporaryPath, targetPath)
  }
}

function validateCredentials(value) {
  if (!isStringRecord(value) || Object.keys(value).length > 100) {
    throw new Error('Registrar credentials must be a bounded string record.')
  }
  const result = {}
  for (const [key, credential] of Object.entries(value)) {
    const normalizedKey = requireShortString(key, 'credential key', 100)
    result[normalizedKey] = optionalString(credential, 20_000)
  }
  return result
}

function validateProfileName(value) {
  const name = requireShortString(value, 'profile name', 80).trim()
  if (name.length < 2) throw new Error('Profile name must contain at least two characters.')
  return name
}

function validatePassphrase(value) {
  if (typeof value !== 'string' || value.length < 10 || value.length > 1_024) {
    throw new Error('The vault passphrase must contain 10 to 1,024 characters.')
  }
}

function validateProfileId(value) {
  return validateIdentifier(value, 'profile identifier')
}

function validateIdentifier(value, label) {
  if (typeof value !== 'string' || !PROFILE_ID_PATTERN.test(value)) {
    throw new Error(`The ${label} is invalid.`)
  }
  return value
}

function validateIso(value, label) {
  if (typeof value !== 'string' || value.length > 64 || Number.isNaN(Date.parse(value))) {
    throw new Error(`The ${label} is invalid.`)
  }
  return new Date(value).toISOString()
}

function requireShortString(value, label, maximum) {
  if (typeof value !== 'string' || value.length === 0 || value.length > maximum) {
    throw new Error(`The ${label} is invalid.`)
  }
  return value
}

function optionalString(value, maximum) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.length > maximum) throw new Error('A vault string value is invalid.')
  return value
}

function requireArray(value, label, maximum) {
  if (!Array.isArray(value) || value.length > maximum) {
    throw new Error(`The vault ${label} collection is invalid.`)
  }
  return value
}

function boundedInteger(value, minimum, maximum, fallback) {
  return Number.isInteger(value) && value >= minimum && value <= maximum ? value : fallback
}

function decodeBase64(value, expectedMinimum, label, minimumOnly = false) {
  if (typeof value !== 'string' || value.length > 50 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error(`The ${label} is invalid.`)
  }
  const decoded = Buffer.from(value, 'base64')
  if ((minimumOnly && decoded.length < expectedMinimum) || (!minimumOnly && decoded.length !== expectedMinimum)) {
    throw new Error(`The ${label} has an invalid length.`)
  }
  return decoded
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

function isStringRecord(value) {
  return isPlainObject(value) && Object.values(value).every((item) => typeof item === 'string')
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value))
}

module.exports = {
  EXPORT_FORMAT,
  VaultService,
  createEmptyVaultData,
  decryptEnvelope,
  encryptEnvelope,
  normalizeVaultData,
  validateEnvelope,
}
