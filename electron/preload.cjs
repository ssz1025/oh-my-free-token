const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('poolToken', {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  free: {
    snapshot: () => ipcRenderer.invoke('free:snapshot'),
    catalog: (opts) => ipcRenderer.invoke('free:catalog', opts),
    saveChannel: (id, patch) => ipcRenderer.invoke('free:channel:save', { id, patch }),
    test: (id) => ipcRenderer.invoke('free:test', id),
    chat: (request) => ipcRenderer.invoke('free:chat', request),
    insights: () => ipcRenderer.invoke('free:insights'),
    probeModel: (key) => ipcRenderer.invoke('free:model:probe', key),
    probeModels: (keys, opts) => ipcRenderer.invoke('free:models:probe', { keys, opts }),
    usage: () => ipcRenderer.invoke('free:usage'),
    resetUsage: () => ipcRenderer.invoke('free:usage:reset'),
    toggleGateway: (enabled) => ipcRenderer.invoke('free:gateway:toggle', enabled),
    createKey: (label, expiresAt = 0) => ipcRenderer.invoke('free:gateway:key:create', { label, expiresAt }),
    setKeyExpiry: (id, expiresAt) => ipcRenderer.invoke('free:gateway:key:expiry', { id, expiresAt }),
    rotateKey: (id) => ipcRenderer.invoke('free:gateway:key:rotate', id),
    deleteKey: (id) => ipcRenderer.invoke('free:gateway:key:delete', id),
    importContract: () => ipcRenderer.invoke('free:contract:import'),
    clearContract: () => ipcRenderer.invoke('free:contract:clear'),
    patchRouter: (patch) => ipcRenderer.invoke('free:router:patch', patch),
    rateModel: (key, stars) => ipcRenderer.invoke('free:router:rate', { key, stars }),
    testGateway: () => ipcRenderer.invoke('free:gateway:test'),
    onDelta: (handler) => {
      const listener = (_event, payload) => handler(payload)
      ipcRenderer.on('free:delta', listener)
      return () => ipcRenderer.removeListener('free:delta', listener)
    },
    onGatewayReady: (handler) => {
      const listener = (_event, payload) => handler(payload)
      ipcRenderer.on('free:gateway:ready', listener)
      return () => ipcRenderer.removeListener('free:gateway:ready', listener)
    },
  },
})
