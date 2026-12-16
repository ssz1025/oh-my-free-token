/**
 * 渲染层与主进程之间的免费模型接口。
 *
 * 主进程负责真正的网络请求与记账；这里只做类型约定与调用封装。
 * 在浏览器里（没有 Electron 预加载）调用会得到明确的「不可用」结果，
 * 而不是静默失败。
 */

export type ChannelKind = 'keyless' | 'apikey' | 'local'

export type ChannelView = {
  id: string
  label: string
  vendor: string
  kind: ChannelKind
  wire: 'openai' | 'anon'
  baseUrl: string
  homepage: string
  docs: string
  freeMode: string
  limits: string
  caveat: string
  experimental: boolean
  requiresContract: boolean
  needsKey: boolean
  editableBaseUrl: boolean
  enabled: boolean
  hasKey: boolean
  keyHint: string
  status: string
  lastError: string
  modelCount: number
  checkedAt: number
}

export type GatewayKey = { id: string; label: string; key: string; createdAt: number; expiresAt: number }

export type Snapshot = {
  channels: ChannelView[]
  gateway: { enabled: boolean; port: number; url: string; keys: GatewayKey[] }
  gatewayRuntime: { running: boolean; host: string; port: number; url: string; requests: number; lastError: string }
  contract: {
    ready: boolean
    version: string
    toolCount: number
    importedAt: number
    path: string
    hasSystemPrompt: boolean
    toolNames: string[]
  }
  router: {
    alias: string
    models: string[]
    ratings: Record<string, number>
    cooling: Record<string, number>
  }
  usageFile: string
  settingsFile: string
}

export type Quality = {
  score: number
  tier: 'S' | 'A' | 'B' | 'C'
  label: string
  specialized: boolean
  paramsTotalB: number | null
  paramsActiveB: number | null
  reasons: string[]
}

export type HealthEvent = {
  at: number
  state: string
  ok: boolean
  latencyMs: number
  source: string
  status: number | null
  error: string
}

export type ModelHealth = {
  key: string
  channel: string
  model: string
  recent: HealthEvent[]
  lastState: string
  lastOk: boolean | null
  lastError: string
  lastLatencyMs: number
  lastCheckedAt: number
  recentSuccess: number
  recentCount: number
  availability: number | null
  availability7d?: number | null
  weekCount?: number
  avgLatencyMs?: number
  consecutiveFailures: number
}

export type ModelQuota = {
  dailyTokenLimit: number | null
  todayTokens: number
  todayRequests?: number
  estimatedRemaining: number | null
  basis: 'official-table-local-usage' | 'requests-only' | 'unknown' | 'local'
  label: string
}

export type ModelRow = {
  key: string
  channel: string
  channelLabel: string
  model: string
  label: string
  context: number | null
  maxOutput?: number | null
  tools?: boolean
  reasoning?: boolean
  vision?: boolean
  description?: string
  releaseDate?: string
  knowledge?: string
  quality?: Quality
  health?: ModelHealth | null
  quota?: ModelQuota
  pingMs?: number | null
  enabled?: boolean
  free: boolean
  auto?: boolean
  candidates?: number
}

export type CatalogChannel = {
  id: string
  label: string
  kind: ChannelKind
  enabled: boolean
  ready: boolean
  status: string
  error: string
  modelCount: number
}

export type Catalog = {
  models: ModelRow[]
  channels: CatalogChannel[]
  warnings: { channel: string; message: string }[]
  at: number
}

export type UsageBucket = {
  input: number
  output: number
  cached: number
  requests: number
  failed: number
  estimated: number
}

export type UsageSummary = {
  totals: UsageBucket
  today: UsageBucket
  byChannel: Record<string, UsageBucket>
  byKey: Record<string, UsageBucket & { label?: string }>
  series: ({ day: string } & UsageBucket)[]
  recent: {
    at: number
    channel: string
    model: string
    input: number
    output: number
    cached: number
    latencyMs: number
    estimated: boolean
    ok: boolean
    source: string
    keyId: string
    keyLabel: string
    error: string
  }[]
}

export type QuotaView = {
  id: string
  mode: 'requests' | 'tokens' | 'local' | 'unknown'
  hourLimit: number | null
  hourUsed: number
  hourRemaining: number | null
  todayUsed: number
  minuteLimit: number | null
  dayLimitFree: number | null
  dayLimitCredited: number | null
  fixedTokenTotal: number | null
  remainingTokens: number | null
  limitTokens: number | null
  tokenWindow: 'minute' | null
  remainingRequests: number | null
  limitRequests: number | null
  requestWindow: 'day' | null
  observedAt: number
  resetRequests: string
  resetTokens: string
  retryAfterMs: number | null
  headline: string
  note: string
  source?: string
  requestScope?: string
}

export type TokenEstimateRow = {
  id: string
  enabled: boolean
  mode: 'requests' | 'tokens' | 'local' | 'unknown'
  included: boolean
  dailyRequests: number | null
  monthlyRequests?: number
  dailyTokens: number | null
  monthlyTokens: number | null
  creditedDailyTokens: number | null
  creditedMonthlyTokens?: number | null
  basis: 'official' | 'approx' | 'local' | 'unknown'
  assumption: string
}

export type TokenEstimate = {
  tokensPerRequest: number
  daysPerMonth: number
  dailyTokens: number
  monthlyTokens: number
  creditedDailyTokens: number
  creditedMonthlyTokens: number
  allDailyTokens: number
  allMonthlyTokens: number
  includedChannels: number
  enabledIncludedChannels: number
  excludedChannels: number
  rows: TokenEstimateRow[]
  note: string
}

export type Insights = {
  quotas: QuotaView[]
  estimate: TokenEstimate
  summary: {
    fixedTokenTotal: number | null
    remainingTokens: number | null
    observedTokenChannels: number
    requestBasedChannels: number
    unlimitedLocal: boolean
    note: string
  }
  windows: {
    hour: UsageBucket & { truncated?: boolean }
    today: UsageBucket
    byChannel: Record<string, {
      hourRequests?: number
      hourTokens?: number
      todayRequests: number
      todayTokens: number
      allTimeRequests?: number
      allTimeTokens?: number
    }>
    byModel: Record<string, {
      todayRequests: number
      todayFailed: number
      todayInput: number
      todayOutput: number
      todayTokens: number
    }>
  }
  health: { models: Record<string, ModelHealth>; quotas: Record<string, unknown>; file: string }
  generatedAt: number
}

export type ModelProbeResult = {
  key: string
  ok: boolean
  state: string
  latencyMs: number
  usage?: { input: number; output: number; cached: number }
  reply?: string
  error?: string
  code?: string
  retryAfterMs?: number | null
  health?: ModelHealth
}

export type ChatOutcome =
  | {
      ok: true
      text: string
      reasoning: string
      channel: string
      channelLabel: string
      model: string
      requested: string
      usage: { input: number; output: number; cached: number }
      estimated: boolean
      latencyMs: number
      shaped: boolean
      alias?: string
      attempts?: { key: string; ok: boolean; code?: string; error?: string }[]
    }
  | { ok: false; message: string; code: string; status: number | null }

export type ProbeResult = {
  id: string
  ok: boolean
  status: string
  latencyMs: number
  modelCount: number
  error: string
}

export type FreeBridge = {
  snapshot: () => Promise<Snapshot>
  catalog: (opts?: { force?: boolean }) => Promise<Catalog>
  saveChannel: (id: string, patch: { enabled?: boolean; apiKey?: string; baseUrl?: string; clearKey?: boolean }) => Promise<Snapshot>
  test: (id: string) => Promise<ProbeResult>
  chat: (request: {
    requestId?: string
    model: string
    messages: { role: string; content: string }[]
    temperature?: number
    maxTokens?: number
    stream?: boolean
  }) => Promise<ChatOutcome>
  insights: () => Promise<Insights>
  probeModel: (key: string) => Promise<ModelProbeResult>
  probeModels: (keys?: string[], opts?: { concurrency?: number }) => Promise<{ results: ModelProbeResult[]; at: number }>
  usage: () => Promise<UsageSummary>
  resetUsage: () => Promise<UsageSummary>
  toggleGateway: (enabled: boolean) => Promise<{ running: boolean; host: string; port: number; url: string; requests: number; lastError: string }>
  createKey: (label: string, expiresAt?: number) => Promise<Snapshot>
  setKeyExpiry: (id: string, expiresAt: number) => Promise<Snapshot>
  rotateKey: (id: string) => Promise<Snapshot>
  deleteKey: (id: string) => Promise<Snapshot>
  importContract: () => Promise<{ canceled: boolean; contract?: Snapshot['contract']; warnings?: string[]; error?: string }>
  clearContract: () => Promise<Snapshot['contract']>
  patchRouter: (patch: { alias?: string; models?: string[] }) => Promise<Snapshot>
  rateModel: (key: string, stars: number | null) => Promise<Snapshot>
  testGateway: () => Promise<{
    ok: boolean
    status: number
    latencyMs: number
    model?: string
    channel?: string
    text?: string
    message?: string
  }>
  onDelta: (handler: (payload: { requestId: string; text: string; kind?: 'content' | 'reasoning' }) => void) => () => void
  onGatewayReady: (handler: (payload: { url: string; port: number }) => void) => () => void
}

export function bridge(): FreeBridge | null {
  const globalWindow = window as unknown as { poolToken?: { free?: FreeBridge } }
  return globalWindow.poolToken?.free ?? null
}

const EMPTY_USAGE_BUCKET: UsageBucket = { input: 0, output: 0, cached: 0, requests: 0, failed: 0, estimated: 0 }

export const EMPTY_INSIGHTS: Insights = {
  quotas: [],
  estimate: {
    tokensPerRequest: 2000,
    daysPerMonth: 30,
    dailyTokens: 0,
    monthlyTokens: 0,
    creditedDailyTokens: 0,
    creditedMonthlyTokens: 0,
    allDailyTokens: 0,
    allMonthlyTokens: 0,
    includedChannels: 0,
    enabledIncludedChannels: 0,
    excludedChannels: 0,
    rows: [],
    note: '按请求数限流的渠道折算成 token 估算，实际可用量受上游限流与单次上下文影响。',
  },
  summary: {
    fixedTokenTotal: null,
    remainingTokens: null,
    observedTokenChannels: 0,
    requestBasedChannels: 0,
    unlimitedLocal: false,
    note: '免费额度按上游规则分别计算，不能把不同窗口的请求数或 token 数直接相加。',
  },
  windows: { hour: { ...EMPTY_USAGE_BUCKET }, today: { ...EMPTY_USAGE_BUCKET }, byChannel: {}, byModel: {} },
  health: { models: {}, quotas: {}, file: '' },
  generatedAt: 0,
}

export const unavailable: Snapshot = {
  channels: [],
  gateway: { enabled: false, port: 0, url: '', keys: [] },
  gatewayRuntime: { running: false, host: '127.0.0.1', port: 0, url: '', requests: 0, lastError: '' },
  contract: { ready: false, version: '', toolCount: 0, importedAt: 0, path: '', hasSystemPrompt: false, toolNames: [] },
  router: { alias: 'my-free-model', models: [], ratings: {}, cooling: {} },
  usageFile: '',
  settingsFile: '',
}

export function tokens(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (value >= 10_000) return `${(value / 1000).toFixed(1)}K`
  return String(Math.round(value))
}
