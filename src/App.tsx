import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Activity,
  AlertTriangle,
  Check,
  Database,
  Globe2,
  KeyRound,
  Lock,
  Plus,
  RefreshCcw,
  ShieldCheck,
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
  createProfile,
  loadProfiles,
  saveProfileSession,
  unlockProfile,
  type ProfileSession,
} from './lib/profileStore'
import { registrarCatalog, getRegistrar } from './registrars/catalog'
import {
  getPublicIp,
  getRuntimeMode,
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
} from './types'

type ViewId = 'overview' | 'connections' | 'domains' | 'health' | 'audit'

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
]

const initialRuntime: RuntimeMode = { shell: 'browser' }
const initialRegistrar = registrarCatalog[0].id

function App() {
  const [profiles, setProfiles] = useState<ProfileRecord[]>(() => loadProfiles())
  const [session, setSession] = useState<ProfileSession | null>(null)
  const [view, setView] = useState<ViewId>('overview')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [runtime, setRuntime] = useState<RuntimeMode>(initialRuntime)
  const [isSyncing, setIsSyncing] = useState(false)

  useEffect(() => {
    getRuntimeMode().then(setRuntime).catch(() => setRuntime(initialRuntime))
  }, [])

  async function handleCreateProfile(name: string, passphrase: string) {
    const nextSession = await createProfile(name, passphrase)
    setProfiles(loadProfiles())
    setSession(nextSession)
    setView('overview')
    setNotice({ tone: 'success', message: `Profile "${name}" created and unlocked.` })
  }

  async function handleUnlockProfile(profileId: string, passphrase: string) {
    const nextSession = await unlockProfile(profileId, passphrase)
    setSession(nextSession)
    setView('overview')
    setNotice({ tone: 'success', message: `Profile "${nextSession.profile.name}" unlocked.` })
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
    setProfiles(loadProfiles())
    if (nextNotice) {
      setNotice(nextNotice)
    }
  }

  if (!session) {
    return (
      <LockedProfiles
        profiles={profiles}
        notice={notice}
        onCreateProfile={handleCreateProfile}
        onUnlockProfile={handleUnlockProfile}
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

  async function syncAll() {
    if (data.connections.length === 0) {
      setNotice({ tone: 'neutral', message: 'Add at least one registrar connection before syncing.' })
      return
    }

    setIsSyncing(true)
    try {
      const syncResult = await syncRegistrarDomains(data.connections)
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
              onClick={() => {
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
            onTestConnection={testConnection}
          />
        ) : null}

        {view === 'domains' ? <Domains domains={data.domains} connections={data.connections} /> : null}

        {view === 'health' ? <Health domains={data.domains} /> : null}

        {view === 'audit' ? <Audit events={data.audit} /> : null}
      </main>
    </div>
  )
}

function LockedProfiles({
  profiles,
  notice,
  onCreateProfile,
  onUnlockProfile,
}: {
  profiles: ProfileRecord[]
  notice: Notice | null
  onCreateProfile: (name: string, passphrase: string) => Promise<void>
  onUnlockProfile: (profileId: string, passphrase: string) => Promise<void>
}) {
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? '')
  const [unlockPassphrase, setUnlockPassphrase] = useState('')
  const [name, setName] = useState('')
  const [newPassphrase, setNewPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const selectedProfileId = profileId || profiles[0]?.id || ''

  async function submitUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onUnlockProfile(selectedProfileId, unlockPassphrase)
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
      await onCreateProfile(name, newPassphrase)
      setName('')
      setNewPassphrase('')
      setConfirmPassphrase('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to create profile.')
    } finally {
      setBusy(false)
    }
  }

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
            <button type="submit" disabled={busy || !selectedProfileId || unlockPassphrase.length === 0}>
              <Lock size={17} aria-hidden="true" />
              Unlock
            </button>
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
          <button type="submit" disabled={busy}>
            <Plus size={17} aria-hidden="true" />
            Create Profile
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
  onTestConnection,
}: {
  connections: RegistrarConnection[]
  runtime: RuntimeMode
  onAddConnection: (connection: RegistrarConnection) => Promise<void>
  onTestConnection: (connection: RegistrarConnection) => Promise<void>
}) {
  const [registrar, setRegistrar] = useState<RegistrarId>(initialRegistrar)
  const [label, setLabel] = useState(getRegistrar(initialRegistrar).name)
  const [credentials, setCredentials] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')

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
      await onAddConnection({
        id: crypto.randomUUID(),
        registrar,
        label: label.trim() || catalogItem.name,
        credentials,
        status: 'untested',
        statusMessage: 'Saved locally. Not tested yet.',
        createdAt: now,
        updatedAt: now,
      })
      setCredentials(defaultCredentialsFor(catalogItem.id))
      setLabel(catalogItem.name)
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Unable to save connection.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="two-column">
      <form className="panel form-stack" onSubmit={submitConnection}>
        <div className="panel-heading">
          <h2>Add Connection</h2>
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
          Save Connection
        </button>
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
              </div>
              <div className="row-actions">
                <StatusPill status={connection.status} />
                <button type="button" className="secondary-button" onClick={() => onTestConnection(connection)}>
                  <RefreshCcw size={16} aria-hidden="true" />
                  Test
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
