import type {
  LegacyProfileRecord,
  ProfileRecord,
  ProfileSession,
  ProfileVaultData,
  SecureStorageStatus,
  VaultStatus,
} from '../types'

const PROFILES_KEY = 'lfs-domain-management-aaha:profiles:v1'
const LEGACY_PROFILES_KEY = 'domain-desk:profiles:v1'
const LEGACY_KEYS = [PROFILES_KEY, LEGACY_PROFILES_KEY]

function bridge() {
  const value = window.localFirstDomainManagement
  if (!value) {
    throw new Error('Encrypted profiles are available only in the Electron desktop application.')
  }
  return value
}

export async function loadProfiles(): Promise<ProfileRecord[]> {
  if (!window.localFirstDomainManagement) {
    return []
  }
  const current = await bridge().listProfiles()
  const byId = new Map(current.map((profile) => [profile.id, profile]))
  for (const key of LEGACY_KEYS) {
    const raw = localStorage.getItem(key)
    if (!raw) continue
    const inspected = await bridge().inspectLegacyProfiles(raw)
    for (const profile of inspected) {
      if (!byId.has(profile.id)) {
        byId.set(profile.id, { ...profile, legacy: true, remembered: false })
      }
    }
  }
  return Array.from(byId.values()).sort((left, right) => left.name.localeCompare(right.name))
}

export async function createProfile(
  name: string,
  passphrase: string,
  rememberUnlock = false,
): Promise<ProfileSession> {
  return bridge().createProfile({ name, passphrase, rememberUnlock })
}

export async function unlockProfile(
  profileId: string,
  passphrase: string,
  rememberUnlock = false,
): Promise<ProfileSession> {
  try {
    return await bridge().unlockProfile({ profileId, passphrase, rememberUnlock })
  } catch (error) {
    const legacy = findLegacyProfile(profileId)
    if (!legacy || !(error instanceof Error) || !error.message.includes('Profile not found')) {
      throw error
    }
    const migrated = await bridge().migrateLegacyProfile({
      profile: legacy,
      passphrase,
      rememberUnlock,
    })
    if (migrated.legacyCanDelete) {
      removeMigratedLegacyProfile(profileId)
    }
    return migrated
  }
}

export async function unlockRemembered(profileId: string): Promise<ProfileSession> {
  return bridge().unlockRemembered(profileId)
}

export async function saveProfileSession(session: ProfileSession): Promise<ProfileSession> {
  const result = await bridge().saveVaultData(session.profile.id, session.data)
  return { ...session, ...result }
}

export async function lockProfile(profileId: string): Promise<void> {
  await bridge().lockProfile(profileId)
}

export async function getVaultStatus(profileId: string): Promise<VaultStatus> {
  return bridge().vaultStatus(profileId)
}

export async function renameProfile(profileId: string, name: string): Promise<ProfileRecord> {
  return bridge().renameProfile(profileId, name)
}

export async function deleteProfile(profileId: string): Promise<void> {
  await bridge().deleteProfile(profileId)
}

export async function configureRememberUnlock(
  profileId: string,
  enabled: boolean,
): Promise<{ remembered: boolean; secureStorage: SecureStorageStatus }> {
  return bridge().configureRememberUnlock(profileId, enabled)
}

export async function secureStorageStatus(): Promise<SecureStorageStatus> {
  return bridge().secureStorageStatus()
}

export async function exportEncryptedVault(profileId: string) {
  return bridge().exportVault(profileId)
}

export async function importEncryptedVault(passphrase: string, conflict: 'copy' | 'replace' | 'skip') {
  return bridge().importVault({ passphrase, conflict })
}

export async function exportRedactedDiagnostics() {
  return bridge().exportDiagnostics()
}

export async function deleteAllLocalData(confirmation: string) {
  const result = await bridge().deleteAllLocalData(confirmation)
  for (const key of LEGACY_KEYS) {
    localStorage.removeItem(key)
  }
  return result
}

export function onVaultAutoLocked(callback: (profileId: string) => void): () => void {
  return bridge().onVaultAutoLocked(({ profileId }) => callback(profileId))
}

function findLegacyProfile(profileId: string): LegacyProfileRecord | null {
  for (const key of LEGACY_KEYS) {
    const raw = localStorage.getItem(key)
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) continue
      const candidate = parsed.find(
        (value): value is LegacyProfileRecord =>
          Boolean(value) && typeof value === 'object' && (value as { id?: unknown }).id === profileId,
      )
      if (candidate) return candidate
    } catch {
      // The main process performs authoritative validation; malformed legacy
      // values remain untouched for manual recovery.
    }
  }
  return null
}

function removeMigratedLegacyProfile(profileId: string): void {
  for (const key of LEGACY_KEYS) {
    const raw = localStorage.getItem(key)
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) continue
      const remaining = parsed.filter(
        (value) => !value || typeof value !== 'object' || (value as { id?: unknown }).id !== profileId,
      )
      if (remaining.length === parsed.length) continue
      if (remaining.length === 0) {
        localStorage.removeItem(key)
      } else {
        localStorage.setItem(key, JSON.stringify(remaining))
      }
    } catch {
      // Do not alter an unreadable rollback value.
    }
  }
}

export type { ProfileSession, ProfileVaultData }
