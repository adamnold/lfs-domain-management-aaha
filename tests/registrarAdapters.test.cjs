const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const CHECKED_AT = '2026-08-05T12:00:00.000Z'

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return typeof payload === 'string' ? payload : JSON.stringify(payload)
    },
  }
}

function loadExactMainProcessAdapters() {
  const mainPath = path.resolve(__dirname, '..', 'electron', 'main.cjs')
  const mainSource = fs.readFileSync(mainPath, 'utf8')
  const marker = 'async function syncConnectionDomains(connection, checkedAt) {'
  const start = mainSource.indexOf(marker)
  assert.notEqual(start, -1, 'The registrar adapter source marker must remain discoverable.')

  const context = vm.createContext({
    Buffer,
    URL,
    URLSearchParams,
    fetchWithTimeout: async () => {
      throw new Error('Synthetic fetch behavior was not configured.')
    },
    module: { exports: {} },
  })
  vm.runInContext(
    `${mainSource.slice(start)}\nmodule.exports = {\n` +
      '  syncConnectionDomains, testPorkbun, testNameCom, testNamecheap, testIonos, testCloudflare\n' +
      '};',
    context,
    { filename: mainPath },
  )
  return {
    adapters: context.module.exports,
    setFetcher(fetcher) {
      context.fetchWithTimeout = fetcher
    },
  }
}

function syntheticConnection(registrar, credentials = {}) {
  return {
    id: `synthetic-${registrar}`,
    registrar,
    label: `Synthetic ${registrar}`,
    credentials,
  }
}

function assertUnknownHealth(domain) {
  assert.equal(domain.health.dns, 'unknown')
  assert.equal(domain.health.ssl, 'unknown')
  assert.equal(domain.health.mail, 'unknown')
  assert.equal(domain.health.security, 'unknown')
}

test('Porkbun synthetic test and inventory mapping stay read-only and unknown-health', async () => {
  const harness = loadExactMainProcessAdapters()
  const requests = []
  harness.setFetcher(async (url, options = {}) => {
    requests.push({ url, options })
    if (url.endsWith('/ping')) return response(200, { status: 'SUCCESS' })
    return response(200, {
      status: 'SUCCESS',
      domains: [{
        domain: 'example.test',
        expireDate: '2027-01-02',
        autoRenew: 1,
        apiAccess: 1,
        notLocal: 0,
        labels: [{ title: 'synthetic' }],
      }],
    })
  })

  const credentials = { apiKey: 'synthetic-api-key', secretApiKey: 'synthetic-secret' }
  const checked = await harness.adapters.testPorkbun(credentials, CHECKED_AT)
  const domains = await harness.adapters.syncConnectionDomains(
    syntheticConnection('porkbun', credentials),
    CHECKED_AT,
  )

  assert.equal(checked.ok, true)
  assert.equal(domains.length, 1)
  assert.equal(domains[0].name, 'example.test')
  assert.equal(domains[0].autoRenew, true)
  assert.equal(domains[0].dnsManaged, true)
  assertUnknownHealth(domains[0])
  assert.equal(requests.every(({ options }) => options.method === 'POST'), true)
  assert.equal(requests.every(({ options }) => !/delete|update|create/i.test(options.body)), true)
})

test('Name.com sandbox synthetic test normalizes identity and maps inventory', async () => {
  const harness = loadExactMainProcessAdapters()
  const requests = []
  harness.setFetcher(async (url, options = {}) => {
    requests.push({ url, options })
    if (url.endsWith('/hello')) return response(200, { username: 'synthetic-user-test' })
    return response(200, {
      domains: [{
        domainName: 'example.test',
        expireDate: '2027-01-02T00:00:00Z',
        autorenewEnabled: true,
        nameservers: ['ns1.name.com'],
      }],
      nextPage: 0,
    })
  })

  const credentials = {
    environment: 'sandbox',
    username: 'synthetic-user',
    apiToken: 'synthetic-token',
  }
  const checked = await harness.adapters.testNameCom(credentials, CHECKED_AT)
  const domains = await harness.adapters.syncConnectionDomains(
    syntheticConnection('namecom', credentials),
    CHECKED_AT,
  )

  assert.equal(checked.ok, true)
  assert.equal(domains[0].autoRenew, true)
  assert.equal(domains[0].dnsManaged, true)
  assertUnknownHealth(domains[0])
  assert.equal(requests.every(({ url }) => url.startsWith('https://api.dev.name.com/core/v1/')), true)
  const decoded = Buffer.from(requests[0].options.headers.authorization.slice(6), 'base64').toString('utf8')
  assert.equal(decoded, 'synthetic-user-test:synthetic-token')
})

test('Namecheap synthetic test uses read-only commands and maps XML inventory', async () => {
  const harness = loadExactMainProcessAdapters()
  const requests = []
  harness.setFetcher(async (url, options = {}) => {
    requests.push({ url, options })
    if (url.includes('namecheap.users.getBalances')) {
      return response(200, '<ApiResponse Status="OK"><Balance>1</Balance></ApiResponse>')
    }
    return response(
      200,
      '<ApiResponse Status="OK"><DomainGetListResult>' +
        '<Domain Name="example.test" Expires="01/02/2027" AutoRenew="true" IsOurDNS="true"/>' +
        '</DomainGetListResult><Paging><TotalItems>1</TotalItems><PageSize>100</PageSize></Paging></ApiResponse>',
    )
  })

  const credentials = {
    username: 'synthetic-user',
    apiUser: 'synthetic-api-user',
    apiKey: 'synthetic-api-key',
    clientIp: '192.0.2.10',
  }
  const checked = await harness.adapters.testNamecheap(credentials, CHECKED_AT)
  const domains = await harness.adapters.syncConnectionDomains(
    syntheticConnection('namecheap', credentials),
    CHECKED_AT,
  )

  assert.equal(checked.ok, true)
  assert.equal(domains[0].name, 'example.test')
  assert.equal(domains[0].expiresAt, '2027-01-02T00:00:00.000Z')
  assert.equal(domains[0].autoRenew, true)
  assertUnknownHealth(domains[0])
  const commands = requests.map(({ url }) => new URL(url).searchParams.get('Command'))
  assert.deepEqual(commands, ['namecheap.users.getBalances', 'namecheap.domains.getList'])
})

test('IONOS synthetic test and inventory use only the DNS zones read endpoint', async () => {
  const harness = loadExactMainProcessAdapters()
  const requests = []
  harness.setFetcher(async (url, options = {}) => {
    requests.push({ url, options })
    return response(200, {
      items: [{
        properties: { zoneName: 'example.test', enabled: true },
        metadata: { nameservers: ['ns1.example.test'] },
      }],
    })
  })

  const credentials = { keyPrefix: 'synthetic-prefix', keySecret: 'synthetic-secret' }
  const checked = await harness.adapters.testIonos(credentials, CHECKED_AT)
  const domains = await harness.adapters.syncConnectionDomains(
    syntheticConnection('ionos', credentials),
    CHECKED_AT,
  )

  assert.equal(checked.ok, true)
  assert.equal(domains[0].name, 'example.test')
  assert.equal(domains[0].expiresAt, undefined)
  assertUnknownHealth(domains[0])
  assert.equal(requests.every(({ url }) => url.startsWith('https://api.hosting.ionos.com/dns/v1/zones')), true)
  assert.equal(requests.every(({ options }) => options.method === undefined), true)
})

test('Cloudflare synthetic test verifies token then maps read-only zone inventory', async () => {
  const harness = loadExactMainProcessAdapters()
  const requests = []
  harness.setFetcher(async (url, options = {}) => {
    requests.push({ url, options })
    if (url.endsWith('/user/tokens/verify')) {
      return response(200, { success: true, result: { status: 'active' } })
    }
    return response(200, {
      success: true,
      result: [{ name: 'example.test', name_servers: ['a.ns.cloudflare.com'], status: 'active' }],
      result_info: { total_count: 1, total_pages: 1 },
    })
  })

  const credentials = { apiToken: 'Bearer synthetic-token' }
  const checked = await harness.adapters.testCloudflare(credentials, CHECKED_AT)
  const domains = await harness.adapters.syncConnectionDomains(
    syntheticConnection('cloudflare', credentials),
    CHECKED_AT,
  )

  assert.equal(checked.ok, true)
  assert.equal(domains[0].name, 'example.test')
  assert.equal(domains[0].dnsManaged, true)
  assertUnknownHealth(domains[0])
  assert.equal(requests.every(({ options }) => options.headers.authorization === 'Bearer synthetic-token'), true)
  assert.equal(requests.every(({ options }) => options.method === undefined), true)
})

test('unsupported synthetic registrar input fails closed before network access', async () => {
  const harness = loadExactMainProcessAdapters()
  let called = false
  harness.setFetcher(async () => {
    called = true
    return response(200, {})
  })
  await assert.rejects(
    harness.adapters.syncConnectionDomains(syntheticConnection('unsupported'), CHECKED_AT),
    /Unsupported registrar adapter/,
  )
  assert.equal(called, false)
})
