const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { VaultService, normalizeVaultData } = require('../electron/vault.cjs')

function mockSafeStorage(backend = 'secret-service') {
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => backend,
    encryptString: (value) => Buffer.from(`protected:${value}`, 'utf8'),
    decryptString: (value) => {
      const text = value.toString('utf8')
      if (!text.startsWith('protected:')) throw new Error('invalid protected value')
      return text.slice('protected:'.length)
    },
  }
}

async function createHarness(backend) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aaha-domain-vault-test-'))
  const service = new VaultService({
    app: {
      getPath: (name) => {
        assert.equal(name, 'userData')
        return root
      },
      getVersion: () => '0.2.0-beta.1',
      isPackaged: false,
    },
    safeStorage: mockSafeStorage(backend),
  })
  await service.initialize()
  return {
    root,
    service,
    async cleanup() {
      service.close()
      await fs.rm(root, { recursive: true, force: true })
    },
  }
}

test('main-process vault creates, verifies, saves, locks, and reopens encrypted state', async () => {
  const harness = await createHarness()
  try {
    const created = await harness.service.createProfile({
      name: 'Primary Profile',
      passphrase: 'correct horse battery staple',
      rememberUnlock: true,
    })
    assert.equal(created.data.version, 2)
    assert.equal(created.secureStorage.available, true)
    assert.equal(await harness.service.hasRememberedUnlock(created.profile.id), true)

    created.data.settings.autoLockMinutes = 30
    created.data.connections.push({
      id: 'connection-1',
      registrar: 'cloudflare',
      label: 'Synthetic Cloudflare',
      credentials: { apiToken: 'synthetic-secret' },
      status: 'untested',
      statusMessage: 'Synthetic only.',
      createdAt: '2026-08-05T12:00:00.000Z',
      updatedAt: '2026-08-05T12:00:00.000Z',
      enabled: true,
    })
    await harness.service.saveData(created.profile.id, created.data)
    harness.service.lockProfile(created.profile.id)
    await assert.rejects(
      harness.service.unlockProfile({
        profileId: created.profile.id,
        passphrase: 'incorrect passphrase value',
      }),
      /Unable to unlock/,
    )
    const reopened = await harness.service.unlockProfile({
      profileId: created.profile.id,
      passphrase: 'correct horse battery staple',
    })
    assert.equal(reopened.data.connections[0].label, 'Synthetic Cloudflare')
    assert.equal(reopened.data.connections[0].enabled, true)

    harness.service.lockProfile(created.profile.id)
    const remembered = await harness.service.unlockRemembered(created.profile.id)
    assert.equal(remembered.profile.id, created.profile.id)
  } finally {
    await harness.cleanup()
  }
})

test('legacy migration validates and reopens before authorizing legacy deletion', async () => {
  const source = await createHarness()
  const destination = await createHarness()
  try {
    const created = await source.service.createProfile({
      name: 'Legacy Profile',
      passphrase: 'legacy migration passphrase',
    })
    const exported = await source.service.exportProfile(created.profile.id)
    const migrated = await destination.service.migrateLegacyProfile({
      profile: exported.profile,
      passphrase: 'legacy migration passphrase',
    })
    assert.equal(migrated.legacyCanDelete, true)
    assert.equal(migrated.profile.name, 'Legacy Profile')
    assert.equal(destination.service.vaultStatus(migrated.profile.id).unlocked, true)
  } finally {
    await source.cleanup()
    await destination.cleanup()
  }
})

test('encrypted import rejects corruption and supports copy conflicts', async () => {
  const harness = await createHarness()
  try {
    const created = await harness.service.createProfile({
      name: 'Import Profile',
      passphrase: 'encrypted import passphrase',
    })
    const exported = await harness.service.exportProfile(created.profile.id)
    const copied = await harness.service.importProfile({
      payload: exported,
      passphrase: 'encrypted import passphrase',
      conflict: 'copy',
    })
    assert.equal(copied.imported, true)
    assert.notEqual(copied.profile.id, created.profile.id)

    const corrupt = JSON.parse(JSON.stringify(exported))
    const ciphertext = Buffer.from(corrupt.profile.vault.ciphertext, 'base64')
    ciphertext[0] ^= 0xff
    corrupt.profile.vault.ciphertext = ciphertext.toString('base64')
    await assert.rejects(
      harness.service.importProfile({
        payload: corrupt,
        passphrase: 'encrypted import passphrase',
        conflict: 'copy',
      }),
      /corrupt or the passphrase is incorrect/,
    )
  } finally {
    await harness.cleanup()
  }
})

test('plaintext Linux safeStorage disables remember unlock and diagnostics stay redacted', {
  skip: process.platform === 'win32',
}, async () => {
  const harness = await createHarness('basic_text')
  try {
    const status = harness.service.secureStorageStatus()
    assert.equal(status.available, false)
    assert.match(status.reason, /plaintext Linux backend/)
    const created = await harness.service.createProfile({
      name: 'Sensitive Profile Name',
      passphrase: 'sensitive synthetic passphrase',
    })
    await assert.rejects(
      harness.service.configureRememberUnlock(created.profile.id, true),
      /plaintext Linux backend/,
    )
    const diagnostics = await harness.service.diagnostics()
    const serialized = JSON.stringify(diagnostics)
    assert.equal(serialized.includes('Sensitive Profile Name'), false)
    assert.equal(serialized.includes('sensitive synthetic passphrase'), false)
  } finally {
    await harness.cleanup()
  }
})

test('schema normalization keeps unestablished health unknown and rejects duplicate connections', () => {
  const normalized = normalizeVaultData({
    version: 1,
    connections: [],
    domains: [{
      id: 'domain-1',
      name: 'example.test',
      registrar: 'ionos',
      connectionId: 'connection-1',
      nameservers: [],
      dnsManaged: true,
      tags: [],
      updatedAt: '2026-08-05T12:00:00.000Z',
      health: {},
    }],
    audit: [],
    settings: {},
  })
  assert.equal(normalized.version, 2)
  assert.equal(normalized.domains[0].health.dns, 'unknown')

  const duplicate = {
    ...normalized,
    connections: [
      {
        id: 'same', registrar: 'ionos', label: 'One', credentials: {}, status: 'untested',
        statusMessage: '', createdAt: '2026-08-05T12:00:00.000Z', updatedAt: '2026-08-05T12:00:00.000Z', enabled: true,
      },
      {
        id: 'same', registrar: 'ionos', label: 'Two', credentials: {}, status: 'untested',
        statusMessage: '', createdAt: '2026-08-05T12:00:00.000Z', updatedAt: '2026-08-05T12:00:00.000Z', enabled: true,
      },
    ],
  }
  assert.throws(() => normalizeVaultData(duplicate), /duplicate connection identifiers/)
})
