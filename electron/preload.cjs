const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('localFirstDomainManagement', {
  getRuntimeMode: () => ipcRenderer.invoke('runtime:getMode'),
  getPublicIp: () => ipcRenderer.invoke('registrar:getPublicIp'),
  testConnection: (request) => ipcRenderer.invoke('registrar:testConnection', request),
  syncDomains: (connections) => ipcRenderer.invoke('registrar:syncDomains', connections),
})
