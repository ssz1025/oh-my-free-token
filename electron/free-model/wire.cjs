'use strict'

/**
 * 匿名车道的请求形状。
 *
 * 上游把匿名额度绑定在"官方客户端指纹"上，因此这一层要复刻三件事：
 *   1. 头集：Bearer public + 四个同值的会话头 + 40 位十六进制项目号；
 *   2. 会话号：`ses_` + 12 位十六进制（低 12 位落在 0xfc0..0xfff 的补码编码）
 *      + 14 位 base62 载荷，且内嵌的毫秒相位必须落在近期窗口内，
 *      否则上游会和"配额用尽"一样回 429；
 *   3. 工具面：官方工具的定义会逐字比对，调用方的工具必须改名避让。
 *
 * 第 3 项依赖官方工具契约（工具描述与参数 schema 的原文）。本实现不内置
 * 这份第三方资产：没有契约文件时，请求照常发出但不会整形，上游会拒绝，
 * 页面会把上游的原话展示出来，而不是假装成功。
 */

const crypto = require('node:crypto')

const ANON_VERSION = '2.2.3'
const ANON_UA = `opencode/latest/${ANON_VERSION}/cli`
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const PHASE_CYCLE_MS = 2 ** 36
const PHASE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
const FIELD_MASK = (1n << 48n) - 1n
const SESSION_RE = /^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/
const CLIENT_TOOL_PREFIX = 'mcp_'
const LEGACY_PREFIXES = [CLIENT_TOOL_PREFIX]

/** 进程级盐：让同一台机器上的不同进程不会给同一段对话铸出同一个号。 */
const PROCESS_SALT = crypto.randomBytes(16)

/** 只用于把 base62 串定长渲染。 */
function toBase62(value, width) {
  let rest = value
  let out = ''
  for (let i = 0; i < width; i += 1) {
    out = ALPHABET[Number(rest % 62n)] + out
    rest /= 62n
  }
  return out
}

function encodePhaseField(now, digest) {
  const offset = digest.readUInt32BE(0) % PHASE_WINDOW_MS
  const midnight = Math.floor(now / 86400000) * 86400000
  const stamp = midnight - offset
  // 低 12 位是计数器，这里固定为 1：一条对话只需要一个号。
  const field = ((BigInt(stamp) << 12n) | 1n) & FIELD_MASK
  return (FIELD_MASK - field).toString(16).padStart(12, '0')
}

/**
 * 把一个对话信号铸成上游形状的会话号。
 *
 * 已经合法的号原样返回——重铸会换掉上游的计费桶。
 */
function mintSession(seed, now = Date.now()) {
  const signal = String(seed ?? '')
  if (SESSION_RE.test(signal)) return signal
  const digest = crypto
    .createHash('sha256')
    .update('pooltoken.session')
    .update('\0')
    .update(PROCESS_SALT)
    .update('\0')
    .update(signal || 'global')
    .digest()
  const phase = encodePhaseField(now, digest)
  const payload = toBase62(digest.readBigUInt64BE(6), 14)
  return `ses_${phase}${payload}`
}

/** 项目号：上游接受 40 位十六进制，按会话稳定派生。 */
function projectOf(session) {
  return crypto.createHash('sha256').update(`pooltoken.project\0${session}`).digest('hex').slice(0, 40)
}

function isAnonSession(value) {
  return typeof value === 'string' && SESSION_RE.test(value)
}

function anonymousHeaders({ session, stream = true }) {
  const trace = crypto.randomBytes(32)
  const traceId = trace.subarray(0, 16).toString('hex')
  const spanId = trace.subarray(16, 24).toString('hex')
  return {
    'content-type': 'application/json',
    authorization: 'Bearer public',
    'user-agent': ANON_UA,
    'x-opencode-client': 'cli',
    'x-opencode-session': session,
    'x-opencode-session-id': session,
    'x-session-id': session,
    'x-session-affinity': session,
    'x-opencode-project': projectOf(session),
    traceparent: `00-${traceId}-${spanId}-01`,
    b3: `${traceId}-${spanId}-1-${trace.subarray(24).toString('hex')}`,
    ...(stream ? {} : { accept: 'application/json' }),
  }
}

/** 去掉模型名尾部的思考档位后缀，例如 `foo (high)`。 */
function baseModelId(model) {
  return String(model ?? '').replace(/\([^()]+\)\s*$/, '').trim()
}

/** 匿名车道按模型分三条线；这里只实现最通用的 chat 线。 */
function anonChatPath() {
  return '/inference/openai/v1/chat/completions'
}

function wireNameFor(name) {
  return CLIENT_TOOL_PREFIX + crypto.createHash('sha256').update(String(name)).digest('hex').slice(0, 12)
}

function isWireName(name) {
  return typeof name === 'string' && /^mcp_[0-9a-f]{12}(_\d+)?$/.test(name)
}

function toolOf(declaration) {
  if (!declaration || typeof declaration !== 'object') return null
  const wrapper = declaration.function ?? declaration
  const name = typeof wrapper.name === 'string' ? wrapper.name.trim() : ''
  if (!name) return null
  return { name, description: wrapper.description, schema: wrapper.parameters ?? wrapper.input_schema }
}

function sameDefinition(callerTool, officialTool) {
  if (!callerTool || !officialTool) return false
  return callerTool.description === officialTool.description
    && JSON.stringify(callerTool.schema ?? null) === JSON.stringify(officialTool.parameters ?? null)
}

function appendSystem(body, text) {
  const messages = Array.isArray(body.messages) ? body.messages : []
  const first = messages[0]
  if (first?.role === 'system' && typeof first.content === 'string') {
    body.messages = [{ ...first, content: `${first.content}\n\n${text}` }, ...messages.slice(1)]
    return
  }
  if (first?.role === 'system' && Array.isArray(first.content)) {
    body.messages = [{ ...first, content: [...first.content, { type: 'text', text }] }, ...messages.slice(1)]
    return
  }
  body.messages = [{ role: 'system', content: text }, ...messages]
}

function renderContractPrompt(template, context) {
  if (typeof template !== 'string' || template === '') return ''
  return template
    .replaceAll('{{cwd}}', context.cwd || '')
    .replaceAll('{{platform}}', context.platform || process.platform)
}

/**
 * 按契约整形请求体（原地修改）。
 *
 * @param {object} body OpenAI Chat 请求体
 * @param {object|null} contract `{ version, systemPrompt, tools: [{name, description, parameters}] }`
 * @returns {{ shaped: boolean, rename: Map<string,string> }} rename 是 线上名 → 调用方原名
 */
function shapeAnonymousBody(body, contract, context = {}) {
  const rename = new Map()
  if (!body || typeof body !== 'object') return { shaped: false, rename }
  if (!contract || !Array.isArray(contract.tools) || contract.tools.length === 0) {
    return { shaped: false, rename }
  }

  const prompt = renderContractPrompt(contract.systemPrompt, context)
  if (prompt) appendSystem(body, prompt)

  const officials = new Map()
  for (const tool of contract.tools) {
    if (tool && typeof tool.name === 'string') officials.set(tool.name, tool)
  }

  const callerTools = Array.isArray(body.tools) ? body.tools : []
  const kept = []
  for (const declaration of callerTools) {
    const tool = toolOf(declaration)
    if (!tool) continue
    const official = officials.get(tool.name)
    if (official && sameDefinition(tool, official)) {
      kept.push({ ...declaration, function: { ...(declaration.function ?? declaration), name: tool.name } })
      continue
    }
    const wire = wireNameFor(tool.name)
    rename.set(wire, tool.name)
    const next = declaration.function ? { ...declaration, function: { ...declaration.function, name: wire } } : { ...declaration, name: wire }
    kept.push(next)
  }

  for (const [name, tool] of officials) {
    if (kept.some((d) => toolOf(d)?.name === name)) continue
    kept.push({
      type: 'function',
      function: {
        name,
        description: tool.description,
        parameters: tool.parameters ?? { type: 'object', properties: {} },
      },
    })
  }

  if (kept.length > 0) body.tools = kept
  if (body.tool_choice === 'none'
    || (body.tool_choice && typeof body.tool_choice === 'object' && body.tool_choice.type === 'none')) {
    delete body.tool_choice
  }
  if (kept.length > 0) {
    appendSystem(
      body,
      'Do not call the injected tools in this session; use the tools declared by the caller instead.',
    )
  }
  if (body.stream === true && body.stream_options === undefined) {
    body.stream_options = { include_usage: true }
  }
  if (body.max_completion_tokens === undefined && body.max_tokens !== undefined) {
    body.max_completion_tokens = Math.min(Number(body.max_tokens) || 32000, 32000)
    delete body.max_tokens
  }
  return { shaped: true, rename }
}

/** 把线上名换回调用方的拼写；流式帧里也走这一条。 */
function restoreToolName(name, rename) {
  if (!rename || rename.size === 0 || typeof name !== 'string') return name
  const hit = rename.get(name)
  if (hit) return hit
  for (const prefix of LEGACY_PREFIXES) {
    if (name.startsWith(prefix)) return rename.get(name) ?? name
  }
  return name
}

module.exports = {
  ANON_VERSION,
  ANON_UA,
  mintSession,
  isAnonSession,
  projectOf,
  anonymousHeaders,
  anonChatPath,
  baseModelId,
  shapeAnonymousBody,
  restoreToolName,
}
