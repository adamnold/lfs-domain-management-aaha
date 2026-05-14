import type { CapabilityKey, RegistrarId } from '../types'

export type CredentialField = {
  key: string
  label: string
  type: 'text' | 'password' | 'select'
  placeholder?: string
  options?: Array<{ value: string; label: string }>
}

export type RegistrarCatalogItem = {
  id: RegistrarId
  name: string
  docsUrl: string
  authNote: string
  setupSteps: string[]
  capabilities: CapabilityKey[]
  credentialFields: CredentialField[]
}

export const registrarCatalog: RegistrarCatalogItem[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    docsUrl: 'https://developers.cloudflare.com/api/',
    authNote:
      'Uses a Cloudflare user API token. Account ID is not required to verify the token or list accessible zones.',
    setupSteps: [
      'Open Cloudflare > My Profile > API Tokens.',
      'Create Token, use Edit zone DNS or a custom token.',
      'Grant Zone Read plus DNS Read/Edit for the target zones.',
      'Copy the token secret shown once and paste it here.',
    ],
    capabilities: ['domains', 'nameservers', 'dnsRecords', 'ssl', 'cdnProxy'],
    credentialFields: [
      {
        key: 'apiToken',
        label: 'User API token',
        type: 'password',
        placeholder: 'cfut_... or token secret',
      },
    ],
  },
  {
    id: 'ionos',
    name: 'IONOS',
    docsUrl: 'https://developer.hosting.ionos.com/docs',
    authNote:
      'Uses the IONOS Developer API key prefix and secret as X-API-Key: key_prefix.key_secret.',
    setupSteps: [
      'Open the IONOS Developer API documentation.',
      'Create API access credentials for hosting APIs.',
      'Copy the key prefix and key secret.',
      'Paste both values here.',
    ],
    capabilities: ['domains', 'dnsRecords', 'ssl'],
    credentialFields: [
      {
        key: 'keyPrefix',
        label: 'Key prefix',
        type: 'text',
        placeholder: '9953dee569b54abca1d21c7f6295f20e',
      },
      { key: 'keySecret', label: 'Key secret', type: 'password' },
    ],
  },
  {
    id: 'namecheap',
    name: 'Namecheap',
    docsUrl: 'https://www.namecheap.com/support/api/methods/',
    authNote: 'Requires API access enabled and a whitelisted public IPv4 address.',
    setupSteps: [
      'Open Namecheap > Profile > Tools.',
      'Manage Namecheap API Access and turn it on.',
      'Copy the API key and add your public IPv4 to the whitelist.',
      'Paste username, API key, and whitelisted IPv4 here.',
    ],
    capabilities: ['domains', 'expiration', 'autoRenew', 'nameservers', 'dnsRecords'],
    credentialFields: [
      { key: 'username', label: 'Username', type: 'text', placeholder: 'account username' },
      { key: 'apiKey', label: 'API key', type: 'password' },
      { key: 'clientIp', label: 'Whitelisted IPv4', type: 'text', placeholder: '203.0.113.10' },
    ],
  },
  {
    id: 'namecom',
    name: 'Name.com',
    docsUrl: 'https://docs.name.com/docs/api-overview',
    authNote:
      'Uses HTTP Basic auth. If 2FA is enabled, enable Name.com API access in Security Settings. Sandbox uses a separate token and a -test username.',
    setupSteps: [
      'Open Name.com > Account Settings > Security.',
      'Enable Name.com API access if 2FA is on.',
      'Open API Tokens and create production or sandbox tokens.',
      'Paste username and the token for the selected environment.',
    ],
    capabilities: [
      'domains',
      'expiration',
      'autoRenew',
      'nameservers',
      'dnsRecords',
      'urlForwarding',
      'webhooks',
    ],
    credentialFields: [
      { key: 'username', label: 'Username', type: 'text', placeholder: 'production/base username' },
      { key: 'apiToken', label: 'API token', type: 'password', placeholder: 'token for selected environment' },
      {
        key: 'environment',
        label: 'Environment',
        type: 'select',
        options: [
          { value: 'production', label: 'Production' },
          { value: 'sandbox', label: 'Sandbox' },
        ],
      },
    ],
  },
  {
    id: 'porkbun',
    name: 'Porkbun',
    docsUrl: 'https://porkbun.com/api/json/v3/documentation',
    authNote: 'Uses API key and secret API key. API access must be enabled per account.',
    setupSteps: [
      'Open Porkbun > Account > API Access.',
      'Create an API key name and generate keys.',
      'Copy both the API key and secret key.',
      'Enable API Access on each domain under Domain Management > Details.',
    ],
    capabilities: [
      'domains',
      'expiration',
      'autoRenew',
      'nameservers',
      'dnsRecords',
      'urlForwarding',
      'ssl',
    ],
    credentialFields: [
      { key: 'apiKey', label: 'API key', type: 'password' },
      { key: 'secretApiKey', label: 'Secret API key', type: 'password' },
    ],
  },
]

export function getRegistrar(registrar: RegistrarId): RegistrarCatalogItem {
  const item = registrarCatalog.find((candidate) => candidate.id === registrar)
  if (!item) {
    throw new Error(`Unknown registrar: ${registrar}`)
  }
  return item
}
