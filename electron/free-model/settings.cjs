'use strict'

/**
 * 本机配置：渠道开关、各渠道的 Key 与 Base URL、本地网关的端口与密钥。
 *
 * 文件权限 0600，密钥只落在本机；渲染进程永远只拿到 `hasKey` 与末四位。
 */

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { CHANNELS } = require('./providers.cjs')
const { DEFAULT_ALIAS } = require('./router.cjs')

const FILE = 'free-model.json'
// v2：本地网关改为默认开启。老配置升级时跟随新默认，之后尊重用户在界面里的关闭选择。
const CONFIG_VERSION = 2

function blankChannel(channel) {
  return {
    enabled: Boolean(channel.defaultEnabled),
    apiKey: '',
    baseUrl: '',
    status: 'unknown',
    lastError: '',
    modelCount: 0,
    checkedAt: 0,
  }
}

function defaults() {
  const channels = {}
  for (const channel of CHANNELS) channels[channel.id] = blankChannel(channel)
  return {
    version: CONFIG_VERSION,
    channels,
    gateway: { enabled: true, port: 8788, keys: [] },
    contract: { version: '', importedAt: 0 },
    router: { alias: DEFAULT_ALIAS, models: [], ratings: {} },
    sessionSeed: crypto.randomUUID(),
  }
}

function normalizeRouter(router) {
  const saved = router && typeof router === 'object' ? router : {}
  const alias = typeof saved.alias === 'string' && saved.alias.trim() ? saved.alias.trim().slice(0, 64) : DEFAULT_ALIAS
  const models = Array.isArray(saved.models)
    ? [...new Set(saved.models.filter((key) => typeof key === 'string' && key))]
    : []
  const ratings = {}
  for (const [key, value] of Object.entries(saved.ratings ?? {})) {
    if (typeof key !== 'string' || !key) continue
    // 老版本只有 up/down，迁移成一星到五星
    if (value === 'up') ratings[key] = 5
    else if (value === 'down') ratings[key] = 1
    else if (Number.isFinite(Number(value))) ratings[key] = Math.min(5, Math.max(1, Math.round(Number(value))))
  }
  return { alias, models, ratings }
}

/** 铸一把网关密钥。标签只用于界面区分调用方，不参与鉴权。 */
function mintKey(label, expiresAt = 0) {
  const expiry = Number(expiresAt)
  return {
    id: crypto.randomUUID(),
    label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 40) : '未命名密钥',
    key: `ptk-${crypto.randomBytes(18).toString('hex')}`,
    createdAt: Date.now(),
    // 0 表示永不过期
    expiresAt: Number.isFinite(expiry) && expiry > 0 ? expiry : 0,
  }
}

/**
 * 网关配置迁移：早期版本只有一把 `gateway.key`，这里把它收进 keys 数组，
 * 避免老用户升级后密钥凭空消失。
 */
function normalizeGateway(gateway) {
  const saved = gateway && typeof gateway === 'object' ? gateway : {}
  const keys = Array.isArray(saved.keys)
    ? saved.keys
        .filter((entry) => entry && typeof entry.id === 'string' && typeof entry.key === 'string')
        .map((entry) => ({
          id: entry.id,
          label: typeof entry.label === 'string' && entry.label ? entry.label : '未命名密钥',
          key: entry.key,
          createdAt: Number(entry.createdAt) || Date.now(),
          expiresAt: Number(entry.expiresAt) > 0 ? Number(entry.expiresAt) : 0,
        }))
    : []
  if (keys.length === 0 && typeof saved.key === 'string' && saved.key) {
    keys.push({ id: crypto.randomUUID(), label: '默认密钥', key: saved.key, createdAt: Date.now(), expiresAt: 0 })
  }
  return {
    enabled: typeof saved.enabled === 'boolean' ? saved.enabled : true,
    port: Number(saved.port) || 8788,
    keys,
  }
}

function merge(base, saved) {
  const next = { ...base, ...saved }
  next.channels = { ...base.channels }
  for (const [id, value] of Object.entries(saved?.channels ?? {})) {
    next.channels[id] = { ...(base.channels[id] ?? blankChannel({})), ...value }
  }
  next.gateway = normalizeGateway(saved?.gateway ?? base.gateway)
  // 老版本没有“默认开启”的语义，升级时按新默认打开一次。
  if (!saved || Number(saved.version ?? 1) < CONFIG_VERSION) next.gateway.enabled = true
  next.version = CONFIG_VERSION
  next.contract = { ...base.contract, ...(saved?.contract ?? {}) }
  next.router = normalizeRouter(saved?.router ?? base.router)
  return next
}

function readJson(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function createSettings(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true })
  const file = path.join(dataDir, FILE)
  let state = merge(defaults(), readJson(file))

  function save() {
    const temp = `${file}.tmp`
    fs.writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600 })
    fs.renameSync(temp, file)
    try {
      fs.chmodSync(file, 0o600)
    } catch {
      /* Windows 上 chmod 不影响 ACL，忽略即可 */
    }
  }

  save()

  return {
    file,
    get() {
      return state
    },
    channel(id) {
      return state.channels[id]
    },
    patchChannel(id, patch) {
      const current = state.channels[id]
      if (!current) return null
      const next = { ...current }
      if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled
      if (typeof patch.apiKey === 'string') next.apiKey = patch.apiKey.trim()
      if (typeof patch.baseUrl === 'string') next.baseUrl = patch.baseUrl.trim().replace(/\/+$/, '')
      if (patch.clearKey === true) next.apiKey = ''
      state.channels[id] = next
      save()
      return next
    },
    markChannel(id, patch) {
      const current = state.channels[id]
      if (!current) return
      state.channels[id] = { ...current, ...patch }
      save()
    },
    gateway() {
      return state.gateway
    },
    patchGateway(patch) {
      const { keys, ...rest } = patch ?? {}
      state.gateway = { ...state.gateway, ...rest }
      save()
      return state.gateway
    },
    gatewayKeys() {
      return state.gateway.keys
    },
    /** 至少留一把密钥：没有任何一把时，网关开起来也没人能用。 */
    ensureGatewayKey() {
      if (state.gateway.keys.length === 0) {
        state.gateway.keys.push(mintKey('默认密钥'))
        save()
      }
      return state.gateway.keys[0]
    },
    createKey(label, expiresAt = 0) {
      const entry = mintKey(label, expiresAt)
      state.gateway.keys.push(entry)
      save()
      return entry
    },
    rotateKey(id) {
      const entry = state.gateway.keys.find((item) => item.id === id)
      if (!entry) return null
      entry.key = `ptk-${crypto.randomBytes(18).toString('hex')}`
      save()
      return entry
    },
    /** 设置过期时间：0 表示永久；传过去的毫秒时间戳即到期时刻。 */
    setKeyExpiry(id, expiresAt) {
      const entry = state.gateway.keys.find((item) => item.id === id)
      if (!entry) return null
      const value = Number(expiresAt)
      entry.expiresAt = Number.isFinite(value) && value > 0 ? value : 0
      save()
      return entry
    },
    deleteKey(id) {
      state.gateway.keys = state.gateway.keys.filter((item) => item.id !== id)
      save()
      return state.gateway.keys
    },
    router() {
      return state.router
    },
    patchRouter(patch) {
      const next = { ...state.router }
      if (typeof patch.alias === 'string') next.alias = patch.alias.trim()
      if (Array.isArray(patch.models)) {
        next.models = [...new Set(patch.models.filter((key) => typeof key === 'string' && key))]
      }
      state.router = next
      save()
      return state.router
    },
    rateModel(key, stars) {
      if (typeof key !== 'string' || !key) return state.router
      const ratings = { ...state.router.ratings }
      const value = Number(stars)
      if (Number.isFinite(value) && value >= 1 && value <= 5) ratings[key] = Math.round(value)
      else delete ratings[key]
      state.router = { ...state.router, ratings }
      save()
      return state.router
    },
    contractMeta() {
      return state.contract
    },
    markContract(meta) {
      state.contract = { ...state.contract, ...meta }
      save()
    },
    sessionSeed() {
      return state.sessionSeed
    },
  }
}

module.exports = { createSettings }
