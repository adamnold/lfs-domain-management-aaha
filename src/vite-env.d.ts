/// <reference types="vite/client" />

import type { ConnectionTestResult, DomainSyncResult, RegistrarConnection, RegistrarId, RuntimeMode } from './types'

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
    }
  }
}
