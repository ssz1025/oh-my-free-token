const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron')
const path = require('node:path')
const { createFreeModelService } = require('./free-model/service.cjs')
const { createGateway } = require('./free-model/gateway.cjs')

const devServerUrl = process.env.VITE_DEV_SERVER_URL

let freeModel = null
let gateway = null

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#07080A',
    show: false,
    title: 'oh-my-free-token',
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 22 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  win.once('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (devServerUrl) {
    win.loadURL(devServerUrl)
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  return win
}

function registerFreeModelIpc() {
  ipcMain.handle('free:snapshot', () => ({
    ...freeModel.snapshot(),
    gatewayRuntime: gateway.status(),
  }))

  ipcMain.handle('free:catalog', async (_event, opts) => freeModel.catalog(opts ?? {}))

  ipcMain.handle('free:channel:save', (_event, { id, patch }) => freeModel.saveChannel(id, patch ?? {}))

  ipcMain.handle('free:test', async (_event, id) => freeModel.quickTest(id))

  ipcMain.handle('free:chat', async (event, request) => {
    const requestId = String(request?.requestId ?? '')
    const sender = event.sender
    try {
      const result = await freeModel.chat({
        ...request,
        source: 'app',
        onDelta: (text) => {
          if (requestId && !sender.isDestroyed()) sender.send('free:delta', { requestId, text, kind: 'content' })
        },
        onReasoning: (text) => {
          if (requestId && !sender.isDestroyed()) sender.send('free:delta', { requestId, text, kind: 'reasoning' })
        },
      })
      return { ok: true, ...result }
    } catch (error) {
      return {
        ok: false,
        message: error?.message ?? String(error),
        code: error?.code ?? 'UPSTREAM',
        status: error?.status ?? null,
      }
    }
  })

  ipcMain.handle('free:insights', () => freeModel.insights())
  ipcMain.handle('free:model:probe', async (_event, key) => freeModel.probeModel(key))
  ipcMain.handle('free:models:probe', async (_event, payload) => freeModel.probeModels(payload?.keys, payload?.opts))

  ipcMain.handle('free:usage', () => freeModel.usage())
  ipcMain.handle('free:usage:reset', () => {
    freeModel.resetUsage()
    return freeModel.usage()
  })

  ipcMain.handle('free:gateway:toggle', async (_event, enabled) => {
    if (enabled) return gateway.start()
    return gateway.stop()
  })
  ipcMain.handle('free:gateway:key:create', (_event, payload) => freeModel.createKey(payload?.label ?? '', payload?.expiresAt ?? 0))
  ipcMain.handle('free:gateway:key:expiry', (_event, payload) => freeModel.setKeyExpiry(payload?.id, payload?.expiresAt ?? 0))
  ipcMain.handle('free:gateway:key:rotate', (_event, id) => freeModel.rotateKey(id))
  ipcMain.handle('free:gateway:key:delete', (_event, id) => freeModel.deleteKey(id))

  ipcMain.handle('free:contract:import', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const picked = await dialog.showOpenDialog(win, {
      title: '选择官方工具契约 JSON',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true }
    try {
      const result = freeModel.importContract(picked.filePaths[0])
      return { canceled: false, contract: result.contract, warnings: result.warnings }
    } catch (error) {
      return { canceled: false, error: error?.message ?? String(error) }
    }
  })
  ipcMain.handle('free:contract:clear', () => freeModel.clearContract())

  ipcMain.handle('free:router:patch', (_event, patch) => freeModel.patchRouter(patch ?? {}))
  ipcMain.handle('free:router:rate', (_event, payload) => freeModel.rateModel(payload?.key, payload?.stars ?? null))

  // 一键测试网关：真的从本机发一条 HTTP 请求，和外部调用方走同一条路。
  ipcMain.handle('free:gateway:test', async () => {
    if (!gateway.status().running) {
      const started = await gateway.start()
      if (!started.running) {
        return { ok: false, message: started.lastError || '网关没能启动', status: 0, latencyMs: 0 }
      }
    }
    const key = freeModel.gatewayKeys()[0]
    if (!key) return { ok: false, message: '还没有可用密钥', status: 0, latencyMs: 0 }
    const alias = freeModel.snapshot().router.alias
    const url = `${gateway.status().url}/chat/completions`
    const startedAt = Date.now()
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${key.key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: alias,
          messages: [{ role: 'user', content: '只回复两个字：收到' }],
          max_tokens: 64,
        }),
      })
      const text = await response.text()
      let body = null
      try {
        body = JSON.parse(text)
      } catch {
        body = null
      }
      return {
        ok: response.ok,
        status: response.status,
        latencyMs: Date.now() - startedAt,
        model: body?.model || '',
        channel: body?.pooltoken?.channel || response.headers.get('x-pooltoken-channel') || '',
        text: body?.choices?.[0]?.message?.content ?? '',
        message: response.ok ? '' : (body?.error?.message ?? text.slice(0, 240)),
      }
    } catch (error) {
      return { ok: false, status: 0, latencyMs: Date.now() - startedAt, message: error?.message ?? String(error) }
    }
  })
}

/**
 * 首屏渲染完成后再拉起网关：端口监听不参与启动关键路径，
 * 起来之后再把实际地址推给界面，用于“本地网关已开启”的提示。
 */
function startGatewayAfterPaint(win) {
  const kick = () => {
    gateway.start()
      .then((status) => {
        if (!status.running || win.isDestroyed()) return
        win.webContents.send('free:gateway:ready', { url: status.url, port: status.port })
      })
      .catch(() => {})
  }
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', kick)
  } else {
    kick()
  }
}

app.whenReady().then(() => {
  freeModel = createFreeModelService({ dataDir: path.join(app.getPath('userData'), 'free-model') })
  gateway = createGateway({ service: freeModel })
  registerFreeModelIpc()
  const win = createWindow()
  if (freeModel.gatewaySettings().enabled) startGatewayAfterPaint(win)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const next = createWindow()
      if (freeModel.gatewaySettings().enabled) startGatewayAfterPaint(next)
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  gateway?.stop({ persist: false })
  freeModel?.dispose()
})
