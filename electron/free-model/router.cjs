'use strict'

/**
 * 通用模型名（自动切换路由）。
 *
 * 调用方把 model 写成通用模型名（默认 my-free-model）时，服务端在候选免费模型里
 * 按「用户好评 > 能力预设 > 上下文长度」排序，依次尝试；某个模型返回 429/额度用光
 * 或其它上游错误时把它放进冷却期，自动切到下一个，后续请求也会先跳过冷却中的模型。
 *
 * 这里只做纯计算：打分、排序、冷却计时，不碰网络也不读写配置。
 */

const DEFAULT_ALIAS = 'my-free-model'
const ALIAS_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/

/** 能力预设：没有用户评价时，按常见模型族与参数规模给出一个粗排序。 */
const QUALITY_FAMILIES = [
  {
    re: /(claude|gpt[-_ ]?5|gpt[-_ ]?4\.1|gpt[-_ ]?4o|(^|[^a-z0-9])o[34]([^a-z0-9]|$)|gemini[-_ ]?2\.5|gemini[-_ ]?3|deepseek[-_ ]?(r1|v3|v4|chat|reasoner)|qwen3|qwq|llama[-_ ]?4|grok|kimi|glm[-_ ]?[45]|mistral[-_ ]?large|command[-_ ]?a|minimax|nemotron[-_ ]?(ultra|super))/i,
    bonus: 18,
  },
  {
    re: /(llama[-_ ]?3\.[13]|qwen2?\.5|gemini[-_ ]?2\.0|deepseek[-_ ]?v2|mistral[-_ ]?medium|mixtral|glm[-_ ]?4|yi[-_ ]?large|phi[-_ ]?4)/i,
    bonus: 9,
  },
]

const WEAK_PATTERNS = [
  { re: /(^|[\/:_-])(mini|nano|tiny|small|lite|1b|2b|3b|4b)([^a-z0-9]|$)/i, bonus: -8 },
  { re: /(guard|moderation|embed|embedding|rerank|whisper|tts|speech|audio|image|diffusion|ocr)/i, bonus: -30 },
]

function isValidAlias(value) {
  return typeof value === 'string' && ALIAS_RE.test(value)
}

function scoreModel(row, ratings = {}) {
  const key = String(row?.key ?? '').toLowerCase()
  const model = String(row?.model ?? row?.key ?? '').toLowerCase()
  const text = `${key} ${model}`

  let score = 0
  // 星级评价直接压过能力预设：五星 +40、四星 +20、三星 0、二星 -20、一星 -60
  const stars = Number(ratings[row?.key]) || 0
  if (stars > 0) score += stars === 1 ? -60 : (stars - 3) * 20

  for (const family of QUALITY_FAMILIES) {
    if (family.re.test(text)) score += family.bonus
  }
  for (const weak of WEAK_PATTERNS) {
    if (weak.re.test(text)) score += weak.bonus
  }

  const size = /(?:^|[^0-9])(\d+(?:\.\d+)?)\s*b\b/i.exec(text)
  if (size) {
    const params = Number(size[1])
    if (params >= 100) score += 10
    else if (params >= 30) score += 6
    else if (params >= 12) score += 3
    else if (params >= 7) score += 1
    else score -= 5
  }

  const context = Number(row?.context) || 0
  if (context >= 100000) score += 2
  else if (context >= 32000) score += 1
  return score
}

function createCooldown() {
  const until = new Map()

  function prune(now) {
    for (const [key, at] of until) {
      if (at <= now) until.delete(key)
    }
  }

  return {
    remaining(key, now = Date.now()) {
      const at = until.get(key)
      return at && at > now ? at - now : 0
    },
    set(key, ms, now = Date.now()) {
      until.set(key, now + Math.max(1000, Math.round(ms)))
    },
    clear(key) {
      until.delete(key)
    },
    snapshot(now = Date.now()) {
      prune(now)
      return Object.fromEntries(until)
    },
  }
}

/** 额度用光（429）按上游给的 Retry-After 冷却；其它错误给一个短冷却。 */
function cooldownFor(error) {
  if (error?.code === 'QUOTA') {
    const hinted = Number(error?.retryAfterMs)
    const ms = Number.isFinite(hinted) && hinted > 0 ? hinted : 5 * 60 * 1000
    return Math.min(Math.max(ms, 30 * 1000), 12 * 60 * 60 * 1000)
  }
  if (error?.code === 'AUTH' || error?.code === 'MODEL') return 5 * 60 * 1000
  return 30 * 1000
}

/**
 * 排序规则：
 * - 未在冷却的模型排前面，冷却中的按剩余时间排在后面（全部冷却时仍会从最快解冻的开始试）；
 * - 同组内按 好评/能力得分 降序，其次上下文长度降序，最后按 key 字典序保证结果稳定。
 */
function rankModels(rows, { ratings = {}, cooldown, now = Date.now() } = {}) {
  const ready = []
  const cooling = []
  for (const row of rows) {
    const item = {
      ...row,
      score: scoreModel(row, ratings),
      coolingMs: cooldown ? cooldown.remaining(row.key, now) : 0,
    }
    if (item.coolingMs > 0) cooling.push(item)
    else ready.push(item)
  }
  const compare = (a, b) =>
    b.score - a.score
    || (Number(b.context) || 0) - (Number(a.context) || 0)
    || String(a.key).localeCompare(String(b.key))
  ready.sort(compare)
  cooling.sort((a, b) => a.coolingMs - b.coolingMs || compare(a, b))
  return [...ready, ...cooling]
}

module.exports = {
  DEFAULT_ALIAS,
  isValidAlias,
  scoreModel,
  rankModels,
  createCooldown,
  cooldownFor,
}
