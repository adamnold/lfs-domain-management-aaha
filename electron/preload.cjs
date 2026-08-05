const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('localFirstDomainManagement', {
  getRuntimeMode: () => ipcRenderer.invoke('runtime:getMode'),
  getPublicIp: () => ipcRenderer.invoke('registrar:getPublicIp'),
  testConnection: (request) => ipcRenderer.invoke('registrar:testConnection', request),
  syncDomains: (connections) => ipcRenderer.invoke('registrar:syncDomains', connections),
  syncConnection: (connection) => ipcRenderer.invoke('registrar:syncConnection', connection),
  listProfiles: () => ipcRenderer.invoke('vault:listProfiles'),
  inspectLegacyProfiles: (raw) => ipcRenderer.invoke('vault:inspectLegacy', raw),
  createProfile: (request) => ipcRenderer.invoke('vault:create', request),
  unlockProfile: (request) => ipcRenderer.invoke('vault:unlock', request),
  unlockRemembered: (profileId) => ipcRenderer.invoke('vault:unlockRemembered', profileId),
  migrateLegacyProfile: (request) => ipcRenderer.invoke('vault:migrateLegacy', request),
  lockProfile: (profileId) => ipcRenderer.invoke('vault:lock', profileId),
  vaultStatus: (profileId) => ipcRenderer.invoke('vault:status', profileId),
  getVaultData: (profileId) => ipcRenderer.invoke('vault:getData', profileId),
  saveVaultData: (profileId, data) => ipcRenderer.invoke('vault:saveData', profileId, data),
  renameProfile: (profileId, name) => ipcRenderer.invoke('vault:renameProfile', profileId, name),
  deleteProfile: (profileId) => ipcRenderer.invoke('vault:deleteProfile', profileId),
  configureRememberUnlock: (profileId, enabled) =>
    ipcRenderer.invoke('vault:configureRememberUnlock', profileId, enabled),
  secureStorageStatus: () => ipcRenderer.invoke('vault:secureStorageStatus'),
  exportVault: (profileId) => ipcRenderer.invoke('vault:export', profileId),
  importVault: (request) => ipcRenderer.invoke('vault:import', request),
  exportDiagnostics: () => ipcRenderer.invoke('vault:exportDiagnostics'),
  deleteAllLocalData: (confirmation) => ipcRenderer.invoke('vault:deleteAllLocalData', confirmation),
  onVaultAutoLocked: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('vault:autoLocked', listener)
    return () => ipcRenderer.removeListener('vault:autoLocked', listener)
  },
})
