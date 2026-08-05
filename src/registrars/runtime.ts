import type { ConnectionTestResult, DomainSyncResult, RegistrarConnection, RuntimeMode } from '../types'

export async function getRuntimeMode(): Promise<RuntimeMode> {
  if (window.localFirstDomainManagement) {
    return window.localFirstDomainManagement.getRuntimeMode()
  }
  return { shell: 'browser' }
}

export async function getPublicIp(): Promise<string> {
  if (window.localFirstDomainManagement) {
    const result = await window.localFirstDomainManagement.getPublicIp()
    return result.ip
  }

  const response = await fetch('https://api.ipify.org?format=json')
  const result = (await response.json()) as { ip: string }
  return result.ip
}

export async function testRegistrarConnection(
  connection: RegistrarConnection,
): Promise<ConnectionTestResult> {
  if (!window.localFirstDomainManagement) {
    return {
      ok: false,
      checkedAt: new Date().toISOString(),
      message: 'Live credential tests run from the desktop shell. Use npm run desktop.',
    }
  }

  return window.localFirstDomainManagement.testConnection({
    registrar: connection.registrar,
    credentials: connection.credentials,
  })
}

export async function syncRegistrarDomains(
  connections: RegistrarConnection[],
): Promise<DomainSyncResult> {
  if (!window.localFirstDomainManagement) {
    const checkedAt = new Date().toISOString()
    return {
      checkedAt,
      domains: [],
      results: connections.map((connection) => ({
        connectionId: connection.id,
        registrar: connection.registrar,
        label: connection.label,
        ok: false,
        checkedAt,
        message: 'Domain sync runs from the desktop shell. Use npm run desktop.',
        domainCount: 0,
      })),
    }
  }

  return window.localFirstDomainManagement.syncDomains(connections)
}

export async function syncRegistrarConnection(
  connection: RegistrarConnection,
): Promise<DomainSyncResult> {
  if (!window.localFirstDomainManagement) {
    return syncRegistrarDomains([connection])
  }
  return window.localFirstDomainManagement.syncConnection(connection)
}
