import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  Check,
  Database,
  Download,
  Edit3,
  Globe2,
  KeyRound,
  Lock,
  Plus,
  RefreshCcw,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react'
import './App.css'
import { createAuditEvent } from './lib/audit'
import {
  autoRenewLabel,
  connectionNoticeTone,
  formatDateSafe,
  isExpiredOrExpiringSoon,
  syncNoticeTone,
  type NoticeTone,
} from './lib/domainPresentation'
import {
  configureRememberUnlock,
  createProfile,
  deleteAllLocalData,
  deleteProfile,
  exportEncryptedVault,
  exportRedactedDiagnostics,
  importEncryptedVault,
  loadProfiles,
  lockProfile,
  onVaultAutoLocked,
  renameProfile,
  saveProfileSession,
  secureStorageStatus,
  unlockRemembered,
  unlockProfile,
  type ProfileSession,
} from './lib/profileStore'
import { registrarCatalog, getRegistrar } from './registrars/catalog'
import {
  getPublicIp,
  getRuntimeMode,
  syncRegistrarConnection,
  syncRegistrarDomains,
  testRegistrarConnection,
} from './registrars/runtime'
import type {
  CapabilityKey,
  ConnectionStatus,
  DomainSyncResult,
  ManagedDomain,
  ProfileRecord,
  ProfileVaultData,
  RegistrarConnection,
  RegistrarId,
  RuntimeMode,
  SecureStorageStatus,
} from './types'

type ViewId = 'overview' | 'connections' | 'domains' | 'health' | 'audit' | 'settings'

type Notice = {
  tone: NoticeTone
  message: string
}

const navigation: Array<{ id: ViewId; label: string; icon: typeof Globe2 }> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'connections', label: 'Connections', icon: KeyRound },
  { id: 'domains', label: 'Domains', icon: Globe2 },
  { id: 'health', label: 'Health', icon: ShieldCheck },
  { id: 'audit', label: 'Audit', icon: Database },
  { id: 'settings', label: 'Security Settings', icon: Settings },
]

const initialRuntime: RuntimeMode = { shell: 'browser' }
const initialRegistrar = registrarCatalog[0].id

function App() {
  const [profiles, setProfiles] = useState<ProfileRecord[]>([])
  const [profilesLoading, setProfilesLoading] = useState(Boolean(window.localFirstDomainManagement))
  const [session, setSession] = useState<ProfileSession | null>(null)
  const [view, setView] = useState<ViewId>('overview')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [runtime, setRuntime] = useState<RuntimeMode>(initialRuntime)
  const [isSyncing, setIsSyncing] = useState(false)
  const [secureStorage, setSecureStorage] = useState<SecureStorageStatus>({
    available: false,
    backend: 'unavailable',
    reason: 'Secure storage has not been checked yet.',
  })

  useEffect(() => {
    getRuntimeMode().then(setRuntime).catch(() => setRuntime(initialRuntime))
    if (!window.localFirstDomainManagement) {
      return
    }
    Promise.all([loadProfiles(), secureStorageStatus()])
      .then(([loadedProfiles, storage]) => {
        setProfiles(loadedProfiles)
        setSecureStorage(storage)
      })
      .catch((caught) => {
        setNotice({
          tone: 'error',
          message: caught instanceof Error ? caught.message : 'Unable to load encrypted profiles.',
        })
      })
      .finally(() => setProfilesLoading(false))
  }, [])

  useEffect(() => {
    if (!window.localFirstDomainManagement) return undefined
    return onVaultAutoLocked((profileId) => {
      if (session?.profile.id === profileId) {
        setSession(null)
        setNotice({ tone: 'neutral', message: 'Profile locked after the configured idle period.' })
      }
    })
  }, [session?.profile.id])

  async function refreshProfiles() {
    const loaded = await loadProfiles()
    setProfiles(loaded)
    return loaded
  }

  async function activateUnlockedSession(nextSession: ProfileSession, message: string) {
    setSession(nextSession)
    setView('overview')
    setNotice({ tone: 'success', message })
    const enabledConnections = nextSession.data.connections.filter((connection) => connection.enabled)
    if (!nextSession.data.settings.syncOnUnlock || enabledConnections.length === 0) return
    setIsSyncing(true)
    try {
      const result = await syncRegistrarDomains(enabledConnections)
      const synchronized = await saveProfileSession({
        ...nextSession,
        data: applySyncResult(nextSession.data, result, nextSession.profile.name),
      })
      setSession(synchronized)
      setNotice({ tone: syncNoticeTone(result), message: `Unlock sync: ${syncSummary(result)}` })
    } catch (caught) {
      setNotice({
        tone: 'error',
        message: caught instanceof Error ? caught.message : 'Unlock synchronization failed.',
      })
    } finally {
      setIsSyncing(false)
    }
  }

  async function handleCreateProfile(name: string, passphrase: string, rememberUnlock: boolean) {
    const nextSession = await createProfile(name, passphrase, rememberUnlock)
    await refreshProfiles()
    await activateUnlockedSession(nextSession, `Profile "${name}" created and unlocked.`)
  }

  async function handleUnlockProfile(profileId: string, passphrase: string, rememberUnlock: boolean) {
    const nextSession = await unlockProfile(profileId, passphrase, rememberUnlock)
    await refreshProfiles()
    await activateUnlockedSession(nextSession, `Profile "${nextSession.profile.name}" unlocked.`)
  }

  async function handleRememberedUnlock(profileId: string) {
    const nextSession = await unlockRemembered(profileId)
    await activateUnlockedSession(
      nextSession,
      `Profile "${nextSession.profile.name}" unlocked by this device.`,
    )
  }

  async function persistData(
    updater: (data: ProfileVaultData) => ProfileVaultData,
    nextNotice?: Notice,
  ) {
    if (!session) {
      return
    }
    const nextSession = await saveProfileSession({
      ...session,
      data: updater(session.data),
    })
    setSession(nextSession)
    await refreshProfiles()
    if (nextNotice) {
      setNotice(nextNotice)
    }
  }

  if (!session) {
    return (
      <LockedProfiles
        profiles={profiles}
        loading={profilesLoading}
        secureStorage={secureStorage}
        notice={notice}
        onCreateProfile={handleCreateProfile}
        onUnlockProfile={handleUnlockProfile}
        onRememberedUnlock={handleRememberedUnlock}
        onImport={async (passphrase, conflict) => {
          const result = await importEncryptedVault(passphrase, conflict)
          await refreshProfiles()
          setNotice({
            tone: result.imported ? 'success' : 'neutral',
            message: result.canceled
              ? 'Encrypted import cancelled.'
              : result.skipped
                ? 'Conflicting encrypted profile was skipped.'
                : 'Encrypted profile imported.',
          })
        }}
      />
    )
  }

  const data = session.data
  const activeProfileName = session.profile.name
  const expiringSoon = data.domains.filter((domain) =>
    isExpiredOrExpiringSoon(domain.expiresAt, data.settings.expiryWarningDays),
  )
  const unhealthy = data.domains.filter((domain) =>
    Object.values(domain.health).some((status) => status === 'warning' || status === 'error'),
  )

  async function addConnection(connection: RegistrarConnection) {
    await persistData(
      (current) => ({
        ...current,
        connections: [...current.connections, connection],
        audit: [
          createAuditEvent(
            'connection.created',
            connection.label,
            `${getRegistrar(connection.registrar).name} credentials saved in the encrypted profile vault.`,
          ),
          ...current.audit,
        ],
      }),
      { tone: 'success', message: `${connection.label} saved locally.` },
    )
  }

  async function testConnection(connection: RegistrarConnection) {
    try {
      const result = await testRegistrarConnection(connection)
      const status = connectionStatusFromResult(result.ok, result.message)
      await persistData(
        (current) => ({
          ...current,
          connections: current.connections.map((candidate) =>
            candidate.id === connection.id
              ? {
                  ...candidate,
                  status,
                  statusMessage: result.message,
                  lastCheckedAt: result.checkedAt,
                  updatedAt: result.checkedAt,
                }
              : candidate,
          ),
          audit: [
            createAuditEvent(
              'connection.tested',
              connection.label,
              `${getRegistrar(connection.registrar).name}: ${result.message}`,
            ),
            ...current.audit,
          ],
        }),
        { tone: connectionNoticeTone(result.ok, result.message), message: result.message },
      )
    } catch (caught) {
      setNotice({
        tone: 'error',
        message: caught instanceof Error ? caught.message : 'Connection test failed.',
      })
    }
  }

  async function updateConnection(connection: RegistrarConnection) {
    await persistData(
      (current) => ({
        ...current,
        connections: current.connections.map((candidate) =>
          candidate.id === connection.id ? { ...connection, updatedAt: new Date().toISOString() } : candidate,
        ),
        audit: [
          createAuditEvent('connection.updated', connection.label, 'Connection settings updated locally.'),
          ...current.audit,
        ],
      }),
      { tone: 'success', message: `${connection.label} updated locally.` },
    )
  }

  async function removeConnection(connection: RegistrarConnection) {
    await persistData(
      (current) => ({
        ...current,
        connections: current.connections.filter((candidate) => candidate.id !== connection.id),
        domains: current.domains.filter((domain) => domain.connectionId !== connection.id),
        audit: [
          createAuditEvent('connection.deleted', connection.label, 'Connection and its cached inventory removed.'),
          ...current.audit,
        ],
      }),
      { tone: 'success', message: `${connection.label} deleted.` },
    )
  }

  async function toggleConnection(connection: RegistrarConnection) {
    await updateConnection({ ...connection, enabled: !connection.enabled })
  }

  async function syncOne(connection: RegistrarConnection) {
    if (!connection.enabled) {
      setNotice({ tone: 'neutral', message: 'Enable this connection before synchronizing it.' })
      return
    }
    setIsSyncing(true)
    try {
      const result = await syncRegistrarConnection(connection)
      await persistData(
        (current) => applySyncResult(current, result, activeProfileName),
        { tone: syncNoticeTone(result), message: syncSummary(result) },
      )
    } catch (caught) {
      setNotice({ tone: 'error', message: caught instanceof Error ? caught.message : 'Connection sync failed.' })
    } finally {
      setIsSyncing(false)
    }
  }

  async function syncAll() {
    const enabledConnections = data.connections.filter((connection) => connection.enabled)
    if (enabledConnections.length === 0) {
      setNotice({ tone: 'neutral', message: 'Add at least one registrar connection before syncing.' })
      return
    }

    setIsSyncing(true)
    try {
      const syncResult = await syncRegistrarDomains(enabledConnections)
      await persistData(
        (current) => applySyncResult(current, syncResult, activeProfileName),
        { tone: syncNoticeTone(syncResult), message: syncSummary(syncResult) },
      )
      setView('domains')
    } catch (caught) {
      setNotice({
        tone: 'error',
        message: caught instanceof Error ? caught.message : 'Domain sync failed.',
      })
    } finally {
      setIsSyncing(false)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Globe2 size={22} aria-hidden="true" />
          </div>
          <div>
            <strong>Local-First</strong>
            <span>
              Domain Management · {runtime.shell === 'electron' ? 'Desktop' : 'Browser preview'}
            </span>
          </div>
        </div>

        <nav className="nav-list" aria-label="Primary">
          {navigation.map((item) => {
            const Icon = item.icon
            return (
              <button
                type="button"
                key={item.id}
                className={view === item.id ? 'nav-item active' : 'nav-item'}
                onClick={() => setView(item.id)}
                aria-current={view === item.id ? 'page' : undefined}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="profile-pill">
          <UserRound size={18} aria-hidden="true" />
          <div>
            <span>Profile</span>
            <strong>{session.profile.name}</strong>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">AAHA · Local-First Series</p>
            <h1>{titleForView(view)}</h1>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-button"
              onClick={syncAll}
              disabled={isSyncing}
              title="Sync registrars"
            >
              <RefreshCcw size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={async () => {
                await lockProfile(session.profile.id)
                setSession(null)
                setNotice({ tone: 'neutral', message: 'Profile locked.' })
              }}
              title="Lock profile"
            >
              <Lock size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        {notice ? <NoticeBanner notice={notice} /> : null}

        {view === 'overview' ? (
          <Overview
            connections={data.connections}
            domains={data.domains}
            expiringSoon={expiringSoon.length}
            unhealthy={unhealthy.length}
            onAddConnection={() => setView('connections')}
          />
        ) : null}

        {view === 'connections' ? (
          <Connections
            connections={data.connections}
            runtime={runtime}
            onAddConnection={addConnection}
            onUpdateConnection={updateConnection}
            onDeleteConnection={removeConnection}
            onToggleConnection={toggleConnection}
            onTestConnection={testConnection}
            onSyncConnection={syncOne}
            isSyncing={isSyncing}
          />
        ) : null}

        {view === 'domains' ? <Domains domains={data.domains} connections={data.connections} /> : null}

        {view === 'health' ? <Health domains={data.domains} /> : null}

        {view === 'audit' ? <Audit events={data.audit} /> : null}

        {view === 'settings' ? (
          <SecuritySettings
            session={session}
            secureStorage={secureStorage}
            onPersist={persistData}
            onSessionChange={setSession}
            onProfilesChange={refreshProfiles}
            onNotice={setNotice}
            onLock={() => {
              setSession(null)
              setView('overview')
            }}
          />
        ) : null}
      </main>
    </div>
  )
}

function LockedProfiles({
  profiles,
  loading,
  secureStorage,
  notice,
  onCreateProfile,
  onUnlockProfile,
  onRememberedUnlock,
  onImport,
}: {
  profiles: ProfileRecord[]
  loading: boolean
  secureStorage: SecureStorageStatus
  notice: Notice | null
  onCreateProfile: (name: string, passphrase: string, rememberUnlock: boolean) => Promise<void>
  onUnlockProfile: (profileId: string, passphrase: string, rememberUnlock: boolean) => Promise<void>
  onRememberedUnlock: (profileId: string) => Promise<void>
  onImport: (passphrase: string, conflict: 'copy' | 'replace' | 'skip') => Promise<void>
}) {
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? '')
  const [unlockPassphrase, setUnlockPassphrase] = useState('')
  const [name, setName] = useState('')
  const [newPassphrase, setNewPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [rememberUnlock, setRememberUnlock] = useState(false)
  const [importPassphrase, setImportPassphrase] = useState('')
  const [importConflict, setImportConflict] = useState<'copy' | 'replace' | 'skip'>('copy')
  const selectedProfileId = profileId || profiles[0]?.id || ''

  async function submitUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onUnlockProfile(selectedProfileId, unlockPassphrase, rememberUnlock)
      setUnlockPassphrase('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to unlock profile.')
    } finally {
      setBusy(false)
    }
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (name.trim().length < 2) {
        throw new Error('Profile name is required.')
      }
      if (newPassphrase.length < 10) {
        throw new Error('Use a passphrase with at least 10 characters.')
      }
      if (newPassphrase !== confirmPassphrase) {
        throw new Error('The profile passphrases do not match.')
      }
      await onCreateProfile(name, newPassphrase, rememberUnlock)
      setName('')
      setNewPassphrase('')
      setConfirmPassphrase('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to create profile.')
    } finally {
      setBusy(false)
    }
  }

  async function submitImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onImport(importPassphrase, importConflict)
      setImportPassphrase('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to import encrypted profile.')
    } finally {
      setBusy(false)
    }
  }

  const selectedProfile = profiles.find((profile) => profile.id === selectedProfileId)

  return (
    <main className="lock-screen">
      <section className="lock-panel">
        <div className="lock-header">
          <div className="brand-mark">
            <Globe2 size={24} aria-hidden="true" />
          </div>
          <div>
            <p className="eyebrow">Adam And His Agents · Local-First Series</p>
            <h1>Local-First Domain Management</h1>
          </div>
        </div>

        {notice ? <NoticeBanner notice={notice} /> : null}
        {error ? <NoticeBanner notice={{ tone: 'error', message: error }} /> : null}
        {loading ? <p className="help-text">Loading encrypted profiles…</p> : null}

        {profiles.length > 0 ? (
          <form className="form-stack" onSubmit={submitUnlock}>
            <label>
              Profile
              <select value={selectedProfileId} onChange={(event) => setProfileId(event.target.value)}>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Passphrase
              <input
                type="password"
                value={unlockPassphrase}
                onChange={(event) => setUnlockPassphrase(event.target.value)}
                autoComplete="current-password"
              />
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={rememberUnlock}
                disabled={!secureStorage.available}
                onChange={(event) => setRememberUnlock(event.target.checked)}
              />
              Remember unlock on this device
            </label>
            {!secureStorage.available ? <p className="help-text">{secureStorage.reason}</p> : null}
            <button type="submit" disabled={busy || !selectedProfileId || unlockPassphrase.length === 0}>
              <Lock size={17} aria-hidden="true" />
              Unlock
            </button>
            {selectedProfile?.remembered ? (
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() => onRememberedUnlock(selectedProfile.id)}
              >
                <KeyRound size={17} aria-hidden="true" />
                Unlock with this device
              </button>
            ) : null}
          </form>
        ) : null}

        <form className="form-stack split-top" onSubmit={submitCreate}>
          <label>
            New profile
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Owner or team name"
              autoComplete="off"
            />
          </label>
          <label>
            New passphrase
            <input
              type="password"
              value={newPassphrase}
              onChange={(event) => setNewPassphrase(event.target.value)}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm passphrase
            <input
              type="password"
              value={confirmPassphrase}
              onChange={(event) => setConfirmPassphrase(event.target.value)}
              autoComplete="new-password"
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={rememberUnlock}
              disabled={!secureStorage.available}
              onChange={(event) => setRememberUnlock(event.target.checked)}
            />
            Remember unlock on this device
          </label>
          <button type="submit" disabled={busy}>
            <Plus size={17} aria-hidden="true" />
            Create Profile
          </button>
        </form>

        <form className="form-stack split-top" onSubmit={submitImport}>
          <h2>Recover from encrypted export</h2>
          <label>
            Export passphrase
            <input
              type="password"
              value={importPassphrase}
              onChange={(event) => setImportPassphrase(event.target.value)}
              autoComplete="current-password"
            />
          </label>
          <label>
            If the profile already exists
            <select
              value={importConflict}
              onChange={(event) => setImportConflict(event.target.value as typeof importConflict)}
            >
              <option value="copy">Import as a copy</option>
              <option value="replace">Replace existing profile</option>
              <option value="skip">Skip import</option>
            </select>
          </label>
          <button type="submit" className="secondary-button" disabled={busy || importPassphrase.length < 10}>
            <Upload size={17} aria-hidden="true" />
            Choose encrypted export
          </button>
        </form>
      </section>
    </main>
  )
}

function Overview({
  connections,
  domains,
  expiringSoon,
  unhealthy,
  onAddConnection,
}: {
  connections: RegistrarConnection[]
  domains: ManagedDomain[]
  expiringSoon: number
  unhealthy: number
  onAddConnection: () => void
}) {
  const healthyConnections = connections.filter((connection) => connection.status === 'healthy').length

  return (
    <section className="view-stack">
      <div className="metric-grid">
        <Metric label="Registrars" value={connections.length} detail={`${healthyConnections} healthy`} />
        <Metric label="Domains" value={domains.length} detail="Synced locally" />
        <Metric label="Due Soon" value={expiringSoon} detail="Expired or within alert window" />
        <Metric label="Health Flags" value={unhealthy} detail="DNS, SSL, mail, security" />
      </div>

      <div className="action-band">
        <div>
          <h2>Registrar Connections</h2>
          <p>
            AAHA Local-First Domain Management keeps credentials, sync state, and inventory on this
            machine.
          </p>
        </div>
        <button type="button" onClick={onAddConnection}>
          <Plus size={17} aria-hidden="true" />
          Add Connection
        </button>
      </div>

      <RegistrarComparison />
    </section>
  )
}

function Connections({
  connections,
  runtime,
  onAddConnection,
  onUpdateConnection,
  onDeleteConnection,
  onToggleConnection,
  onTestConnection,
  onSyncConnection,
  isSyncing,
}: {
  connections: RegistrarConnection[]
  runtime: RuntimeMode
  onAddConnection: (connection: RegistrarConnection) => Promise<void>
  onUpdateConnection: (connection: RegistrarConnection) => Promise<void>
  onDeleteConnection: (connection: RegistrarConnection) => Promise<void>
  onToggleConnection: (connection: RegistrarConnection) => Promise<void>
  onTestConnection: (connection: RegistrarConnection) => Promise<void>
  onSyncConnection: (connection: RegistrarConnection) => Promise<void>
  isSyncing: boolean
}) {
  const [registrar, setRegistrar] = useState<RegistrarId>(initialRegistrar)
  const [label, setLabel] = useState(getRegistrar(initialRegistrar).name)
  const [credentials, setCredentials] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)

  const catalogItem = getRegistrar(registrar)

  function handleRegistrarChange(nextRegistrar: RegistrarId) {
    const nextCatalogItem = getRegistrar(nextRegistrar)
    setRegistrar(nextRegistrar)
    setCredentials(defaultCredentialsFor(nextCatalogItem.id))
    setLabel(nextCatalogItem.name)
  }

  async function useCurrentIp() {
    setBusy(true)
    setFormError('')
    try {
      const ip = await getPublicIp()
      setCredentials((current) => ({ ...current, clientIp: ip }))
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Unable to detect public IP.')
    } finally {
      setBusy(false)
    }
  }

  async function submitConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setFormError('')
    try {
      const missing = catalogItem.credentialFields.find((field) => !credentials[field.key])
      if (missing) {
        throw new Error(`${missing.label} is required.`)
      }
      const now = new Date().toISOString()
      const existing = connections.find((connection) => connection.id === editingId)
      const nextConnection: RegistrarConnection = {
        id: existing?.id ?? crypto.randomUUID(),
        registrar,
        label: label.trim() || catalogItem.name,
        credentials,
        status: existing?.status ?? 'untested',
        statusMessage: existing?.statusMessage ?? 'Saved locally. Not tested yet.',
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        lastCheckedAt: existing?.lastCheckedAt,
        enabled: existing?.enabled ?? true,
      }
      if (existing) {
        await onUpdateConnection(nextConnection)
      } else {
        await onAddConnection(nextConnection)
      }
      setCredentials(defaultCredentialsFor(catalogItem.id))
      setLabel(catalogItem.name)
      setEditingId(null)
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Unable to save connection.')
    } finally {
      setBusy(false)
    }
  }

  function beginEdit(connection: RegistrarConnection) {
    setEditingId(connection.id)
    setRegistrar(connection.registrar)
    setLabel(connection.label)
    setCredentials({ ...connection.credentials })
    setFormError('')
  }

  return (
    <section className="two-column">
      <form className="panel form-stack" onSubmit={submitConnection}>
        <div className="panel-heading">
          <h2>{editingId ? 'Edit Connection' : 'Add Connection'}</h2>
          <span className="runtime-badge">{runtime.shell}</span>
        </div>

        {formError ? <NoticeBanner notice={{ tone: 'error', message: formError }} /> : null}

        <label>
          Registrar
          <select
            value={registrar}
            onChange={(event) => handleRegistrarChange(event.target.value as RegistrarId)}
          >
            {registrarCatalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Label
          <input value={label} onChange={(event) => setLabel(event.target.value)} />
        </label>

        {catalogItem.credentialFields.map((field) => (
          <label key={field.key}>
            {field.label}
            {field.type === 'select' ? (
              <select
                value={credentials[field.key] ?? ''}
                onChange={(event) =>
                  setCredentials((current) => ({ ...current, [field.key]: event.target.value }))
                }
              >
                {field.options?.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                value={credentials[field.key] ?? ''}
                placeholder={field.placeholder}
                onChange={(event) =>
                  setCredentials((current) => ({ ...current, [field.key]: event.target.value }))
                }
              />
            )}
          </label>
        ))}

        {registrar === 'namecheap' ? (
          <button type="button" className="secondary-button" onClick={useCurrentIp} disabled={busy}>
            <Activity size={17} aria-hidden="true" />
            Use Current Public IP
          </button>
        ) : null}

        <p className="help-text">{catalogItem.authNote}</p>

        <div className="setup-guide">
          <div className="setup-guide-heading">
            <KeyRound size={16} aria-hidden="true" />
            <strong>API setup</strong>
          </div>
          <ol>
            {catalogItem.setupSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>

        <button type="submit" disabled={busy}>
          <Plus size={17} aria-hidden="true" />
          {editingId ? 'Save Changes' : 'Save Connection'}
        </button>
        {editingId ? (
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setEditingId(null)
              setCredentials(defaultCredentialsFor(registrar))
              setLabel(getRegistrar(registrar).name)
            }}
          >
            Cancel edit
          </button>
        ) : null}
      </form>

      <div className="panel">
        <div className="panel-heading">
          <h2>Saved Connections</h2>
          <span>{connections.length}</span>
        </div>
        <div className="connection-list">
          {connections.length === 0 ? <EmptyState label="No registrar connections saved." /> : null}
          {connections.map((connection) => (
            <article key={connection.id} className="connection-row">
              <div>
                <strong>{connection.label}</strong>
                <span>{getRegistrar(connection.registrar).name}</span>
                <small>{connection.statusMessage}</small>
                {!connection.enabled ? <small>Disabled — excluded from Sync registrars.</small> : null}
              </div>
              <div className="row-actions">
                <StatusPill status={connection.status} />
                <button type="button" className="secondary-button" onClick={() => beginEdit(connection)}>
                  <Edit3 size={16} aria-hidden="true" />
                  Edit
                </button>
                <button type="button" className="secondary-button" onClick={() => onToggleConnection(connection)}>
                  {connection.enabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!connection.enabled}
                  onClick={() => onTestConnection(connection)}
                >
                  <RefreshCcw size={16} aria-hidden="true" />
                  Test
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  disabled={!connection.enabled || isSyncing}
                  onClick={() => onSyncConnection(connection)}
                >
                  <RefreshCcw size={16} aria-hidden="true" />
                  Sync
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => {
                    if (window.confirm(`Delete ${connection.label} and its cached domain inventory?`)) {
                      void onDeleteConnection(connection)
                    }
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function Domains({
  domains,
  connections,
}: {
  domains: ManagedDomain[]
  connections: RegistrarConnection[]
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Domain Inventory</h2>
        <span>{domains.length} domains</span>
      </div>
      {domains.length === 0 ? (
        <EmptyState
          label={
            connections.length === 0
              ? 'Add a registrar connection to begin inventory sync.'
              : 'Click Sync registrars to pull the latest local inventory.'
          }
        />
      ) : (
        <div className="domain-table" role="table" aria-label="Domain inventory">
          <div className="table-row header" role="row">
            <span role="columnheader">Domain</span>
            <span role="columnheader">Registrar</span>
            <span role="columnheader">Expires</span>
            <span role="columnheader">Auto-renew</span>
            <span role="columnheader">Nameservers</span>
          </div>
          {domains.map((domain) => (
            <div className="table-row" role="row" key={domain.id}>
              <strong role="cell">{domain.name}</strong>
              <span role="cell">{getRegistrar(domain.registrar).name}</span>
              <span role="cell">{domain.expiresAt ? formatDateSafe(domain.expiresAt) : 'Unknown'}</span>
              <span role="cell">{autoRenewLabel(domain.autoRenew)}</span>
              <span role="cell">{domain.nameservers.join(', ') || 'Unknown'}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function Health({ domains }: { domains: ManagedDomain[] }) {
  const summary = useMemo(() => {
    return {
      dns: countHealth(domains, 'dns'),
      ssl: countHealth(domains, 'ssl'),
      mail: countHealth(domains, 'mail'),
      security: countHealth(domains, 'security'),
    }
  }, [domains])

  return (
    <section className="view-stack">
      <div className="metric-grid">
        <Metric label="DNS" value={summary.dns.ok} detail={`${summary.dns.flagged} flagged`} />
        <Metric label="SSL" value={summary.ssl.ok} detail={`${summary.ssl.flagged} flagged`} />
        <Metric label="Mail" value={summary.mail.ok} detail={`${summary.mail.flagged} flagged`} />
        <Metric label="Security" value={summary.security.ok} detail={`${summary.security.flagged} flagged`} />
      </div>
      <div className="panel">
        <div className="panel-heading">
          <h2>Checks</h2>
          <span>DNS, SSL, MX, SPF, DKIM, DMARC</span>
        </div>
        {domains.length === 0 ? (
          <EmptyState label="Health checks will populate after domain inventory sync." />
        ) : (
          <div className="health-table" role="table" aria-label="Domain health summary">
            <div className="health-row header" role="row">
              <span role="columnheader">Domain</span>
              <span role="columnheader">DNS</span>
              <span role="columnheader">SSL</span>
              <span role="columnheader">Mail</span>
              <span role="columnheader">Security</span>
            </div>
            {domains.map((domain) => (
              <div className="health-row" role="row" key={domain.id}>
                <strong role="cell">{domain.name}</strong>
                <span role="cell"><HealthPill status={domain.health.dns} /></span>
                <span role="cell"><HealthPill status={domain.health.ssl} /></span>
                <span role="cell"><HealthPill status={domain.health.mail} /></span>
                <span role="cell"><HealthPill status={domain.health.security} /></span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function SecuritySettings({
  session,
  secureStorage,
  onPersist,
  onSessionChange,
  onProfilesChange,
  onNotice,
  onLock,
}: {
  session: ProfileSession
  secureStorage: SecureStorageStatus
  onPersist: (
    updater: (data: ProfileVaultData) => ProfileVaultData,
    nextNotice?: Notice,
  ) => Promise<void>
  onSessionChange: (session: ProfileSession | null) => void
  onProfilesChange: () => Promise<ProfileRecord[]>
  onNotice: (notice: Notice) => void
  onLock: () => void
}) {
  const [profileName, setProfileName] = useState(session.profile.name)
  const [expiryWarningDays, setExpiryWarningDays] = useState(session.data.settings.expiryWarningDays)
  const [autoLockMinutes, setAutoLockMinutes] = useState(session.data.settings.autoLockMinutes)
  const [syncOnUnlock, setSyncOnUnlock] = useState(session.data.settings.syncOnUnlock)
  const [rememberUnlock, setRememberUnlock] = useState(session.data.settings.rememberUnlock)
  const [importPassphrase, setImportPassphrase] = useState('')
  const [importConflict, setImportConflict] = useState<'copy' | 'replace' | 'skip'>('copy')
  const [profileDeleteConfirmation, setProfileDeleteConfirmation] = useState('')
  const [allDeleteConfirmation, setAllDeleteConfirmation] = useState('')
  const [busy, setBusy] = useState(false)

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try {
      await configureRememberUnlock(session.profile.id, rememberUnlock)
      await onPersist(
        (current) => ({
          ...current,
          settings: {
            ...current.settings,
            expiryWarningDays,
            autoLockMinutes,
            syncOnUnlock,
            rememberUnlock,
          },
          audit: [
            createAuditEvent('settings.security.updated', session.profile.name, 'Security settings updated.'),
            ...current.audit,
          ],
        }),
        { tone: 'success', message: 'Security settings saved.' },
      )
    } catch (caught) {
      onNotice({ tone: 'error', message: caught instanceof Error ? caught.message : 'Unable to save settings.' })
    } finally {
      setBusy(false)
    }
  }

  async function saveProfileName() {
    setBusy(true)
    try {
      const profile = await renameProfile(session.profile.id, profileName)
      onSessionChange({ ...session, profile })
      await onProfilesChange()
      onNotice({ tone: 'success', message: 'Profile name updated.' })
    } catch (caught) {
      onNotice({ tone: 'error', message: caught instanceof Error ? caught.message : 'Unable to rename profile.' })
    } finally {
      setBusy(false)
    }
  }

  async function importBackup() {
    setBusy(true)
    try {
      const result = await importEncryptedVault(importPassphrase, importConflict)
      await onProfilesChange()
      onNotice({
        tone: result.imported ? 'success' : 'neutral',
        message: result.canceled
          ? 'Encrypted import cancelled.'
          : result.skipped
            ? 'Conflicting profile skipped.'
            : 'Encrypted profile imported.',
      })
      setImportPassphrase('')
    } catch (caught) {
      onNotice({ tone: 'error', message: caught instanceof Error ? caught.message : 'Encrypted import failed.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="view-stack settings-view">
      <form className="panel form-stack" onSubmit={saveSettings}>
        <div className="panel-heading">
          <h2>Vault security</h2>
          <span>{secureStorage.backend}</span>
        </div>
        <label>
          Auto-lock after idle minutes (0 disables)
          <input
            type="number"
            min="0"
            max="1440"
            value={autoLockMinutes}
            onChange={(event) => setAutoLockMinutes(Number(event.target.value))}
          />
        </label>
        <label>
          Expiration warning window (days)
          <input
            type="number"
            min="1"
            max="365"
            value={expiryWarningDays}
            onChange={(event) => setExpiryWarningDays(Number(event.target.value))}
          />
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={syncOnUnlock}
            onChange={(event) => setSyncOnUnlock(event.target.checked)}
          />
          Synchronize enabled connections after unlock
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rememberUnlock}
            disabled={!secureStorage.available}
            onChange={(event) => setRememberUnlock(event.target.checked)}
          />
          Remember unlock using the operating-system secure store
        </label>
        {!secureStorage.available ? <NoticeBanner notice={{ tone: 'neutral', message: secureStorage.reason }} /> : null}
        <button type="submit" disabled={busy}>
          <Save size={17} aria-hidden="true" />
          Save security settings
        </button>
      </form>

      <div className="panel form-stack">
        <div className="panel-heading"><h2>Profile</h2><span>Encrypted locally</span></div>
        <label>
          Profile name
          <input value={profileName} onChange={(event) => setProfileName(event.target.value)} />
        </label>
        <button type="button" className="secondary-button" disabled={busy} onClick={saveProfileName}>
          <Edit3 size={17} aria-hidden="true" />
          Rename profile
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={async () => {
            const result = await exportEncryptedVault(session.profile.id)
            onNotice({
              tone: result.exported ? 'success' : 'neutral',
              message: result.exported ? 'Encrypted vault exported.' : 'Encrypted export cancelled.',
            })
          }}
        >
          <Download size={17} aria-hidden="true" />
          Export encrypted backup
        </button>
      </div>

      <div className="panel form-stack">
        <div className="panel-heading"><h2>Recovery and diagnostics</h2><span>Redacted</span></div>
        <label>
          Import passphrase
          <input
            type="password"
            value={importPassphrase}
            onChange={(event) => setImportPassphrase(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        <label>
          Import conflict
          <select value={importConflict} onChange={(event) => setImportConflict(event.target.value as typeof importConflict)}>
            <option value="copy">Import as copy</option>
            <option value="replace">Replace</option>
            <option value="skip">Skip</option>
          </select>
        </label>
        <button type="button" className="secondary-button" disabled={busy || importPassphrase.length < 10} onClick={importBackup}>
          <Upload size={17} aria-hidden="true" />
          Choose encrypted import
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={async () => {
            const result = await exportRedactedDiagnostics()
            onNotice({
              tone: result.exported ? 'success' : 'neutral',
              message: result.exported ? 'Redacted diagnostics exported.' : 'Diagnostics export cancelled.',
            })
          }}
        >
          <Database size={17} aria-hidden="true" />
          Export redacted diagnostics
        </button>
      </div>

      <div className="panel form-stack danger-zone">
        <div className="panel-heading"><h2>Destructive local actions</h2><span>Cannot be undone</span></div>
        <label>
          Type the profile name to delete this profile
          <input value={profileDeleteConfirmation} onChange={(event) => setProfileDeleteConfirmation(event.target.value)} />
        </label>
        <button
          type="button"
          className="danger-button"
          disabled={busy || profileDeleteConfirmation !== session.profile.name}
          onClick={async () => {
            await deleteProfile(session.profile.id)
            await onProfilesChange()
            onNotice({ tone: 'success', message: 'Encrypted profile deleted from this device.' })
            onLock()
          }}
        >
          <Trash2 size={17} aria-hidden="true" />
          Delete this profile
        </button>
        <label>
          Type DELETE ALL LOCAL DATA to erase every local profile and renderer cache
          <input value={allDeleteConfirmation} onChange={(event) => setAllDeleteConfirmation(event.target.value)} />
        </label>
        <button
          type="button"
          className="danger-button"
          disabled={busy || allDeleteConfirmation !== 'DELETE ALL LOCAL DATA'}
          onClick={async () => {
            await deleteAllLocalData(allDeleteConfirmation)
            await onProfilesChange()
            onNotice({ tone: 'success', message: 'All Local-First Domain Management data was deleted.' })
            onLock()
          }}
        >
          <Trash2 size={17} aria-hidden="true" />
          Delete all local data
        </button>
      </div>
    </section>
  )
}

function Audit({ events }: { events: ProfileVaultData['audit'] }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Change History</h2>
        <span>{events.length} events</span>
      </div>
      <div className="audit-list">
        {events.length === 0 ? <EmptyState label="No local events recorded." /> : null}
        {events.map((event) => (
          <article key={event.id} className="audit-row">
            <time>{formatDateTime(event.at)}</time>
            <strong>{event.action}</strong>
            <span>{event.target}</span>
            <p>{event.detail}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

function RegistrarComparison() {
  const capabilities: CapabilityKey[] = [
    'domains',
    'expiration',
    'autoRenew',
    'nameservers',
    'dnsRecords',
    'urlForwarding',
    'ssl',
    'webhooks',
    'cdnProxy',
  ]

  return (
    <div className="panel comparison-panel">
      <div className="panel-heading">
        <h2>Registrar Capability Matrix</h2>
        <span>{registrarCatalog.length} providers</span>
      </div>
      <div className="comparison-table" role="table" aria-label="Registrar capability comparison">
        <div className="comparison-row header" role="row">
          <span role="columnheader">Registrar</span>
          {capabilities.map((capability) => (
            <span role="columnheader" key={capability}>{capabilityLabel(capability)}</span>
          ))}
        </div>
        {registrarCatalog.map((registrar) => (
          <div className="comparison-row" role="row" key={registrar.id}>
            <strong role="cell">
              <a href={registrar.docsUrl} target="_blank" rel="noreferrer">
                {registrar.name}
              </a>
            </strong>
            {capabilities.map((capability) => (
              <span
                key={capability}
                role="cell"
                className={registrar.capabilities.includes(capability) ? 'capability yes' : 'capability no'}
                aria-label={`${registrar.name} ${capabilityLabel(capability)} ${
                  registrar.capabilities.includes(capability) ? 'supported' : 'not supported'
                }`}
              >
                {registrar.capabilities.includes(capability) ? (
                  <Check size={15} aria-hidden="true" />
                ) : (
                  '—'
                )}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function Metric({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <article className="metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  )
}

function NoticeBanner({ notice }: { notice: Notice }) {
  return (
    <div className={`notice ${notice.tone}`} role="status">
      {notice.tone === 'error' ? (
        <AlertTriangle size={17} aria-hidden="true" />
      ) : notice.tone === 'success' ? (
        <ShieldCheck size={17} aria-hidden="true" />
      ) : (
        <Activity size={17} aria-hidden="true" />
      )}
      <span>{notice.message}</span>
    </div>
  )
}

function StatusPill({ status }: { status: ConnectionStatus }) {
  return <span className={`status-pill ${status}`}>{status}</span>
}

function HealthPill({ status }: { status: ManagedDomain['health']['dns'] }) {
  return <span className={`health-pill ${status}`}>{status}</span>
}

function EmptyState({ label }: { label: string }) {
  return <div className="empty-state">{label}</div>
}

function titleForView(view: ViewId): string {
  const titles: Record<ViewId, string> = {
    overview: 'Overview',
    connections: 'Connections',
    domains: 'Domains',
    health: 'Health',
    audit: 'Audit',
    settings: 'Security Settings',
  }
  return titles[view]
}

function capabilityLabel(capability: string): string {
  const labels: Record<string, string> = {
    domains: 'Domains',
    expiration: 'Expiration',
    autoRenew: 'Auto-renew',
    nameservers: 'Nameservers',
    dnsRecords: 'DNS records',
    urlForwarding: 'Forwarding',
    ssl: 'SSL',
    webhooks: 'Webhooks',
    cdnProxy: 'CDN proxy',
  }
  return labels[capability] ?? capability
}

function defaultCredentialsFor(registrar: RegistrarId): Record<string, string> {
  return registrar === 'namecom' ? { environment: 'production' } : {}
}

function applySyncResult(
  current: ProfileVaultData,
  syncResult: DomainSyncResult,
  profileName: string,
): ProfileVaultData {
  const successfulConnectionIds = new Set(
    syncResult.results.filter((result) => result.ok).map((result) => result.connectionId),
  )
  const resultByConnectionId = new Map(
    syncResult.results.map((result) => [result.connectionId, result]),
  )
  const untouchedDomains = current.domains.filter(
    (domain) => !successfulConnectionIds.has(domain.connectionId),
  )
  const syncedDomains = syncResult.domains.map((domain) => {
    const existing = current.domains.find(
      (candidate) =>
        candidate.id === domain.id ||
        (candidate.connectionId === domain.connectionId && candidate.name === domain.name),
    )
    return {
      ...domain,
      tags: mergeTags(domain.tags, existing?.tags ?? []),
    }
  })

  return {
    ...current,
    connections: current.connections.map((connection) => {
      const result = resultByConnectionId.get(connection.id)
      if (!result) {
        return connection
      }

      return {
        ...connection,
        status: connectionStatusFromResult(result.ok, result.message),
        statusMessage: result.message,
        lastCheckedAt: result.checkedAt,
        updatedAt: result.checkedAt,
      }
    }),
    domains: [...untouchedDomains, ...syncedDomains].sort((left, right) =>
      left.name.localeCompare(right.name),
    ),
    audit: [
      createAuditEvent('sync.completed', profileName, syncSummary(syncResult)),
      ...syncResult.results.map((result) =>
        createAuditEvent(
          result.ok ? 'sync.connection.ok' : 'sync.connection.error',
          result.label,
          `${getRegistrar(result.registrar).name}: ${result.message}`,
        ),
      ),
      ...current.audit,
    ],
  }
}

function connectionStatusFromResult(ok: boolean, message: string): ConnectionStatus {
  if (ok) {
    return 'healthy'
  }
  return message.includes('desktop shell') ? 'untested' : 'error'
}

function mergeTags(primary: string[], secondary: string[]): string[] {
  return Array.from(new Set([...primary, ...secondary].filter(Boolean)))
}

function syncSummary(syncResult: DomainSyncResult): string {
  const successful = syncResult.results.filter((result) => result.ok).length
  const failed = syncResult.results.length - successful
  const domains = syncResult.domains.length

  if (failed === 0) {
    return `Synced ${domains} domain(s) from ${successful} connection(s).`
  }

  return `Synced ${domains} domain(s) from ${successful} connection(s); ${failed} connection(s) need attention.`
}

function countHealth(domains: ManagedDomain[], key: keyof ManagedDomain['health']) {
  return domains.reduce(
    (summary, domain) => {
      if (domain.health[key] === 'ok') {
        summary.ok += 1
      }
      if (domain.health[key] === 'warning' || domain.health[key] === 'error') {
        summary.flagged += 1
      }
      return summary
    },
    { ok: 0, flagged: 0 },
  )
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export default App
