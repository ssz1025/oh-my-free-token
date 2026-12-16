'use strict'

/**
 * 模型质量与额度口径。
 *
 * 这里的质量分只根据模型卡上的公开信息（模型族、参数规模、描述、上下文）
 * 做可解释的启发式排序，不是第三方 benchmark，也不代表实测回答质量。
 * 额度同样如此：只有上游响应头明确给出的 remaining 才叫“剩余”，
 * 官方限流表只用于估算当前窗口还能发多少次请求；上下文长度绝不是余额。
 */

const CHANNEL_QUOTAS = {
  kilo: {
    mode: 'requests',
    hourLimit: 200,
    requestScope: '所有免费模型共享 · 按出口 IP · 每小时',
    fixedTokenTotal: null,
    source: 'https://kilo.ai/docs/gateway/usage-and-billing',
    note: '官方只公布每 IP 每小时 200 次免费请求，没有公布固定 token 总量；每次请求的实际上限还受模型输出上限约束。',
  },
  openrouter: {
    mode: 'requests',
    minuteLimit: 20,
    dayLimitFree: 50,
    dayLimitCredited: 1000,
    fixedTokenTotal: null,
    source: 'https://openrouter.ai/docs/api-reference/limits',
    note: '未累计购买满 10 美元额度时，:free 模型每日 50 次；购买过至少 10 美元后每日 1000 次。同一把 Key 下所有 :free 模型共享，不是每个模型各有一份。',
  },
  groq: {
    mode: 'tokens',
    fixedTokenTotal: null,
    source: 'https://console.groq.com/docs/rate-limits',
    note: '免费档按组织限制 RPM、RPD、TPM、TPD；具体数值随模型变化。响应头会给出当日剩余请求和当前分钟剩余 token，以本机最近一次真实响应为准。',
  },
  google: {
    mode: 'requests',
    fixedTokenTotal: null,
    source: 'https://ai.google.dev/gemini-api/docs/rate-limits',
    note: '免费档按 Google 项目计 RPM / RPD / TPM，具体数值随模型和地区变化；本应用不把网上的旧额度表当成账号实时余额。',
  },
  opencode: {
    mode: 'requests',
    fixedTokenTotal: null,
    note: '匿名客户端额度按出口 IP 动态限流，上游未公开稳定的 token 或请求总量；429 的 Retry-After 是最可靠的恢复时间。',
  },
  ollama: {
    mode: 'local',
    fixedTokenTotal: null,
    note: '本机推理不消耗上游免费额度，也没有 token 总量上限；限制来自显存、内存、磁盘和并发。',
  },
  custom: {
    mode: 'unknown',
    fixedTokenTotal: null,
    note: '自定义端点的额度由该服务商决定；只有响应头明确返回时才显示剩余值。',
  },
}

function numberHeader(headers, name) {
  const raw = headers?.get?.(name)
  if (raw === null || raw === undefined || raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) ? value : undefined
}

function parseRateLimits(headers, at = Date.now()) {
  if (!headers?.get) return null
  const observed = {
    observedAt: at,
    limitRequests: numberHeader(headers, 'x-ratelimit-limit-requests'),
    remainingRequests: numberHeader(headers, 'x-ratelimit-remaining-requests'),
    limitTokens: numberHeader(headers, 'x-ratelimit-limit-tokens'),
    remainingTokens: numberHeader(headers, 'x-ratelimit-remaining-tokens'),
    resetRequests: headers.get('x-ratelimit-reset-requests') || '',
    resetTokens: headers.get('x-ratelimit-reset-tokens') || '',
    retryAfterMs: numberHeader(headers, 'retry-after') !== undefined
      ? numberHeader(headers, 'retry-after') * 1000
      : undefined,
  }
  const meaningful = ['limitRequests', 'remainingRequests', 'limitTokens', 'remainingTokens', 'retryAfterMs']
    .some((key) => observed[key] !== undefined)
  return meaningful ? observed : null
}

function includesParameter(row, name) {
  return Array.isArray(row?.supported_parameters) && row.supported_parameters.includes(name)
}

/** 兼容 OpenAI 风格、Kilo 扩展字段与 OpenCode 的 limit/capabilities 结构。 */
function normalizeModelMeta(row = {}) {
  const inputModalities = row?.architecture?.input_modalities
    ?? row?.modalities?.input
    ?? []
  const context = Number(
    row.context_length
    ?? row.context_window
    ?? row.limits?.context
    ?? row.limit?.context
    ?? row.top_provider?.context_length
    ?? 0,
  ) || null
  const maxOutput = Number(
    row.top_provider?.max_completion_tokens
    ?? row.limit?.output
    ?? row.max_output_tokens
    ?? 0,
  ) || null
  const tools = row.capabilities?.tools?.supported === true || includesParameter(row, 'tools')
  const reasoning = row.capabilities?.reasoning?.supported === true
    || row.reasoning?.supported === true
    || includesParameter(row, 'reasoning')
    || includesParameter(row, 'include_reasoning')
  return {
    context,
    maxOutput,
    tools,
    reasoning,
    vision: Array.isArray(inputModalities) && inputModalities.some((item) => String(item).includes('image')),
    description: typeof row.description === 'string' ? row.description.slice(0, 800) : '',
    releaseDate: row.release_date || '',
    knowledge: row.knowledge || '',
  }
}

function paramsFromText(text) {
  let totalB = null
  let activeB = null
  const moe = /(\d+(?:\.\d+)?)\s*b\s+active\s+parameters?\s+out\s+of\s+(\d+(?:\.\d+)?)\s*b/i.exec(text)
    || /(\d+(?:\.\d+)?)b\s*-\s*a(\d+(?:\.\d+)?)b/i.exec(text)
    || /a(\d+(?:\.\d+)?)b[^0-9]{0,20}(\d+(?:\.\d+)?)b/i.exec(text)
  if (moe) {
    if (/active/.test(moe[0])) {
      activeB = Number(moe[1])
      totalB = Number(moe[2])
    } else if (moe[0].toLowerCase().includes('a')) {
      totalB = Number(moe[1])
      activeB = Number(moe[2])
    }
  }
  if (totalB === null) {
    const total = /(\d+(?:\.\d+)?)\s*b\s+(?:total\s+)?parameters?/i.exec(text)
    if (total) totalB = Number(total[1])
  }
  if (totalB === null) {
    const idSize = /(?:^|[^0-9])(\d{2,3}(?:\.\d+)?)b(?:[^a-z0-9]|$)/i.exec(text)
    if (idSize) totalB = Number(idSize[1])
  }
  return { totalB, activeB }
}

/** 1–5 档，只用于同屏排序；分数与原因一起返回，便于用户判断。 */
function assessQuality(model = {}) {
  const id = String(model.id ?? model.key ?? '').toLowerCase()
  const description = String(model.description ?? '')
  const text = `${id} ${description}`
  const reasons = []
  let score = 8

  const params = paramsFromText(text)
  if (params.totalB !== null) {
    if (params.totalB >= 200) score += 7
    else if (params.totalB >= 80) score += 5
    else if (params.totalB >= 30) score += 3
    else if (params.totalB >= 12) score += 1
    else score -= 3
    reasons.push(`总参数约 ${params.totalB}B${params.activeB !== null ? ` / 激活 ${params.activeB}B` : ''}`)
  } else if (/(ultra|frontier|large|flagship)/i.test(text)) {
    score += 4
    reasons.push('模型卡标注为大型/旗舰定位')
  }

  if (/(frontier|flagship)/i.test(text) || /(ultra|large)/i.test(id)) {
    score += 2
    reasons.push('旗舰/高端定位')
  }
  if (/(reasoning|reasoner|thinking|deliberate|r1|qwq)/i.test(text)) {
    score += 4
    reasons.push('推理模型')
  }
  if (/(agent|coding|code|software engineering|tool use|tool calling)/i.test(text)) {
    score += 2
    reasons.push('偏向编程/智能体')
  }
  if (/(mini|nano|tiny|small|lite|flash|efficient|lightweight)/i.test(id)) {
    score -= 2
    reasons.push('轻量/低延迟定位')
  }
  if (/(guard|moderation|embedding|rerank|whisper|tts|image generator|diffusion)/i.test(text)) {
    score -= 8
    reasons.push('不是通用对话模型')
  }

  const context = Number(model.context) || 0
  if (context >= 1_000_000) {
    score += 3
    reasons.push('上下文 ≥1M')
  } else if (context >= 200_000) {
    score += 2
    reasons.push('上下文 ≥200K')
  } else if (context >= 32_000) {
    score += 1
    reasons.push('上下文 ≥32K')
  }

  if (model.tools === true) reasons.push('支持工具调用')
  if (model.reasoning === true && !reasons.includes('推理模型')) {
    score += 2
    reasons.push('支持推理')
  }
  if (model.vision === true) reasons.push('可接收图片')

  const specialized = /(only responds with a tool choice|constrained decoding|requires a non-empty 'tools' array|never generates text|only returns the tool)/i.test(text)
    || /scaledown\/toolcall/i.test(id)
  if (specialized) {
    score -= 6
    reasons.push('只能输出工具选择，不适合普通聊天')
  }
  if (/auto|router|random/i.test(id)) {
    reasons.push('路由模型：实际后端可能变化')
  }

  score = Math.max(1, Math.min(30, Math.round(score)))
  const tier = score >= 22 ? 'S' : score >= 17 ? 'A' : score >= 12 ? 'B' : 'C'
  const label = { S: '旗舰/复杂任务', A: '高质量通用', B: '轻量/日常', C: '专用或弱模型' }[tier]
  return { score, tier, label, specialized, paramsTotalB: params.totalB, paramsActiveB: params.activeB, reasons }
}

/** Groq 免费档已知的每日 token 上限（组织/模型共享，官方限流表，2026-12 核对）。 */
const GROQ_DAILY_TOKENS = {
  'openai/gpt-oss-120b': 200000,
  'openai/gpt-oss-20b': 200000,
  'qwen/qwen3.8-27b': 200000,
  'meta-llama/llama-prompt-guard-2-22m': 500000,
  'meta-llama/llama-prompt-guard-2-86m': 500000,
  'openai/gpt-oss-safeguard-20b': 200000,
}

function modelQuota(channel, model, stats = {}) {
  const todayTokens = Number(stats.todayTokens) || 0
  if (channel === 'groq') {
    const dailyLimit = GROQ_DAILY_TOKENS[model] ?? null
    return {
      dailyTokenLimit: dailyLimit,
      todayTokens,
      estimatedRemaining: dailyLimit === null ? null : Math.max(0, dailyLimit - todayTokens),
      basis: dailyLimit === null ? 'unknown' : 'official-table-local-usage',
      label: dailyLimit === null
        ? '该模型日 token 上限以 Groq 控制台为准'
        : `今日约剩 ${Math.max(0, dailyLimit - todayTokens).toLocaleString()} / ${dailyLimit.toLocaleString()} tokens（本机用量估算）`,
    }
  }
  if (channel === 'ollama') {
    return { dailyTokenLimit: null, todayTokens, estimatedRemaining: null, basis: 'local', label: '本机推理，无上游余额' }
  }
  return {
    dailyTokenLimit: null,
    todayTokens,
    estimatedRemaining: null,
    basis: channel === 'kilo' || channel === 'openrouter' ? 'requests-only' : 'unknown',
    label: channel === 'kilo'
      ? `共享每小时 200 次请求；本模型今日 ${stats.todayRequests || 0} 次`
      : channel === 'openrouter'
        ? '共享每日 50/1000 次请求，不是每模型独立 token 池'
        : `今日本机已用 ${todayTokens.toLocaleString()} tokens；上游总额度未知`,
  }
}

function quotaForChannel(id, stats = {}) {
  const base = CHANNEL_QUOTAS[id] ?? CHANNEL_QUOTAS.custom
  const observed = stats.observed ?? null
  const hourLimit = base.hourLimit ?? null
  const hourUsed = Number(stats.hourUsed) || 0
  const todayUsed = Number(stats.todayUsed) || 0
  const hourRemaining = hourLimit !== null ? Math.max(0, hourLimit - hourUsed) : null
  const remainingTokens = observed?.remainingTokens ?? null
  const limitTokens = observed?.limitTokens ?? null
  const remainingRequests = observed?.remainingRequests ?? null
  const limitRequests = observed?.limitRequests ?? null
  let headline = '未公布固定总量'
  if (id === 'kilo') headline = `本小时约剩 ${hourRemaining}/${hourLimit} 次请求（本机口径）`
  else if (id === 'openrouter') headline = '每日 50 次（累计充值不足 $10）或 1000 次（已购满 $10）'
  else if (remainingTokens !== null) headline = `当前分钟剩余 ${Math.round(remainingTokens).toLocaleString()} tokens`
  else if (id === 'groq') headline = '等待一次真实请求以读取剩余 token'
  else if (id === 'ollama') headline = '本机运行，无上游 token 配额'
  return {
    ...base,
    id,
    hourLimit,
    hourUsed,
    hourRemaining,
    todayUsed,
    minuteLimit: base.minuteLimit ?? null,
    dayLimitFree: base.dayLimitFree ?? null,
    dayLimitCredited: base.dayLimitCredited ?? null,
    remainingTokens,
    limitTokens,
    tokenWindow: remainingTokens !== null ? 'minute' : null,
    remainingRequests,
    limitRequests,
    requestWindow: remainingRequests !== null ? 'day' : null,
    observedAt: observed?.observedAt ?? 0,
    resetRequests: observed?.resetRequests ?? '',
    resetTokens: observed?.resetTokens ?? '',
    retryAfterMs: observed?.retryAfterMs ?? null,
    headline,
  }
}

/** 不同窗口、不同单位的额度不能相加，因此跨渠道总量只给“可核实的规则数”。 */
function summarizeFreeTokens(quotas = []) {
  const requestBasedChannels = quotas.filter((q) => q.mode === 'requests').length
  const observed = quotas.filter((q) => Number.isFinite(q.remainingTokens))
  const fixed = quotas.filter((q) => Number.isFinite(q.fixedTokenTotal))
  return {
    fixedTokenTotal: fixed.length === quotas.length && quotas.length > 0
      ? fixed.reduce((sum, q) => sum + q.fixedTokenTotal, 0)
      : null,
    remainingTokens: observed.length > 0 && observed.length === quotas.filter((q) => q.mode === 'tokens').length
      && quotas.every((q) => q.mode === 'tokens')
      ? observed.reduce((sum, q) => sum + q.remainingTokens, 0)
      : null,
    observedTokenChannels: observed.length,
    requestBasedChannels,
    unlimitedLocal: quotas.some((q) => q.mode === 'local'),
    note: '免费额度主要按请求数、IP、账号和时间窗口限流，没有可跨渠道相加的固定 token 总量；上下文窗口也不是余额。',
  }
}

/** 估算用口径：请求数换算成 token 时的平均单次消耗（输入 + 输出），以及每月按 30 天计。 */
const DEFAULT_TOKENS_PER_REQUEST = 2000
const DAYS_PER_MONTH = 30

/** 按请求数限流的渠道：折算 token 前先把“每天可用请求数”写清楚。 */
const REQUEST_DAILY_ESTIMATES = {
  kilo: {
    dailyRequests: 200 * 24,
    label: '官方每 IP 200 次/小时 × 24 小时',
    basis: 'official',
  },
  openrouter: {
    dailyRequests: 50,
    creditedDailyRequests: 1000,
    label: '免费档 50 次/天（累计充值满 $10 后 1000 次/天）',
    basis: 'official',
  },
  google: {
    dailyRequests: 250,
    label: '免费档单模型约 250 次/天（随模型和地区变化）',
    basis: 'approx',
  },
}

/** Groq 对话模型的官方每日 token 上限之和（不含 prompt-guard 分类模型）。 */
function groqDailyTokenEstimate() {
  return Object.entries(GROQ_DAILY_TOKENS)
    .filter(([id]) => !/prompt-guard/i.test(id))
    .reduce((sum, [, limit]) => sum + limit, 0)
}

/**
 * 把所有免费渠道的额度折算成 token 估算。
 *
 * - 请求数限流的渠道：每天可用请求数 × 平均单次 tokens（默认 2000）折算；
 * - token 限流的渠道：直接使用官方每日 token 上限；
 * - 本机模型不设上游配额，OpenCode / 自定义端点未公开固定额度：列为“未计入”，
 *   不硬编一个数字进合计。
 */
function estimateFreeTokens({ enabledIds = null, tokensPerRequest = DEFAULT_TOKENS_PER_REQUEST } = {}) {
  const perRequest = Number.isFinite(tokensPerRequest) && tokensPerRequest > 0
    ? Math.round(tokensPerRequest)
    : DEFAULT_TOKENS_PER_REQUEST
  const enabled = enabledIds instanceof Set ? enabledIds : null

  const rows = Object.keys(CHANNEL_QUOTAS).map((id) => {
    const isEnabled = enabled ? enabled.has(id) : true
    if (id === 'groq') {
      const dailyTokens = groqDailyTokenEstimate()
      return {
        id,
        enabled: isEnabled,
        mode: 'tokens',
        included: true,
        dailyRequests: null,
        dailyTokens,
        monthlyTokens: dailyTokens * DAYS_PER_MONTH,
        creditedDailyTokens: null,
        basis: 'official',
        assumption: `官方限流表各对话模型 TPD 之和（约 ${dailyTokens.toLocaleString()} tokens/天）`,
      }
    }
    if (id === 'ollama') {
      return {
        id,
        enabled: isEnabled,
        mode: 'local',
        included: false,
        dailyRequests: null,
        dailyTokens: null,
        monthlyTokens: null,
        creditedDailyTokens: null,
        basis: 'local',
        assumption: '本机推理，无上游 token 配额，不计入合计',
      }
    }
    const rule = REQUEST_DAILY_ESTIMATES[id]
    if (rule) {
      const dailyTokens = rule.dailyRequests * perRequest
      const credited = rule.creditedDailyRequests ? rule.creditedDailyRequests * perRequest : null
      return {
        id,
        enabled: isEnabled,
        mode: 'requests',
        included: true,
        dailyRequests: rule.dailyRequests,
        monthlyRequests: rule.dailyRequests * DAYS_PER_MONTH,
        dailyTokens,
        monthlyTokens: dailyTokens * DAYS_PER_MONTH,
        creditedDailyTokens: credited,
        creditedMonthlyTokens: credited === null ? null : credited * DAYS_PER_MONTH,
        basis: rule.basis,
        assumption: `${rule.label} × ${perRequest.toLocaleString()} tokens/次`,
      }
    }
    return {
      id,
      enabled: isEnabled,
      mode: 'unknown',
      included: false,
      dailyRequests: null,
      dailyTokens: null,
      monthlyTokens: null,
      creditedDailyTokens: null,
      basis: 'unknown',
      assumption: `${CHANNEL_QUOTAS[id]?.note ?? '上游未公开固定额度'}，不计入合计`,
    }
  })

  const sumDaily = (list) => list.reduce((sum, row) => sum + (row.dailyTokens ?? 0), 0)
  const includedRows = rows.filter((row) => row.included)
  const enabledRows = includedRows.filter((row) => row.enabled)
  const dailyTokens = sumDaily(enabledRows)
  const allDailyTokens = sumDaily(includedRows)
  const creditedDaily = enabledRows.reduce((sum, row) => sum + (row.creditedDailyTokens ?? row.dailyTokens ?? 0), 0)

  return {
    tokensPerRequest: perRequest,
    daysPerMonth: DAYS_PER_MONTH,
    dailyTokens,
    monthlyTokens: dailyTokens * DAYS_PER_MONTH,
    creditedDailyTokens: creditedDaily,
    creditedMonthlyTokens: creditedDaily * DAYS_PER_MONTH,
    allDailyTokens,
    allMonthlyTokens: allDailyTokens * DAYS_PER_MONTH,
    includedChannels: includedRows.length,
    enabledIncludedChannels: enabledRows.length,
    excludedChannels: rows.length - includedRows.length,
    rows,
    note: `估算口径：按请求数限流的渠道按每次请求约 ${perRequest.toLocaleString()} tokens（输入+输出）折算，token 限流渠道取官方每日上限，每月按 ${DAYS_PER_MONTH} 天计；本机模型与未公开额度的渠道不计入合计。实际可用量受单次上下文长度、输出上限、限流窗口与上游策略影响，不是余额。`,
  }
}

module.exports = { CHANNEL_QUOTAS, GROQ_DAILY_TOKENS, parseRateLimits, normalizeModelMeta, paramsFromText, assessQuality, modelQuota, quotaForChannel, summarizeFreeTokens, estimateFreeTokens }
