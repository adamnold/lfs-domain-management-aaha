const { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { fileURLToPath } = require('node:url')
const { fetchWithTimeout } = require('./network.cjs')
const { VaultService } = require('./vault.cjs')

const APP_ID = 'com.aaha.lfs-domain-management-aaha'
const APP_INDEX_PATH = path.resolve(__dirname, '..', 'dist', 'index.html')
const isSmokeTest = process.argv.includes('--smoke-test')
const isDev = !app.isPackaged && !isSmokeTest
const allowedExternalHosts = new Set([
  'developers.cloudflare.com',
  'developer.hosting.ionos.com',
  'www.namecheap.com',
  'docs.name.com',
  'porkbun.com',
])
let vaultService = null

app.setName('Local-First Domain Management')
app.setAppUserModelId(APP_ID)

if (isSmokeTest) {
  const smokeUserData = process.env.LFS_DOMAIN_SMOKE_USER_DATA
  if (!smokeUserData) {
    throw new Error('LFS_DOMAIN_SMOKE_USER_DATA must point to an empty temporary directory.')
  }
  app.setPath('userData', path.resolve(smokeUserData))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    title: 'Local-First Domain Management — AAHA Local-First Series',
    backgroundColor: '#f7f8fb',
    show: !isSmokeTest,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  })

  win.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppUrl(url)) {
      event.preventDefault()
    }
  })

  if (isSmokeTest) {
    configureSmokeTest(win)
  }

  if (isDev) {
    void win.loadURL('http://127.0.0.1:5173')
  } else {
    void win.loadFile(APP_INDEX_PATH)
  }
}

function configureSmokeTest(win) {
  let finished = false
  const timeout = setTimeout(() => finish(1, 'SMOKE_TEST_FAILED: renderer did not load within 15 seconds.'), 15_000)

  function finish(code, message) {
    if (finished) {
      return
    }
    finished = true
    clearTimeout(timeout)
    const stream = code === 0 ? process.stdout : process.stderr
    stream.write(`${message}\n`)
    setImmediate(() => app.exit(code))
  }

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (isMainFrame) {
      finish(1, `SMOKE_TEST_FAILED: renderer load error ${errorCode}: ${errorDescription}`)
    }
  })

  win.webContents.once('did-finish-load', async () => {
    try {
      const state = await win.webContents.executeJavaScript(`(async () => ({
        title: document.title,
        heading: document.querySelector('h1')?.textContent ?? '',
        bridgeReady: typeof window.localFirstDomainManagement?.getRuntimeMode === 'function',
        secureStorage: await window.localFirstDomainManagement?.secureStorageStatus?.()
      }))()`)
      const valid =
        state.title.includes('Local-First Domain Management') &&
        state.heading.includes('Local-First Domain Management') &&
        state.bridgeReady === true
      finish(
        valid ? 0 : 1,
        valid
          ? JSON.stringify({
              status: 'ok',
              app_version: app.getVersion(),
              app_id: APP_ID,
              secure_storage: state.secureStorage,
            })
          : `SMOKE_TEST_FAILED: ${JSON.stringify(state)}`,
      )
    } catch (error) {
      finish(1, `SMOKE_TEST_FAILED: ${error instanceof Error ? error.message : 'unknown error'}`)
    }
  })
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const url = new URL(rawUrl)
    return url.protocol === 'https:' && allowedExternalHosts.has(url.hostname)
  } catch {
    return false
  }
}

function isTrustedAppUrl(rawUrl) {
  if (isDev) {
    return rawUrl === 'http://127.0.0.1:5173/' || rawUrl.startsWith('http://127.0.0.1:5173/#')
  }

  try {
    const url = new URL(rawUrl)
    return url.protocol === 'file:' && path.resolve(fileURLToPath(url)) === APP_INDEX_PATH
  } catch {
    return false
  }
}

function assertTrustedIpcSender(event) {
  const senderUrl = event.senderFrame?.url || event.sender.getURL()
  if (!isTrustedAppUrl(senderUrl)) {
    throw new Error('Rejected IPC request from an untrusted renderer.')
  }
}

app.whenReady().then(async () => {
  vaultService = new VaultService({
    app,
    safeStorage,
    onAutoLock: (profileId) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send('vault:autoLocked', { profileId })
      }
    },
  })
  await vaultService.initialize()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  vaultService?.close()
})

function requireVaultService() {
  if (!vaultService) {
    throw new Error('The encrypted vault service is not ready.')
  }
  return vaultService
}

function trustedHandle(channel, handler) {
  ipcMain.handle(channel, async (event, ...args) => {
    assertTrustedIpcSender(event)
    return handler(requireVaultService(), ...args)
  })
}

trustedHandle('vault:listProfiles', async (vault) => {
  const profiles = vault.listProfiles()
  return Promise.all(
    profiles.map(async (profile) => ({
      ...profile,
      remembered: await vault.hasRememberedUnlock(profile.id),
    })),
  )
})

trustedHandle('vault:inspectLegacy', (vault, raw) => vault.inspectLegacyProfiles(raw))
trustedHandle('vault:create', (vault, request) => vault.createProfile(request || {}))
trustedHandle('vault:unlock', (vault, request) => vault.unlockProfile(request || {}))
trustedHandle('vault:unlockRemembered', (vault, profileId) => vault.unlockRemembered(profileId))
trustedHandle('vault:migrateLegacy', (vault, request) => vault.migrateLegacyProfile(request || {}))
trustedHandle('vault:lock', (vault, profileId) => vault.lockProfile(profileId))
trustedHandle('vault:status', async (vault, profileId) => ({
  ...vault.vaultStatus(profileId),
  remembered: await vault.hasRememberedUnlock(profileId),
}))
trustedHandle('vault:getData', (vault, profileId) => vault.getData(profileId))
trustedHandle('vault:saveData', (vault, profileId, data) => vault.saveData(profileId, data))
trustedHandle('vault:renameProfile', (vault, profileId, name) => vault.renameProfile(profileId, name))
trustedHandle('vault:deleteProfile', (vault, profileId) => vault.deleteProfile(profileId))
trustedHandle('vault:configureRememberUnlock', (vault, profileId, enabled) =>
  vault.configureRememberUnlock(profileId, enabled === true),
)
trustedHandle('vault:secureStorageStatus', (vault) => vault.secureStorageStatus())

trustedHandle('vault:export', async (vault, profileId) => {
  const payload = await vault.exportProfile(profileId)
  const profile = vault.listProfiles().find((candidate) => candidate.id === profileId)
  const safeName = (profile?.name || 'profile').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80)
  const result = await dialog.showSaveDialog({
    title: 'Export encrypted domain vault',
    defaultPath: `${safeName || 'profile'}.aaha-domain-vault.json`,
    filters: [{ name: 'Encrypted AAHA domain vault', extensions: ['json'] }],
  })
  if (result.canceled || !result.filePath) return { exported: false, canceled: true }
  await fs.writeFile(result.filePath, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  return { exported: true, canceled: false }
})

trustedHandle('vault:import', async (vault, request) => {
  const result = await dialog.showOpenDialog({
    title: 'Import encrypted domain vault',
    properties: ['openFile'],
    filters: [{ name: 'Encrypted AAHA domain vault', extensions: ['json'] }],
  })
  if (result.canceled || result.filePaths.length !== 1) return { imported: false, canceled: true }
  const [filePath] = result.filePaths
  const stat = await fs.stat(filePath)
  if (!stat.isFile() || stat.size > 25 * 1024 * 1024) {
    throw new Error('The selected encrypted vault export is not a bounded regular file.')
  }
  const payload = JSON.parse(await fs.readFile(filePath, 'utf8'))
  return {
    ...(await vault.importProfile({
      payload,
      passphrase: request?.passphrase,
      conflict: request?.conflict,
    })),
    canceled: false,
  }
})

trustedHandle('vault:exportDiagnostics', async (vault) => {
  const diagnostics = await vault.diagnostics()
  const result = await dialog.showSaveDialog({
    title: 'Export redacted diagnostics',
    defaultPath: 'Local-First-Domain-Management-diagnostics.json',
    filters: [{ name: 'JSON diagnostics', extensions: ['json'] }],
  })
  if (result.canceled || !result.filePath) return { exported: false, canceled: true }
  await fs.writeFile(result.filePath, `${JSON.stringify(diagnostics, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  return { exported: true, canceled: false }
})

trustedHandle('vault:deleteAllLocalData', async (vault, confirmation) => {
  const result = await vault.deleteAllLocalData(confirmation)
  await session.defaultSession.clearStorageData()
  await session.defaultSession.clearCache()
  return result
})

ipcMain.handle('runtime:getMode', (event) => {
  assertTrustedIpcSender(event)
  return {
    shell: 'electron',
    packaged: app.isPackaged,
  }
})

ipcMain.handle('registrar:getPublicIp', async (event) => {
  assertTrustedIpcSender(event)
  const response = await fetchWithTimeout('https://api.ipify.org?format=json', {
    headers: { accept: 'application/json' },
  })
  if (!response.ok) {
    throw new Error(`Public IP lookup failed with HTTP ${response.status}`)
  }
  return response.json()
})

ipcMain.handle('registrar:testConnection', async (event, request) => {
  assertTrustedIpcSender(event)
  const checkedAt = new Date().toISOString()

  try {
    switch (request.registrar) {
      case 'porkbun':
        return await testPorkbun(request.credentials, checkedAt)
      case 'namecom':
        return await testNameCom(request.credentials, checkedAt)
      case 'namecheap':
        return await testNamecheap(request.credentials, checkedAt)
      case 'ionos':
        return await testIonos(request.credentials, checkedAt)
      case 'cloudflare':
        return await testCloudflare(request.credentials, checkedAt)
      default:
        return {
          ok: false,
          checkedAt,
          message: 'Unsupported registrar adapter.',
        }
    }
  } catch (error) {
    return {
      ok: false,
      checkedAt,
      message: error instanceof Error ? error.message : 'Connection test failed.',
    }
  }
})

ipcMain.handle('registrar:syncDomains', async (event, connections) => {
  assertTrustedIpcSender(event)
  const checkedAt = new Date().toISOString()
  const domains = []
  const results = []

  for (const connection of Array.isArray(connections) ? connections : []) {
    try {
      const syncedDomains = await syncConnectionDomains(connection, checkedAt)
      domains.push(...syncedDomains)
      results.push({
        connectionId: connection.id,
        registrar: connection.registrar,
        label: connection.label,
        ok: true,
        checkedAt,
        message: `Synced ${syncedDomains.length} domain(s).`,
        domainCount: syncedDomains.length,
      })
    } catch (error) {
      results.push({
        connectionId: connection.id,
        registrar: connection.registrar,
        label: connection.label,
        ok: false,
        checkedAt,
        message: error instanceof Error ? error.message : 'Domain sync failed.',
        domainCount: 0,
      })
    }
  }

  return { checkedAt, domains, results }
})

ipcMain.handle('registrar:syncConnection', async (event, connection) => {
  assertTrustedIpcSender(event)
  const checkedAt = new Date().toISOString()
  try {
    const domains = await syncConnectionDomains(connection, checkedAt)
    return {
      checkedAt,
      domains,
      results: [{
        connectionId: connection.id,
        registrar: connection.registrar,
        label: connection.label,
        ok: true,
        checkedAt,
        message: `Synced ${domains.length} domain(s).`,
        domainCount: domains.length,
      }],
    }
  } catch (error) {
    return {
      checkedAt,
      domains: [],
      results: [{
        connectionId: connection.id,
        registrar: connection.registrar,
        label: connection.label,
        ok: false,
        checkedAt,
        message: error instanceof Error ? error.message : 'Domain sync failed.',
        domainCount: 0,
      }],
    }
  }
})

async function syncConnectionDomains(connection, checkedAt) {
  switch (connection.registrar) {
    case 'porkbun':
      return syncPorkbunDomains(connection, checkedAt)
    case 'namecom':
      return syncNameComDomains(connection, checkedAt)
    case 'namecheap':
      return syncNamecheapDomains(connection, checkedAt)
    case 'ionos':
      return syncIonosDomains(connection, checkedAt)
    case 'cloudflare':
      return syncCloudflareDomains(connection, checkedAt)
    default:
      throw new Error('Unsupported registrar adapter.')
  }
}

async function testPorkbun(credentials, checkedAt) {
  const apiKey = cleanCredential(credentials.apiKey)
  const secretApiKey = cleanCredential(credentials.secretApiKey)
  const response = await fetchWithTimeout('https://api.porkbun.com/api/json/v3/ping', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      apikey: apiKey,
      secretapikey: secretApiKey,
    }),
  })
  const payload = await readJsonOrText(response)
  return {
    ok: response.ok && payload.status === 'SUCCESS',
    checkedAt,
    message:
      response.ok && payload.status === 'SUCCESS'
        ? 'Porkbun API credentials are valid.'
        : payload.message || `Porkbun returned HTTP ${response.status}.`,
  }
}

async function testNameCom(credentials, checkedAt) {
  const environment = cleanCredential(credentials.environment) || 'production'
  const username = normalizeNameComUsername(cleanCredential(credentials.username), environment)
  const apiToken = cleanCredential(credentials.apiToken)
  const baseUrl =
    environment === 'sandbox'
      ? 'https://api.dev.name.com/core/v1'
      : 'https://api.name.com/core/v1'
  const auth = Buffer.from(`${username}:${apiToken}`).toString('base64')
  const response = await fetchWithTimeout(`${baseUrl}/hello`, {
    headers: {
      accept: 'application/json',
      authorization: `Basic ${auth}`,
    },
  })
  const payload = await readJsonOrText(response)
  const environmentLabel = environment === 'sandbox' ? 'sandbox' : 'production'
  return {
    ok: response.ok,
    checkedAt,
    message: response.ok
      ? `Name.com ${environmentLabel} credentials are valid for ${payload.username || username}.`
      : nameComFailureMessage(response.status, payload, environment),
  }
}

async function testNamecheap(credentials, checkedAt) {
  const username = cleanCredential(credentials.username)
  const params = new URLSearchParams({
    ApiUser: cleanCredential(credentials.apiUser) || username,
    ApiKey: cleanCredential(credentials.apiKey),
    UserName: username,
    ClientIp: cleanCredential(credentials.clientIp),
    Command: 'namecheap.users.getBalances',
  })
  const response = await fetchWithTimeout(`https://api.namecheap.com/xml.response?${params.toString()}`, {
    headers: { accept: 'application/xml,text/xml,*/*' },
  })
  const text = await response.text()
  const ok = response.ok && text.includes('Status="OK"')
  const apiError = text.match(/<Error[^>]*>([^<]+)<\/Error>/)?.[1]
  return {
    ok,
    checkedAt,
    message: ok
      ? 'Namecheap API credentials and whitelisted IPv4 are valid.'
      : apiError || `Namecheap returned HTTP ${response.status}.`,
  }
}

async function testIonos(credentials, checkedAt) {
  const apiKey = buildIonosApiKey(credentials)
  const response = await fetchWithTimeout('https://api.hosting.ionos.com/dns/v1/zones', {
    headers: {
      accept: 'application/json',
      'x-api-key': apiKey,
    },
  })
  const payload = await readJsonOrText(response)
  const zoneCount = Array.isArray(payload) ? payload.length : payload.items?.length
  return {
    ok: response.ok,
    checkedAt,
    message: response.ok
      ? `IONOS DNS API credentials are valid${Number.isFinite(zoneCount) ? `; ${zoneCount} zone(s) visible.` : '.'}`
      : `IONOS returned HTTP ${response.status}: ${extractApiMessage(payload)}`,
  }
}

async function testCloudflare(credentials, checkedAt) {
  const apiToken = cleanCloudflareToken(credentials.apiToken)
  const verifyResponse = await fetchWithTimeout('https://api.cloudflare.com/client/v4/user/tokens/verify', {
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${apiToken}`,
    },
  })
  const verifyPayload = await readJsonOrText(verifyResponse)

  if (!verifyResponse.ok || verifyPayload.success !== true) {
    return {
      ok: false,
      checkedAt,
      message: `Cloudflare token verification failed: ${cloudflareFailureMessage(verifyPayload)}`,
    }
  }

  const zonesResponse = await fetchWithTimeout('https://api.cloudflare.com/client/v4/zones?per_page=5', {
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${apiToken}`,
    },
  })
  const zonesPayload = await readJsonOrText(zonesResponse)
  const zoneCount = zonesPayload.result_info?.total_count ?? zonesPayload.result?.length

  return {
    ok: zonesResponse.ok && zonesPayload.success === true,
    checkedAt,
    message:
      zonesResponse.ok && zonesPayload.success === true
        ? `Cloudflare token is valid and can list ${zoneCount ?? 'available'} zone(s).`
        : `Cloudflare token is valid, but zone listing failed: ${extractApiMessage(zonesPayload)}`,
  }
}

async function syncPorkbunDomains(connection, checkedAt) {
  const credentials = connection.credentials || {}
  const apiKey = cleanCredential(credentials.apiKey)
  const secretApiKey = cleanCredential(credentials.secretApiKey)
  const domains = []
  let start = 0

  while (true) {
    const response = await fetchWithTimeout('https://api.porkbun.com/api/json/v3/domain/listAll', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        apikey: apiKey,
        secretapikey: secretApiKey,
        start,
        includeLabels: 'yes',
      }),
    })
    const payload = await readJsonOrText(response)

    if (!response.ok || payload.status !== 'SUCCESS') {
      throw new Error(`Porkbun sync failed: ${payload.message || extractApiMessage(payload)}`)
    }

    const page = Array.isArray(payload.domains) ? payload.domains : []
    domains.push(...page.map((domain) => mapDomain(connection, checkedAt, {
      name: domain.domain,
      expiresAt: toIsoDate(domain.expireDate),
      autoRenew: intFlag(domain.autoRenew),
      nameservers: [],
      dnsManaged: domain.apiAccess === 1 || domain.notLocal === 0,
      tags: Array.isArray(domain.labels) ? domain.labels.map((label) => label.title).filter(Boolean) : [],
    })))

    if (page.length < 1000) {
      break
    }
    start += page.length
  }

  return domains.filter((domain) => domain.name)
}

async function syncNameComDomains(connection, checkedAt) {
  const credentials = connection.credentials || {}
  const environment = cleanCredential(credentials.environment) || 'production'
  const username = normalizeNameComUsername(cleanCredential(credentials.username), environment)
  const apiToken = cleanCredential(credentials.apiToken)
  const baseUrl =
    environment === 'sandbox'
      ? 'https://api.dev.name.com/core/v1'
      : 'https://api.name.com/core/v1'
  const auth = Buffer.from(`${username}:${apiToken}`).toString('base64')
  const domains = []
  let page = 1

  while (true) {
    const response = await fetchWithTimeout(`${baseUrl}/domains?perPage=1000&page=${page}`, {
      headers: {
        accept: 'application/json',
        authorization: `Basic ${auth}`,
      },
    })
    const payload = await readJsonOrText(response)

    if (!response.ok) {
      throw new Error(nameComFailureMessage(response.status, payload, environment))
    }

    const pageDomains = Array.isArray(payload.domains) ? payload.domains : []
    domains.push(...pageDomains.map((domain) => mapDomain(connection, checkedAt, {
      name: domain.domainName,
      expiresAt: toIsoDate(domain.expireDate),
      autoRenew: booleanOrUndefined(domain.autorenewEnabled),
      nameservers: stringArray(domain.nameservers),
      dnsManaged: stringArray(domain.nameservers).some((nameserver) => nameserver.includes('name.com')),
      tags: [],
    })))

    if (!payload.nextPage || pageDomains.length === 0) {
      break
    }
    page = payload.nextPage
  }

  return domains.filter((domain) => domain.name)
}

async function syncNamecheapDomains(connection, checkedAt) {
  const credentials = connection.credentials || {}
  const username = cleanCredential(credentials.username)
  const apiUser = cleanCredential(credentials.apiUser) || username
  const allDomains = []
  let page = 1

  while (true) {
    const params = new URLSearchParams({
      ApiUser: apiUser,
      ApiKey: cleanCredential(credentials.apiKey),
      UserName: username,
      ClientIp: cleanCredential(credentials.clientIp),
      Command: 'namecheap.domains.getList',
      ListType: 'ALL',
      Page: String(page),
      PageSize: '100',
    })
    const response = await fetchWithTimeout(`https://api.namecheap.com/xml.response?${params.toString()}`, {
      headers: { accept: 'application/xml,text/xml,*/*' },
    })
    const text = await response.text()

    if (!response.ok || !text.includes('Status="OK"')) {
      throw new Error(`Namecheap sync failed: ${extractNamecheapError(text) || `HTTP ${response.status}`}`)
    }

    const pageDomains = parseNamecheapDomains(text)
    allDomains.push(...pageDomains.map((domain) => mapDomain(connection, checkedAt, {
      name: domain.Name,
      expiresAt: toIsoDate(domain.Expires),
      autoRenew: booleanAttribute(domain.AutoRenew),
      nameservers: [],
      dnsManaged: booleanAttribute(domain.IsOurDNS) === true,
      tags: [],
    })))

    const totalItems = numberFromXmlTag(text, 'TotalItems')
    const pageSize = numberFromXmlTag(text, 'PageSize') || 100
    if (page * pageSize >= totalItems || pageDomains.length === 0) {
      break
    }
    page += 1
  }

  return allDomains.filter((domain) => domain.name)
}

async function syncIonosDomains(connection, checkedAt) {
  const response = await fetchWithTimeout('https://api.hosting.ionos.com/dns/v1/zones?limit=1000', {
    headers: {
      accept: 'application/json',
      'x-api-key': buildIonosApiKey(connection.credentials || {}),
    },
  })
  const payload = await readJsonOrText(response)

  if (!response.ok) {
    throw new Error(`IONOS sync failed: HTTP ${response.status}: ${extractApiMessage(payload)}`)
  }

  const zones = Array.isArray(payload.items) ? payload.items : Array.isArray(payload) ? payload : []
  return zones.map((zone) => mapDomain(connection, checkedAt, {
    name: zone.properties?.zoneName || zone.zoneName || zone.name,
    expiresAt: undefined,
    autoRenew: undefined,
    nameservers: stringArray(zone.metadata?.nameservers),
    dnsManaged: zone.properties?.enabled !== false,
    tags: ['DNS zone'],
  })).filter((domain) => domain.name)
}

async function syncCloudflareDomains(connection, checkedAt) {
  const apiToken = cleanCloudflareToken(connection.credentials?.apiToken)
  const domains = []
  let page = 1

  while (true) {
    const response = await fetchWithTimeout(`https://api.cloudflare.com/client/v4/zones?per_page=100&page=${page}`, {
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${apiToken}`,
      },
    })
    const payload = await readJsonOrText(response)

    if (!response.ok || payload.success !== true) {
      throw new Error(`Cloudflare sync failed: ${extractApiMessage(payload)}`)
    }

    const zones = Array.isArray(payload.result) ? payload.result : []
    domains.push(...zones.map((zone) => mapDomain(connection, checkedAt, {
      name: zone.name,
      expiresAt: undefined,
      autoRenew: undefined,
      nameservers: stringArray(zone.name_servers),
      dnsManaged: true,
      tags: zone.status ? [zone.status] : [],
    })))

    const resultInfo = payload.result_info || {}
    if (!resultInfo.total_pages || page >= resultInfo.total_pages || zones.length === 0) {
      break
    }
    page += 1
  }

  return domains.filter((domain) => domain.name)
}

function mapDomain(connection, checkedAt, domain) {
  const name = cleanCredential(domain.name).toLowerCase()
  return {
    id: `${connection.id}:${name}`,
    name,
    registrar: connection.registrar,
    connectionId: connection.id,
    expiresAt: domain.expiresAt,
    autoRenew: domain.autoRenew,
    nameservers: stringArray(domain.nameservers),
    dnsManaged: Boolean(domain.dnsManaged),
    tags: stringArray(domain.tags),
    updatedAt: checkedAt,
    health: {
      dns: 'unknown',
      ssl: 'unknown',
      mail: 'unknown',
      security: 'unknown',
    },
  }
}

function stringArray(value) {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .map((item) => cleanCredential(item))
    .filter(Boolean)
}

function intFlag(value) {
  if (value === undefined || value === null || value === '') {
    return undefined
  }
  return Number(value) === 1
}

function booleanOrUndefined(value) {
  if (typeof value === 'boolean') {
    return value
  }
  if (value === undefined || value === null || value === '') {
    return undefined
  }
  return String(value).toLowerCase() === 'true' || String(value) === '1'
}

function booleanAttribute(value) {
  if (value === undefined || value === null || value === '') {
    return undefined
  }
  return String(value).toLowerCase() === 'true'
}

function toIsoDate(value) {
  const raw = cleanCredential(value)
  if (!raw) {
    return undefined
  }

  const namecheapDate = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (namecheapDate) {
    const [, month, day, year] = namecheapDate
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).toISOString()
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T00:00:00Z`).toISOString()
  }

  const normalized = raw.includes(' ') && !raw.includes('T') ? raw.replace(' ', 'T') : raw
  const date = new Date(normalized.endsWith('Z') ? normalized : `${normalized}Z`)
  if (Number.isNaN(date.getTime())) {
    return undefined
  }
  return date.toISOString()
}

function parseNamecheapDomains(xml) {
  const domains = []
  const domainPattern = /<Domain\b([^>]*)\/\s*>/g
  let match = domainPattern.exec(xml)

  while (match) {
    domains.push(parseXmlAttributes(match[1]))
    match = domainPattern.exec(xml)
  }

  return domains
}

function parseXmlAttributes(attributeText) {
  const attributes = {}
  const attributePattern = /(\w+)="([^"]*)"/g
  let match = attributePattern.exec(attributeText)

  while (match) {
    attributes[match[1]] = decodeXml(match[2])
    match = attributePattern.exec(attributeText)
  }

  return attributes
}

function decodeXml(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

function numberFromXmlTag(xml, tagName) {
  const match = xml.match(new RegExp(`<${tagName}>(\\d+)<\\/${tagName}>`))
  return match ? Number(match[1]) : 0
}

function extractNamecheapError(xml) {
  return xml.match(/<Error[^>]*>([^<]+)<\/Error>/)?.[1]
}

function buildIonosApiKey(credentials) {
  const combined = cleanCredential(credentials.apiKey)
  if (combined) {
    return combined
  }

  const keyPrefix = cleanCredential(credentials.keyPrefix)
  const keySecret = cleanCredential(credentials.keySecret)
  return `${keyPrefix}.${keySecret}`
}

function normalizeNameComUsername(username, environment) {
  if (environment !== 'sandbox' || username.endsWith('-test')) {
    return username
  }
  return `${username}-test`
}

function nameComFailureMessage(status, payload, environment) {
  const message = extractApiMessage(payload)
  const sandboxHelp =
    environment === 'sandbox'
      ? ' Sandbox requires a separate sandbox token and a username ending in -test.'
      : ''
  const accessHelp =
    status === 401 || status === 403
      ? ' If two-step verification is enabled, turn on Name.com API access under Security Settings > Name.com API.'
      : ''
  return `Name.com returned HTTP ${status}: ${message}.${sandboxHelp}${accessHelp}`.trim()
}

async function readJsonOrText(response) {
  const text = await response.text()
  if (!text) {
    return {}
  }

  try {
    return JSON.parse(text)
  } catch {
    return { message: text }
  }
}

function extractApiMessage(payload) {
  if (!payload || typeof payload !== 'object') {
    return 'No response details.'
  }
  if (typeof payload.message === 'string') {
    return payload.message
  }
  if (typeof payload.details === 'string') {
    return payload.details
  }
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    return payload.errors
      .map((error) => error.message || error.detail || JSON.stringify(error))
      .join('; ')
  }
  if (Array.isArray(payload.messages) && payload.messages.length > 0) {
    return payload.messages
      .map((message) => message.message || message.detail || JSON.stringify(message))
      .join('; ')
  }
  return 'No response details.'
}

function cleanCredential(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function cleanCloudflareToken(value) {
  const token = cleanCredential(value).replace(/^["']|["']$/g, '')
  const bearerMatch = token.match(/Bearer\s+([A-Za-z0-9._-]+)/i)
  return bearerMatch ? bearerMatch[1] : token
}

function cloudflareFailureMessage(payload) {
  const message = extractApiMessage(payload)
  return `${message}. Use the user API token secret only; Account ID is not required for token verification. Do not paste the token name, token ID, Global API Key, or full curl command.`
}
