/// <reference types="vite/client" />

import type {
  ConnectionTestResult,
  DomainSyncResult,
  LegacyProfileRecord,
  ProfileRecord,
  ProfileSession,
  ProfileVaultData,
  RegistrarConnection,
  RegistrarId,
  RuntimeMode,
  SecureStorageStatus,
  VaultStatus,
} from './types'

declare global {
  interface Window {
    localFirstDomainManagement?: {
      getRuntimeMode: () => Promise<RuntimeMode>
      getPublicIp: () => Promise<{ ip: string }>
      testConnection: (request: {
        registrar: RegistrarId
        credentials: Record<string, string>
      }) => Promise<ConnectionTestResult>
      syncDomains: (connections: RegistrarConnection[]) => Promise<DomainSyncResult>
      syncConnection: (connection: RegistrarConnection) => Promise<DomainSyncResult>
      listProfiles: () => Promise<ProfileRecord[]>
      inspectLegacyProfiles: (raw: string) => Promise<ProfileRecord[]>
      createProfile: (request: {
        name: string
        passphrase: string
        rememberUnlock: boolean
      }) => Promise<ProfileSession>
      unlockProfile: (request: {
        profileId: string
        passphrase: string
        rememberUnlock: boolean
      }) => Promise<ProfileSession>
      unlockRemembered: (profileId: string) => Promise<ProfileSession>
      migrateLegacyProfile: (request: {
        profile: LegacyProfileRecord
        passphrase: string
        rememberUnlock: boolean
      }) => Promise<ProfileSession & { legacyCanDelete: boolean }>
      lockProfile: (profileId: string) => Promise<{ profileId: string; unlocked: boolean }>
      vaultStatus: (profileId: string) => Promise<VaultStatus>
      getVaultData: (profileId: string) => Promise<ProfileVaultData>
      saveVaultData: (
        profileId: string,
        data: ProfileVaultData,
      ) => Promise<{ profile: ProfileRecord; data: ProfileVaultData }>
      renameProfile: (profileId: string, name: string) => Promise<ProfileRecord>
      deleteProfile: (profileId: string) => Promise<{ deleted: boolean; profile: ProfileRecord }>
      configureRememberUnlock: (
        profileId: string,
        enabled: boolean,
      ) => Promise<{ remembered: boolean; secureStorage: SecureStorageStatus }>
      secureStorageStatus: () => Promise<SecureStorageStatus>
      exportVault: (profileId: string) => Promise<{ exported: boolean; canceled: boolean }>
      importVault: (request: {
        passphrase: string
        conflict: 'copy' | 'replace' | 'skip'
      }) => Promise<{
        imported: boolean
        canceled: boolean
        skipped?: boolean
        conflict?: boolean
        profile?: ProfileRecord
      }>
      exportDiagnostics: () => Promise<{ exported: boolean; canceled: boolean }>
      deleteAllLocalData: (confirmation: string) => Promise<{ deleted: boolean }>
      onVaultAutoLocked: (callback: (payload: { profileId: string }) => void) => () => void
    }
  }
}
