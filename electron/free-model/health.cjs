'use strict'

/**
 * 模型健康账本。
 *
 * 与 usage.cjs 分开：usage 记录 token 和费用，health 只回答“最近几次能不能用”。
 * 每个模型保留最近 8 次探测/真实调用；失败也保留上游原话，但不保存 prompt 或回答。
 */

const fs = require('node:fs')
const path = require('node:path')

const FILE = 'free-health.json'
const HISTORY_LIMIT = 60
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

function readJson(file) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function failureState(error = {}) {
  const message = String(error.message ?? '')
  if (error.status === 429 || error.code === 'quota') return 'quota'
  if (/non-empty ['"]?tools|only (?:respond|returns?) (?:with )?(?:a )?tool|tool choice|constrained decoding/i.test(message)) return 'tool-only'
  return {
    quota: 'quota',
    auth: 'auth',
    model: 'model',
    timeout: 'timeout',
    aborted: 'aborted',
    network: 'network',
  }[error.code] ?? 'error'
}

function createHealthLedger(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true })
  const file = path.join(dataDir, FILE)
  const saved = readJson(file)
  const state = {
    version: 1,
    models: saved?.models && typeof saved.models === 'object' ? saved.models : {},
    quotas: saved?.quotas && typeof saved.quotas === 'object' ? saved.quotas : {},
    pings: saved?.pings && typeof saved.pings === 'object' ? saved.pings : {},
  }
  let timer = null

  function flush() {
    timer = null
    try {
      const temp = `${file}.tmp`
      fs.writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600 })
      fs.renameSync(temp, file)
    } catch {
      /* 健康记录失败不影响对话 */
    }
  }

  function schedule() {
    if (timer) return
    timer = setTimeout(flush, 300)
    timer.unref?.()
  }

  function model(key) {
    const row = state.models[key]
    if (!row) return null
    const recent = Array.isArray(row.recent) ? row.recent : []
    const successes = recent.filter((item) => item.state === 'ok').length
    const weekStart = Date.now() - WEEK_MS
    const weekEvents = recent.filter((item) => Number(item.at) >= weekStart)
    const weekSuccess = weekEvents.filter((item) => item.state === 'ok').length
    const okLatencies = recent.filter((item) => item.state === 'ok' && item.latencyMs > 0)
    const avgLatencyMs = okLatencies.length
      ? Math.round(okLatencies.reduce((sum, item) => sum + item.latencyMs, 0) / okLatencies.length)
      : 0
    let consecutiveFailures = 0
    for (const item of recent) {
      if (item.state === 'ok' || item.state === 'empty') break
      consecutiveFailures += 1
    }
    return {
      ...row,
      recent,
      recentSuccess: successes,
      recentCount: recent.length,
      availability: recent.length ? successes / recent.length : null,
      availability7d: weekEvents.length ? weekSuccess / weekEvents.length : null,
      weekCount: weekEvents.length,
      avgLatencyMs,
      consecutiveFailures,
    }
  }

  return {
    file,
    model,
    record(entry) {
      const key = `${entry.channel}/${entry.model}`
      const previous = state.models[key] ?? {
        key,
        channel: entry.channel,
        model: entry.model,
        recent: [],
        lastState: 'unknown',
        lastOk: null,
        lastError: '',
        lastLatencyMs: 0,
        lastCheckedAt: 0,
      }
      const item = {
        at: entry.at ?? Date.now(),
        state: entry.state ?? (entry.ok === false ? 'error' : 'ok'),
        ok: entry.ok !== false,
        latencyMs: Math.max(0, Math.round(entry.latencyMs ?? 0)),
        source: entry.source ?? 'app',
        status: entry.status ?? null,
        error: entry.error ? String(entry.error).slice(0, 300) : '',
      }
      const recent = [item, ...(Array.isArray(previous.recent) ? previous.recent : [])].slice(0, HISTORY_LIMIT)
      state.models[key] = {
        ...previous,
        channel: entry.channel,
        model: entry.model,
        recent,
        lastState: item.state,
        lastOk: item.ok,
        lastError: item.error,
        lastLatencyMs: item.latencyMs,
        lastCheckedAt: item.at,
        lastStatus: item.status,
      }
      schedule()
      return model(key)
    },
    recordQuota(channel, observed) {
      if (!observed) return
      state.quotas[channel] = { ...observed, channel }
      schedule()
    },
    quota(channel) {
      return state.quotas[channel] ?? null
    },
    recordPing(channel, latencyMs, at = Date.now()) {
      if (!channel || !Number.isFinite(latencyMs)) return
      state.pings[channel] = { channel, latencyMs: Math.max(0, Math.round(latencyMs)), at }
      schedule()
    },
    ping(channel) {
      return state.pings[channel] ?? null
    },
    snapshot() {
      return {
        models: Object.fromEntries(Object.keys(state.models).map((key) => [key, model(key)])),
        quotas: { ...state.quotas },
        pings: { ...state.pings },
        file,
      }
    },
    flush,
  }
}

module.exports = { createHealthLedger, failureState, HISTORY_LIMIT }
