'use strict'

/**
 * 免费模型渠道注册表。
 *
 * 这里只回答"这个渠道是什么、免费的部分在哪里、请求长什么样"，
 * 不保存任何密钥——密钥与开关在 settings.cjs 管理的本机配置里。
 *
 * kind:
 *   keyless — 上游公开网关，不需要账号或 Key
 *   apikey  — 需要你自备 Key（多数上游自带免费额度）
 *   local   — 本机进程（Ollama / LM Studio 之类）
 *
 * wire:
 *   openai  — 标准 OpenAI Chat Completions
 *   anon    — 匿名车道，请求形状由 wire.cjs 生成
 */

/** 各渠道的免费模型筛选规则。返回 true 表示这一行属于免费池。 */
const pickers = {
  /**
   * Kilo 的模型卡自带 isFree 标记。只认这个标记：网关里还有一批价格为 0
   * 但其实是图像/音频模型，或需要登录才能用的条目，按价格筛会把它们混进来。
   */
  kiloFree: (m) => m?.isFree === true,
  /** OpenRouter 用 id 的 `:free` 后缀标记免费变体。 */
  freeSuffix: (m) => typeof m?.id === 'string' && m.id.endsWith(':free'),
  /** OpenCode 的模型卡带逐 token 价格；只保留输入/输出都为 0 的条目。 */
  zeroCost: (m) => {
    const input = Number(m?.cost?.text?.input?.price)
    const output = Number(m?.cost?.text?.output?.price)
    return Number.isFinite(input) && Number.isFinite(output) && input === 0 && output === 0
  },
  /** 其余上游没有统一标记：能读到的都列出来，额度以官方文档为准。 */
  any: () => true,
}

/** 只保留能产出文本的模型——本应用只做对话。 */
function speakText(model) {
  const outputs = model?.architecture?.output_modalities
  if (!Array.isArray(outputs) || outputs.length === 0) return true
  return outputs.includes('text')
}

const CHANNELS = [
  {
    id: 'kilo',
    label: 'Kilo 免费池',
    vendor: 'Kilo AI',
    kind: 'keyless',
    wire: 'openai',
    baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
    modelsPath: '/models',
    chatPath: '/chat/completions',
    modelPicker: 'kiloFree',
    headers: { 'http-referer': 'https://kilo.ai/', 'x-title': 'oh-my-free-token' },
    homepage: 'https://kilo.ai',
    docs: 'https://kilo.ai/docs',
    freeMode: '上游公共网关的免费模型池，不需要账号或 Key',
    limits: '出口 IP 维度限流，打满返回 429；免费清单随上游增删',
    caveat: '上游在模型卡中声明 prompt 可能被记录并用于改进服务，不要发送敏感内容',
    defaultEnabled: true,
  },
  {
    id: 'opencode',
    label: 'OpenCode 匿名车道',
    vendor: 'OpenCode（Zen 网关）',
    kind: 'keyless',
    wire: 'anon',
    baseUrl: 'https://opencode.ai',
    modelsPath: '/inference/v1/models',
    chatPath: '/inference/openai/v1/chat/completions',
    modelPicker: 'zeroCost',
    homepage: 'https://opencode.ai',
    docs: 'https://opencode.ai/docs',
    freeMode: '官方客户端专属的匿名额度（请求里带 Bearer public）',
    limits: '按出口 IP 计配额，429 会带小时级 Retry-After；上游随时调整闸门',
    caveat:
      '该额度只对 OpenCode 官方客户端开放。本应用按上游实测的线缆形状重建请求，属于绕过上游客户端限制，与上游条款存在冲突；不导入官方契约资产时对话会被拒，仅能列出模型',
    defaultEnabled: false,
    experimental: true,
    requiresContract: true,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter 免费模型',
    vendor: 'OpenRouter',
    kind: 'apikey',
    wire: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    modelsPath: '/models',
    chatPath: '/chat/completions',
    modelPicker: 'freeSuffix',
    headers: { 'x-title': 'oh-my-free-token' },
    homepage: 'https://openrouter.ai',
    docs: 'https://openrouter.ai/docs',
    freeMode: '同一把 Key 下带 `:free` 后缀的模型不扣费',
    limits: '免费档按请求数限流（量级为 20 次/分、每日几十到上千次，随账号与充值变化），以官方为准',
    caveat: '免费模型可能被上游用于训练；限流比付费档严格得多',
    defaultEnabled: false,
  },
  {
    id: 'groq',
    label: 'Groq 免费档',
    vendor: 'Groq',
    kind: 'apikey',
    wire: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    modelsPath: '/models',
    chatPath: '/chat/completions',
    modelPicker: 'any',
    homepage: 'https://groq.com',
    docs: 'https://console.groq.com/docs/rate-limits',
    freeMode: '控制台自助创建的 Key 自带免费额度，只服务开源权重模型',
    limits: '按分钟请求数、每日请求数与每日 token 数三重限制，以官方为准',
    caveat: '每日 token 上限是真正的天花板，超限直接 429',
    defaultEnabled: false,
  },
  {
    id: 'google',
    label: 'Google AI Studio',
    vendor: 'Google',
    kind: 'apikey',
    wire: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modelsPath: '/models',
    chatPath: '/chat/completions',
    modelPicker: 'any',
    homepage: 'https://aistudio.google.com',
    docs: 'https://ai.google.dev/gemini-api/docs/rate-limits',
    freeMode: 'AI Studio 的 Key 带免费档，走 OpenAI 兼容端点',
    limits: '按项目计 RPM / RPD / TPM，免费档会随地区与模型变化',
    caveat: '免费档的输入可能被用于改进产品（欧盟/英国等地区除外）',
    defaultEnabled: false,
  },
  {
    id: 'ollama',
    label: '本机 Ollama',
    vendor: '本机',
    kind: 'local',
    wire: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    modelsPath: '/models',
    chatPath: '/chat/completions',
    modelPicker: 'any',
    homepage: 'https://ollama.com',
    docs: 'https://github.com/ollama/ollama/blob/main/docs/openai.md',
    freeMode: '完全本机推理，不产生上游费用，数据不出机器',
    limits: '只受本机显存与并发限制',
    caveat: '需要先在本机拉起服务并 pull 模型；速度取决于硬件',
    defaultEnabled: false,
    noAuth: true,
  },
  {
    id: 'custom',
    label: '自定义兼容渠道',
    vendor: '自填',
    kind: 'apikey',
    wire: 'openai',
    baseUrl: '',
    modelsPath: '/models',
    chatPath: '/chat/completions',
    modelPicker: 'any',
    homepage: '',
    docs: '',
    freeMode: '任何 OpenAI 兼容端点：中转站、自建 vLLM、公司内网网关',
    limits: '由该端点自己决定',
    caveat: '填写前先确认该端点的数据与计费政策',
    defaultEnabled: false,
  },
]

const byId = new Map(CHANNELS.map((c) => [c.id, c]))

/** 公开给渲染层的渠道描述（不含密钥）。 */
function describe(channel, state = {}) {
  return {
    id: channel.id,
    label: channel.label,
    vendor: channel.vendor,
    kind: channel.kind,
    wire: channel.wire,
    baseUrl: state.baseUrl || channel.baseUrl,
    homepage: channel.homepage,
    docs: channel.docs,
    freeMode: channel.freeMode,
    limits: channel.limits,
    caveat: channel.caveat,
    experimental: Boolean(channel.experimental),
    requiresContract: Boolean(channel.requiresContract),
    needsKey: channel.kind === 'apikey',
    editableBaseUrl: channel.id === 'custom',
    enabled: Boolean(state.enabled),
    hasKey: Boolean(state.apiKey),
    keyHint: state.apiKey ? `…${String(state.apiKey).slice(-4)}` : '',
    status: state.status ?? 'unknown',
    lastError: state.lastError ?? '',
    modelCount: state.modelCount ?? 0,
    checkedAt: state.checkedAt ?? 0,
  }
}

module.exports = { CHANNELS, byId, describe, pickers, speakText }
