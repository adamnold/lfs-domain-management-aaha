export type RegistrarId = 'namecheap' | 'ionos' | 'namecom' | 'porkbun' | 'cloudflare'

export type CapabilityKey =
  | 'domains'
  | 'expiration'
  | 'autoRenew'
  | 'nameservers'
  | 'dnsRecords'
  | 'urlForwarding'
  | 'ssl'
  | 'webhooks'
  | 'cdnProxy'

export type ConnectionStatus = 'untested' | 'healthy' | 'error'

export type DnsRecordType =
  | 'A'
  | 'AAAA'
  | 'ALIAS'
  | 'CAA'
  | 'CNAME'
  | 'MX'
  | 'NS'
  | 'SRV'
  | 'TXT'
  | 'URL'

export type RegistrarConnection = {
  id: string
  registrar: RegistrarId
  label: string
  credentials: Record<string, string>
  status: ConnectionStatus
  statusMessage: string
  createdAt: string
  updatedAt: string
  lastCheckedAt?: string
}

export type DomainHealth = {
  dns: 'unknown' | 'ok' | 'warning' | 'error'
  ssl: 'unknown' | 'ok' | 'warning' | 'error'
  mail: 'unknown' | 'ok' | 'warning' | 'error'
  security: 'unknown' | 'ok' | 'warning' | 'error'
}

export type ManagedDomain = {
  id: string
  name: string
  registrar: RegistrarId
  connectionId: string
  expiresAt?: string
  autoRenew?: boolean
  nameservers: string[]
  dnsManaged: boolean
  tags: string[]
  updatedAt: string
  health: DomainHealth
}

export type AuditEvent = {
  id: string
  at: string
  action: string
  target: string
  detail: string
}

export type ProfileSettings = {
  expiryWarningDays: number
  enableLocalAlerts: boolean
  syncOnUnlock: boolean
}

export type ProfileVaultData = {
  version: 1
  connections: RegistrarConnection[]
  domains: ManagedDomain[]
  audit: AuditEvent[]
  settings: ProfileSettings
}

export type EncryptedVault = {
  version: 1
  algorithm: 'AES-GCM'
  kdf: 'PBKDF2-SHA-256'
  iterations: number
  salt: string
  iv: string
  ciphertext: string
}

export type ProfileRecord = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  vault: EncryptedVault
}

export type RuntimeMode = {
  shell: 'electron' | 'browser'
  packaged?: boolean
}

export type ConnectionTestResult = {
  ok: boolean
  checkedAt: string
  message: string
}

export type SyncConnectionResult = {
  connectionId: string
  registrar: RegistrarId
  label: string
  ok: boolean
  checkedAt: string
  message: string
  domainCount: number
}

export type DomainSyncResult = {
  checkedAt: string
  domains: ManagedDomain[]
  results: SyncConnectionResult[]
}
