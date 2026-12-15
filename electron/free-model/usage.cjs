'use strict'

/**
 * 用量账本。
 *
 * 记账口径：
 * - 上游给了 usage 就用上游的；
 * - 只给一部分（有的免费池只回总量）就补零，不反推；
 * - 完全没给就按字符估算，并在记录里标 `estimated: true`，页面显示为「估」。
 */

const fs = require('node:fs')
const path = require('node:path')

const FILE = 'free-usage.json'
const RECENT_LIMIT = 60
const DAY_LIMIT = 21

const blankBucket = () => ({ input: 0, output: 0, cached: 0, requests: 0, failed: 0, estimated: 0 })

function dayKey(at = Date.now()) {
  const d = new Date(at)
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

/** 粗估：中日韩字符约 1 字 1 token，西文约 4 字符 1 token。 */
function estimateTokens(text) {
  const value = typeof text === 'string' ? text : ''
  if (!value) return 0
  let wide = 0
  for (const ch of value) {
    if (ch.codePointAt(0) > 0x2e80) wide += 1
  }
  const narrow = value.length - wide
  return Math.max(1, Math.round(wide + narrow / 4))
}

function readJson(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function createUsageLedger(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true })
  const file = path.join(dataDir, FILE)
  const saved = readJson(file)
  const state = {
    version: 1,
    totals: blankBucket(),
    byChannel: saved?.byChannel ?? {},
    byKey: saved?.byKey ?? {},
    byDay: saved?.byDay ?? {},
    byDayChannel: saved?.byDayChannel ?? {},
    byDayModel: saved?.byDayModel ?? {},
    recent: Array.isArray(saved?.recent) ? saved.recent.slice(0, RECENT_LIMIT) : [],
  }
  if (saved?.totals) state.totals = { ...blankBucket(), ...saved.totals }

  let timer = null
  function flush() {
    timer = null
    try {
      const temp = `${file}.tmp`
      fs.writeFileSync(temp, JSON.stringify(state, null, 2), { mode: 0o600 })
      fs.renameSync(temp, file)
    } catch {
      /* 记账失败不该影响对话本身 */
    }
  }
  function schedule() {
    if (timer) return
    timer = setTimeout(flush, 400)
    timer.unref?.()
  }

  function bump(bucket, entry) {
    bucket.input += entry.input
    bucket.output += entry.output
    bucket.cached += entry.cached
    bucket.requests += 1
    if (entry.ok === false) bucket.failed += 1
    if (entry.estimated) bucket.estimated += 1
  }

  return {
    record(entry) {
      const at = entry.at ?? Date.now()
      const row = {
        at,
        channel: entry.channel,
        model: entry.model,
        input: Math.max(0, Math.round(entry.input ?? 0)),
        output: Math.max(0, Math.round(entry.output ?? 0)),
        cached: Math.max(0, Math.round(entry.cached ?? 0)),
        latencyMs: Math.max(0, Math.round(entry.latencyMs ?? 0)),
        estimated: Boolean(entry.estimated),
        ok: entry.ok !== false,
        source: entry.source ?? 'app',
        keyId: entry.keyId ?? '',
        keyLabel: entry.keyLabel ?? '',
        error: entry.error ? String(entry.error).slice(0, 240) : '',
      }
      bump(state.totals, row)
      const channel = (state.byChannel[row.channel] ??= blankBucket())
      bump(channel, row)
      if (row.keyId) {
        const keyBucket = (state.byKey[row.keyId] ??= { ...blankBucket(), label: row.keyLabel })
        keyBucket.label = row.keyLabel || keyBucket.label
        bump(keyBucket, row)
      }
      const currentDay = dayKey(at)
      const day = (state.byDay[currentDay] ??= blankBucket())
      bump(day, row)
      const dayChannels = (state.byDayChannel[currentDay] ??= {})
      const dayChannel = (dayChannels[row.channel] ??= blankBucket())
      bump(dayChannel, row)
      const dayModels = (state.byDayModel[currentDay] ??= {})
      const modelKey = `${row.channel}/${row.model}`
      const dayModel = (dayModels[modelKey] ??= blankBucket())
      bump(dayModel, row)
      const days = Object.keys(state.byDay).sort()
      for (const old of days.slice(0, Math.max(0, days.length - DAY_LIMIT))) {
        delete state.byDay[old]
        delete state.byDayChannel[old]
        delete state.byDayModel[old]
      }
      state.recent = [row, ...state.recent].slice(0, RECENT_LIMIT)
      schedule()
      return row
    },
    /**
     * 当前自然小时/自然日的请求数。
     * 小时窗口从 recent 计算，因为 byDay 只有天级；recent 保留 60 条，
     * 高频渠道的小时计数可能不完整，返回 truncated 让界面如实标注。
     */
    windowStats(now = Date.now()) {
      const hourStart = new Date(now)
      hourStart.setMinutes(0, 0, 0)
      const hourAt = hourStart.getTime()
      const currentDay = dayKey(now)
      const today = state.byDay[currentDay] ?? blankBucket()
      const hour = blankBucket()
      let truncated = false
      for (const row of state.recent) {
        if (row.at >= hourAt) {
          bump(hour, row)
          if (state.recent.length >= RECENT_LIMIT && row === state.recent[state.recent.length - 1] && row.at >= hourAt) {
            truncated = true
          }
        }
      }
      const byChannel = {}
      for (const [id, bucket] of Object.entries(state.byChannel)) {
        byChannel[id] = { todayRequests: 0, todayTokens: 0 }
      }
      for (const row of state.recent) {
        if (row.at >= hourAt) {
          const target = (byChannel[row.channel] ??= { todayRequests: 0, todayTokens: 0, hourRequests: 0, hourTokens: 0 })
          target.hourRequests = (target.hourRequests ?? 0) + 1
          target.hourTokens = (target.hourTokens ?? 0) + row.input + row.output
        }
      }
      for (const [id, bucket] of Object.entries(state.byChannel)) {
        byChannel[id] = {
          ...byChannel[id],
          todayRequests: byChannel[id]?.todayRequests ?? 0,
          todayTokens: byChannel[id]?.todayTokens ?? 0,
          allTimeRequests: bucket.requests,
          allTimeTokens: bucket.input + bucket.output,
        }
      }
      // 天级总量按渠道/模型从 recent 无法完整还原，因此另存按天聚合。
      for (const [id, bucket] of Object.entries(state.byDayChannel?.[currentDay] ?? {})) {
        byChannel[id] = { ...(byChannel[id] ?? {}), todayRequests: bucket.requests, todayTokens: bucket.input + bucket.output }
      }
      const byModel = {}
      for (const [key, bucket] of Object.entries(state.byDayModel?.[currentDay] ?? {})) {
        byModel[key] = {
          todayRequests: bucket.requests,
          todayFailed: bucket.failed,
          todayInput: bucket.input,
          todayOutput: bucket.output,
          todayTokens: bucket.input + bucket.output,
        }
      }
      return {
        hour: { ...hour, truncated },
        today: { ...today },
        byChannel,
        byModel,
      }
    },
    summary() {
      const days = Object.keys(state.byDay).sort().slice(-14)
      return {
        totals: { ...state.totals },
        today: { ...(state.byDay[dayKey()] ?? blankBucket()) },
        byChannel: Object.fromEntries(Object.entries(state.byChannel).map(([k, v]) => [k, { ...v }])),
        byKey: Object.fromEntries(Object.entries(state.byKey).map(([k, v]) => [k, { ...v }])),
        series: days.map((day) => ({ day, ...state.byDay[day] })),
        recent: state.recent.slice(0, 30),
      }
    },
    reset() {
      state.totals = blankBucket()
      state.byChannel = {}
      state.byKey = {}
      state.byDay = {}
      state.byDayChannel = {}
      state.byDayModel = {}
      state.recent = []
      flush()
    },
    flush,
  }
}

module.exports = { createUsageLedger, estimateTokens, dayKey }
