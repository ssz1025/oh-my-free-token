import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BarRow, Panel, PanelHead, Progress, Stat } from '../components/ui'
import {
  bridge,
  EMPTY_INSIGHTS,
  tokens,
  unavailable,
  type Catalog,
  type ChannelView,
  type Insights,
  type ModelRow,
  type Snapshot,
  type UsageSummary,
} from '../lib/freeModel'

const EMPTY_BUCKET = { input: 0, output: 0, cached: 0, requests: 0, failed: 0, estimated: 0 }
const EMPTY_USAGE: UsageSummary = {
  totals: EMPTY_BUCKET,
  today: EMPTY_BUCKET,
  byChannel: {},
  byKey: {},
  series: [],
  recent: [],
}

const statusText: Record<string, string> = {
  ok: '可用',
  empty: '清单为空',
  error: '不可达',
  throttled: '被限流',
  unconfigured: '待配置',
  unknown: '未检测',
}

function statusTone(status: string) {
  if (status === 'ok') return 'mint'
  if (status === 'throttled' || status === 'error') return 'amber'
  return 'grey'
}

function kindLabel(channel: ChannelView) {
  if (channel.kind === 'keyless') return '免密'
  if (channel.kind === 'local') return '本机'
  return '自备 Key'
}

function maskKey(key: string) {
  if (!key) return '—'
  return key.length > 14 ? `${key.slice(0, 10)}••••${key.slice(-4)}` : key
}

const HEALTH_TEXT: Record<string, string> = {
  ok: '可生成',
  empty: '空回复',
  'reasoning-only': '只有推理',
  'tool-only': '仅工具调用',
  quota: '限流/额度',
  auth: '鉴权失败',
  model: '模型不可用',
  timeout: '超时',
  network: '网络失败',
  aborted: '已取消',
  error: '失败',
  unknown: '未体检',
}

function healthTone(state?: string) {
  if (state === 'ok') return 'mint'
  if (state === 'quota' || state === 'reasoning-only' || state === 'empty') return 'amber'
  if (state && state !== 'unknown') return 'danger'
  return 'grey'
}

function timeAgo(at: number) {
  if (!at) return '尚未体检'
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (seconds < 60) return `${seconds} 秒前`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟前`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} 小时前`
  return new Date(at).toLocaleDateString('zh-CN')
}

/** 广告位用的大数换算：优先「亿 tokens」，其次「万 tokens」。 */
function bigTokens(value: number) {
  if (!Number.isFinite(value) || value <= 0) return { value: '—', unit: 'tokens' }
  if (value >= 1e8) return { value: (value / 1e8).toFixed(value >= 1e9 ? 0 : 1).replace(/\.0$/, ''), unit: '亿 tokens' }
  if (value >= 1e4) return { value: (value / 1e4).toFixed(value >= 1e6 ? 0 : 1).replace(/\.0$/, ''), unit: '万 tokens' }
  return { value: Math.round(value).toLocaleString('en-US'), unit: 'tokens' }
}

function QualityBadge({ model }: { model: ModelRow }) {
  const quality = model.quality
  if (!quality) return <span className="badge grey">未评分</span>
  const tone = quality.tier === 'S' ? 'mint' : quality.tier === 'A' ? 'violet' : quality.tier === 'B' ? 'grey' : 'amber'
  return (
    <span className={`badge ${tone}`} title={`${quality.label} · ${quality.reasons.join('；')}`}>
      {quality.tier} · {quality.label}
    </span>
  )
}

function HealthDots({ model }: { model: ModelRow }) {
  const recent = model.health?.recent ?? []
  if (recent.length === 0) return <span style={{ fontSize: 10.5, color: 'var(--dim)' }}>无记录</span>
  const summary = recent
    .slice(0, 6)
    .map((event) => `${HEALTH_TEXT[event.state] ?? event.state} ${event.latencyMs}ms`)
    .join('，')
  return (
    <span className="health-dots" role="img" aria-label={`最近 6 次体检：${summary}`} title={recent.map((event) => `${new Date(event.at).toLocaleString('zh-CN')} ${HEALTH_TEXT[event.state] ?? event.state} ${event.error}`).join('\n')}>
      {recent.slice(0, 6).map((event) => (
        <i key={event.at} className={healthTone(event.state)} aria-hidden="true" title={`${HEALTH_TEXT[event.state] ?? event.state} · ${event.latencyMs}ms`} />
      ))}
    </span>
  )
}

const CHANNEL_MARK: Record<string, { text: string; tone: string }> = {
  kilo: { text: 'K', tone: 'mint' },
  opencode: { text: 'OC', tone: 'violet' },
  openrouter: { text: 'OR', tone: 'violet' },
  groq: { text: 'G', tone: 'amber' },
  google: { text: 'G', tone: 'mint' },
  ollama: { text: 'OL', tone: 'grey' },
  custom: { text: 'C', tone: 'grey' },
}

/** 参考监控面板：把最近最多 60 次真实结果画成一排状态条，左侧是过去、右侧是现在。 */
function HistoryBars({ model }: { model: ModelRow }) {
  const recent = [...(model.health?.recent ?? [])].slice(0, 60).reverse()
  const total = 60
  const slots: Array<{ state: string; latencyMs: number; at: number; error: string } | null> =
    [...Array(Math.max(0, total - recent.length)).fill(null), ...recent]
  const lastAt = model.health?.lastCheckedAt ?? 0
  return (
    <div className="history-cell" role="img" aria-label={recent.length ? `最近 ${recent.length} 次记录，成功 ${recent.filter((event) => event.state === 'ok').length} 次` : '暂无健康记录'}>
      <div className="history-bars" aria-hidden="true" title={recent.length ? `最近 ${recent.length} 次记录` : '暂无记录'}>
        {slots.map((event, index) => (
          <i
            key={index}
            className={event ? healthTone(event.state) : 'grey'}
            title={event ? `${new Date(event.at).toLocaleString('zh-CN')} · ${HEALTH_TEXT[event.state] ?? event.state}${event.error ? ` · ${event.error}` : ''}` : undefined}
          />
        ))}
      </div>
      <div className="history-axis">
        <span>过去</span>
        <span>
          现在{lastAt ? ` · ${new Date(lastAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}
        </span>
      </div>
    </div>
  )
}

function Stars({ value, onChange }: { value: number; onChange: (next: number) => void }) {
  return (
    <span className="stars" role="group" aria-label={value > 0 ? `路由评价：${value} 星` : '路由评价：未评价'}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          className={`star ${value >= star ? 'on' : ''}`}
          title={`${star} 星${value === star ? '（再点一次清除）' : ''}`}
          aria-label={`${star} 星`}
          aria-pressed={value >= star}
          onClick={() => onChange(value === star ? 0 : star)}
        >
          <span aria-hidden="true">★</span>
        </button>
      ))}
    </span>
  )
}

function Modal({
  open,
  title,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    const firstInput = dialogRef.current?.querySelector<HTMLElement>('input, select, textarea')
    ;(firstInput ?? dialogRef.current)?.focus()
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [open])

  if (!open) return null
  return (
    <div
      className="modal-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={dialogRef} tabIndex={-1}>
        <div className="modal-hd">
          <h2 id={titleId} style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{title}</h2>
          <button type="button" className="modal-x" onClick={onClose} aria-label="关闭弹窗">×</button>
        </div>
        <div className="modal-bd">{children}</div>
        {footer && <div className="modal-ft">{footer}</div>}
      </div>
    </div>
  )
}

export default function Free() {
  const api = useMemo(() => bridge(), [])
  const [searchParams, setSearchParams] = useSearchParams()
  const [snapshot, setSnapshot] = useState<Snapshot>(unavailable)
  const [catalog, setCatalog] = useState<Catalog>({ models: [], channels: [], warnings: [], at: 0 })
  const [usage, setUsage] = useState<UsageSummary>(EMPTY_USAGE)
  const [insights, setInsights] = useState<Insights>(EMPTY_INSIGHTS)
  const [modelFilter, setModelFilter] = useState(() => {
    const value = searchParams.get('filter') ?? ''
    return ['healthy', 'issues', 'untested', 'high'].includes(value) ? value : 'all'
  })
  const [modelQuery, setModelQuery] = useState(() => searchParams.get('q') ?? '')
  const [channelFilter, setChannelFilter] = useState(() => searchParams.get('channel') ?? 'all')
  const [estimateExcluded, setEstimateExcluded] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('pooltoken:estimate-excluded') ?? '[]')
      return Array.isArray(raw) ? raw.filter((item) => typeof item === 'string') : []
    } catch {
      return []
    }
  })
  const [expandedModel, setExpandedModel] = useState(() => searchParams.get('open') ?? '')
  const [confirmReset, setConfirmReset] = useState(false)
  const [gatewayNotice, setGatewayNotice] = useState('')
  const [probeProgress, setProbeProgress] = useState({ done: 0, total: 0 })
  const [channelKeys, setChannelKeys] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [selected, setSelected] = useState('')
  const [prompt, setPrompt] = useState('用三句话解释 token 是怎么被计费的。')
  const [answer, setAnswer] = useState('')
  const [thinking, setThinking] = useState('')
  const [showThinking, setShowThinking] = useState(true)
  const [meta, setMeta] = useState<{ model: string; channel: string; usage: string; ms: number } | null>(null)
  const [error, setError] = useState('')
  const [probe, setProbe] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState('')
  const [aliasOpen, setAliasOpen] = useState(false)
  const [aliasDraft, setAliasDraft] = useState('')
  const [aliasError, setAliasError] = useState('')
  const [gatewayTest, setGatewayTest] = useState<{ ok: boolean; text: string } | null>(null)
  const requestRef = useRef('')

  const reload = useCallback(async () => {
    if (!api) return
    const [nextSnapshot, nextUsage, nextInsights] = await Promise.all([
      api.snapshot(),
      api.usage(),
      api.insights().catch(() => EMPTY_INSIGHTS),
    ])
    setSnapshot(nextSnapshot)
    setUsage(nextUsage)
    setInsights(nextInsights)
  }, [api])

  const refreshCatalog = useCallback(async (force = false) => {
    if (!api) return
    setBusy('catalog')
    try {
      const next = await api.catalog({ force })
      setCatalog(next)
      setSelected((current) => {
        if (next.models.some((m) => !m.auto && m.key === current && m.enabled !== false)) return current
        const first = next.models.find((m) => !m.auto && m.enabled !== false) ?? next.models[0]
        return first?.key ?? ''
      })
      await reload()
    } finally {
      setBusy('')
    }
  }, [api, reload])

  useEffect(() => {
    if (!api) return
    void refreshCatalog(false)
  }, [api, refreshCatalog])

  useEffect(() => {
    if (!api) return undefined
    return api.onDelta(({ requestId, text, kind }) => {
      if (requestId !== requestRef.current) return
      if (kind === 'reasoning') setThinking((current) => current + text)
      else setAnswer((current) => current + text)
    })
  }, [api])

  // 网关在窗口渲染完成后才启动，起来时推一条提示给界面。
  useEffect(() => {
    if (!api) return undefined
    return api.onGatewayReady(({ url }) => {
      setGatewayNotice(url)
      void reload()
    })
  }, [api, reload])

  useEffect(() => {
    if (!gatewayNotice) return undefined
    const timer = setTimeout(() => setGatewayNotice(''), 15000)
    return () => clearTimeout(timer)
  }, [gatewayNotice])

  useEffect(() => {
    setAliasDraft(snapshot.router.alias)
  }, [snapshot.router.alias])

  // 搜索、筛选与展开行写入 URL，刷新/回退后仍保持当前视图。
  useEffect(() => {
    const next = new URLSearchParams()
    if (modelQuery.trim()) next.set('q', modelQuery.trim())
    if (modelFilter !== 'all') next.set('filter', modelFilter)
    if (channelFilter !== 'all') next.set('channel', channelFilter)
    if (expandedModel) next.set('open', expandedModel)
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true })
  }, [modelQuery, modelFilter, channelFilter, expandedModel, searchParams, setSearchParams])

  useEffect(() => {
    if (!expandedModel || catalog.at === 0) return
    if (!catalog.models.some((model) => model.key === expandedModel)) setExpandedModel('')
  }, [catalog, expandedModel])

  // 渠道被移除或改名后，避免 URL 里的旧渠道把列表筛空。
  useEffect(() => {
    if (channelFilter === 'all' || catalog.at === 0) return
    if (!catalog.models.some((model) => model.channel === channelFilter)) setChannelFilter('all')
  }, [catalog, channelFilter])

  useEffect(() => {
    try {
      localStorage.setItem('pooltoken:estimate-excluded', JSON.stringify(estimateExcluded))
    } catch {
      /* 本地存储不可用时忽略 */
    }
  }, [estimateExcluded])

  useEffect(() => {
    if (!confirmReset) return undefined
    const timer = setTimeout(() => setConfirmReset(false), 4000)
    return () => clearTimeout(timer)
  }, [confirmReset])

  // ⌘/Ctrl + K 快速聚焦模型搜索框。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        const input = document.getElementById('model-search') as HTMLInputElement | null
        input?.focus()
        input?.select()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const copy = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(tag)
      setTimeout(() => setCopied(''), 1500)
    } catch {
      /* 剪贴板不可用时静默 */
    }
  }

  const toggleGateway = async (enabled: boolean) => {
    if (!api) return
    setBusy('gateway')
    try {
      await api.toggleGateway(enabled)
      await reload()
    } finally {
      setBusy('')
    }
  }

  const runGatewayTest = async () => {
    if (!api) return
    setBusy('test')
    setGatewayTest(null)
    try {
      const result = await api.testGateway()
      setGatewayTest({
        ok: result.ok,
        text: result.ok
          ? `${result.status} · ${result.latencyMs}ms · ${result.channel}/${result.model} · “${(result.text || '').slice(0, 40)}”`
          : `${result.message || '测试失败'}（HTTP ${result.status}）`,
      })
      await reload()
    } finally {
      setBusy('')
    }
  }

  const saveChannel = async (id: string, patch: Parameters<NonNullable<ReturnType<typeof bridge>>['saveChannel']>[1]) => {
    if (!api) return
    setSnapshot(await api.saveChannel(id, patch))
  }

  const runModelProbe = async (key: string) => {
    if (!api) return
    setProbe((current) => ({ ...current, [`model:${key}`]: '体检中…' }))
    try {
      const result = await api.probeModel(key)
      setProbe((current) => ({
        ...current,
        [`model:${key}`]: result.state === 'ok'
          ? `可生成 · ${result.latencyMs}ms`
          : `${HEALTH_TEXT[result.state] ?? result.state} · ${result.error || ''}`,
      }))
      await refreshCatalog(false)
    } catch (err) {
      setProbe((current) => ({ ...current, [`model:${key}`]: `失败 · ${(err as Error).message}` }))
    }
  }

  const runAllModelProbes = async () => {
    if (!api || realModels.length === 0 || busy === 'probe-all') return
    setBusy('probe-all')
    setProbeProgress({ done: 0, total: realModels.length })
    try {
      // 分批调用，界面能看到进度；每批 3 个，避免瞬间打满免费请求额度。
      const keys = realModels.map((model) => model.key)
      for (let index = 0; index < keys.length; index += 3) {
        const batch = keys.slice(index, index + 3)
        await Promise.all(batch.map((key) => api.probeModel(key).catch(() => null)))
        setProbeProgress({ done: Math.min(keys.length, index + batch.length), total: keys.length })
        await refreshCatalog(false)
      }
      await reload()
    } finally {
      setBusy('')
    }
  }

  const runProbe = async (id: string) => {
    if (!api) return
    setProbe((current) => ({ ...current, [id]: '探测中…' }))
    try {
      const result = await api.test(id)
      setProbe((current) => ({
        ...current,
        [id]: result.ok
          ? `通 · ${result.modelCount} 个模型 · ${result.latencyMs}ms`
          : `失败 · ${result.error || statusText[result.status] || result.status}`,
      }))
      await refreshCatalog(true)
    } catch (err) {
      setProbe((current) => ({ ...current, [id]: `失败 · ${(err as Error).message}` }))
    }
  }

  const saveAlias = async () => {
    if (!api) return
    const alias = aliasDraft.trim()
    if (!alias) {
      setAliasError('通用模型名不能为空')
      return
    }
    try {
      const next = await api.patchRouter({ alias })
      setSnapshot(next)
      setAliasOpen(false)
      setAliasError('')
      await refreshCatalog(false)
    } catch (err) {
      setAliasError((err as Error).message)
    }
  }

  const toggleRouterModel = async (key: string) => {
    if (!api) return
    const current = snapshot.router.models.length ? snapshot.router.models : catalog.models.map((m) => m.key)
    const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    if (next.length === 0) return
    setSnapshot(await api.patchRouter({ models: next }))
  }

  const rate = async (key: string, stars: number) => {
    if (!api) return
    setSnapshot(await api.rateModel(key, stars))
  }

  const send = async () => {
    if (!api || !selected || !prompt.trim()) return
    const requestId = `req-${Date.now()}`
    requestRef.current = requestId
    setAnswer('')
    setThinking('')
    setError('')
    setMeta(null)
    setBusy('chat')
    try {
      const result = await api.chat({
        requestId,
        model: selected,
        stream: true,
        messages: [{ role: 'user', content: prompt.trim() }],
      })
      if (result.ok) {
        setMeta({
          model: result.model,
          channel: result.channelLabel,
          usage: `${tokens(result.usage.input)} in / ${tokens(result.usage.output)} out${result.estimated ? '（估）' : ''}`,
          ms: result.latencyMs,
        })
        setUsage(await api.usage())
      } else {
        setError(`${result.code} · ${result.message}`)
        setUsage(await api.usage())
      }
    } finally {
      setBusy('')
    }
  }

  const gatewayOn = snapshot.gatewayRuntime.running
  const baseUrl = snapshot.gatewayRuntime.url || snapshot.gateway.url || `http://127.0.0.1:${snapshot.gateway.port}/v1`
  const primary = snapshot.gateway.keys[0]
  const realModels = catalog.models.filter((model) => !model.auto)
  const routerSelected = snapshot.router.models.length
    ? snapshot.router.models.filter((key) => catalog.models.some((m) => m.key === key))
    : realModels.map((m) => m.key)
  const channelTotals = Object.entries(usage.byChannel)
    .map(([id, bucket]) => ({ id, total: bucket.input + bucket.output, bucket }))
    .sort((a, b) => b.total - a.total)
  const channelMax = Math.max(1, ...channelTotals.map((row) => row.total))
  const healthyModels = realModels.filter((model) => model.health?.lastState === 'ok' && model.enabled !== false).length
  const testedModels = realModels.filter((model) => model.health?.lastCheckedAt && model.enabled !== false).length
  const enabledModelCount = realModels.filter((model) => model.enabled !== false).length
  const quotaByChannel = new Map(insights.quotas.map((quota) => [quota.id, quota]))
  const channelOptions = catalog.channels.map((channel) => ({
    id: channel.id,
    label: channel.label,
    count: realModels.filter((model) => model.channel === channel.id).length,
    enabled: channel.enabled,
  }))
  const filterCounts = {
    all: realModels.length,
    healthy: realModels.filter((model) => model.health?.lastState === 'ok').length,
    issues: realModels.filter((model) => Boolean(model.health?.lastState && model.health.lastState !== 'ok')).length,
    untested: realModels.filter((model) => !model.health?.lastCheckedAt).length,
    high: realModels.filter((model) => model.quality?.tier === 'S' || model.quality?.tier === 'A').length,
  }
  const filtersDirty = modelQuery.trim() !== '' || modelFilter !== 'all' || channelFilter !== 'all'
  const resetFilters = () => {
    setModelQuery('')
    setModelFilter('all')
    setChannelFilter('all')
  }
  const toggleEstimateRow = (id: string, next: boolean) => {
    setEstimateExcluded((current) => {
      const set = new Set(current)
      if (next) set.delete(id)
      else set.add(id)
      return [...set]
    })
  }
  const catalogPending = catalog.at === 0 || busy === 'catalog'
  const filteredModels = realModels.filter((model) => {
    if (channelFilter !== 'all' && model.channel !== channelFilter) return false
    const query = modelQuery.trim().toLowerCase()
    const matchesQuery = !query || `${model.model} ${model.label} ${model.channelLabel}`.toLowerCase().includes(query)
    if (!matchesQuery) return false
    if (modelFilter === 'healthy') return model.health?.lastState === 'ok'
    if (modelFilter === 'issues') return Boolean(model.health?.lastState && model.health.lastState !== 'ok')
    if (modelFilter === 'untested') return !model.health?.lastCheckedAt
    if (modelFilter === 'high') return model.quality?.tier === 'S' || model.quality?.tier === 'A'
    return true
  })
  const modelGroups = catalog.channels.map((channel) => ({
    ...channel,
    models: filteredModels.filter((model) => model.channel === channel.id),
  }))
  const visibleGroups = channelFilter !== 'all'
    ? modelGroups.filter((group) => group.id === channelFilter)
    : modelFilter === 'all' && !modelQuery.trim()
      ? modelGroups
      : modelGroups.filter((group) => group.models.length > 0)
  const kiloQuota = quotaByChannel.get('kilo')
  const totalTodayTokens = usage.today.input + usage.today.output
  const totalAllTokens = usage.totals.input + usage.totals.output
  const estimateSelectable = insights.estimate.rows.filter((row) => row.included)
  const selectedEstimateRows = estimateSelectable.filter((row) => !estimateExcluded.includes(row.id))
  const selectedDaily = selectedEstimateRows.reduce((sum, row) => sum + (row.dailyTokens ?? 0), 0)
  const selectedMonthly = selectedDaily * insights.estimate.daysPerMonth
  const allEstimateSelected = estimateSelectable.length > 0 && selectedEstimateRows.length === estimateSelectable.length
  const adScale = bigTokens(selectedMonthly)

  if (!api) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <div className="kicker">桌面应用</div>
            <h1 className="title" style={{ marginTop: 10 }}>免费模型控制台</h1>
            <p className="desc" style={{ marginTop: 8, maxWidth: 720 }}>
              本应用在本机直连免费模型上游，统一汇聚成 OpenAI 兼容网关。当前是网页预览，
              模型体检、用量账本与本地网关需在桌面应用中使用。
            </p>
          </div>
          <span className="badge amber">未连接主进程</span>
        </div>
        <div className="grid-3">
          <div className="channel-card" style={{ marginTop: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 650, marginBottom: 6 }}>模型体检</div>
            <div className="desc" style={{ fontSize: 12.5 }}>用真实最小对话检测每个模型是否可生成，记录延迟、可用率与最近 60 次状态。</div>
          </div>
          <div className="channel-card" style={{ marginTop: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 650, marginBottom: 6 }}>统一网关</div>
            <div className="desc" style={{ fontSize: 12.5 }}>一个 OpenAI 兼容地址和通用模型名，自动在可用免费模型之间切换。</div>
          </div>
          <div className="channel-card" style={{ marginTop: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 650, marginBottom: 6 }}>本机记账</div>
            <div className="desc" style={{ fontSize: 12.5 }}>用量与健康记录只保存在本机，网关仅监听回环地址。</div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      {gatewayNotice && (
        <div className="gateway-toast" role="status" aria-live="polite">
          <i />
          <span>本地网关已开启 · <span className="mono">{gatewayNotice}</span></span>
          <button type="button" onClick={() => setGatewayNotice('')} aria-label="关闭提示">×</button>
        </div>
      )}
      <div className="page-head">
        <div>
          <div className="kicker">免费模型总览</div>
          <h1 className="title" style={{ marginTop: 10 }}>免费模型控制台</h1>
          <p className="desc" style={{ marginTop: 8, maxWidth: 780 }}>
            先看哪些模型现在真的能生成，再看质量、限流和消耗。所有请求由本机直连上游，
            统一汇聚到 OpenAI 兼容网关；通用模型名 <span className="mono" style={{ color: 'var(--mint)' }}>{snapshot.router.alias}</span> 自动切换可用候选。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn ghost" onClick={() => void refreshCatalog(true)} disabled={busy === 'catalog'}>
            {busy === 'catalog' ? '刷新中…' : '刷新清单'}
          </button>
          <button className="btn primary" onClick={() => void runAllModelProbes()} disabled={busy === 'probe-all' || realModels.length === 0} title="对所有渠道（含未启用）可列出的模型逐个发真实最小对话">
            {busy === 'probe-all'
              ? `体检 ${probeProgress.done}/${probeProgress.total}`
              : `一键体检全部 ${realModels.length} 个模型`}
          </button>
        </div>
      </div>

      <Panel className={gatewayOn ? '' : 'gateway-alert'}>
        <div className="gateway-hero">
          <div className="gateway-head">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className={`dot ${gatewayOn ? 'on' : ''}`} />
                <span style={{ fontSize: 15, color: 'var(--text)' }}>本地 API 网关</span>
                <span className={`badge ${gatewayOn ? 'mint' : 'amber'}`}>{gatewayOn ? '运行中' : '未开启'}</span>
              </div>
              <p className="desc" style={{ margin: '8px 0 0', maxWidth: 640 }}>
                {gatewayOn
                  ? '任何支持 OpenAI 兼容接口的工具，带上下面的密钥就能用这份免费额度。'
                  : '开启后才会在 127.0.0.1 上暴露接口，其它工具才能用这份免费额度。'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn ghost" disabled={busy === 'test'} onClick={() => void runGatewayTest()}>
                {busy === 'test' ? '测试中…' : '测试接口'}
              </button>
              <button
                className={`btn ${gatewayOn ? 'ghost' : 'primary'}`}
                disabled={busy === 'gateway'}
                onClick={() => void toggleGateway(!gatewayOn)}
              >
                {busy === 'gateway' ? '处理中…' : gatewayOn ? '关闭网关' : '一键开启'}
              </button>
            </div>
          </div>

          {gatewayTest && (
            <div className={`test-line ${gatewayTest.ok ? 'ok' : 'bad'}`} role="status" aria-live="polite">{gatewayTest.text}</div>
          )}

          <div className="gateway-fields">
            <div className="copy-field">
              <div className="copy-label">接口地址</div>
              <div className="copy-row">
                <code className="copy-value">{baseUrl}</code>
                <button type="button" className="btn ghost small" onClick={() => void copy(baseUrl, 'url')}>
                  {copied === 'url' ? '已复制' : '复制'}
                </button>
              </div>
            </div>
            <div className="copy-field">
              <div className="copy-label">密钥（{snapshot.gateway.keys.length}）</div>
              <div className="copy-row">
                <code className="copy-value">{primary ? maskKey(primary.key) : '开启后自动生成'}</code>
                <button type="button" className="btn ghost small" disabled={!primary} onClick={() => void copy(primary.key, 'primary')}>
                  {copied === 'primary' ? '已复制' : '复制'}
                </button>
              </div>
            </div>
          </div>

          <div className="gateway-foot">
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--dim)' }}>
              <span>今日 <b className="num mint">{tokens(usage.today.input + usage.today.output)}</b> tokens</span>
              <span>累计 <b className="num">{tokens(usage.totals.input + usage.totals.output)}</b> tokens</span>
              <span>转发 <b className="num">{usage.totals.requests}</b> 次</span>
            </div>
            <Link className="btn ghost small" to="/gateway">管理密钥与有效期</Link>
          </div>

          <div className="router-line">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="badge violet">通用模型名</span>
              <code className="mono" style={{ fontSize: 12.5, color: 'var(--mint)' }}>{snapshot.router.alias}</code>
              <span style={{ fontSize: 11.5, color: 'var(--dim)' }}>
                → 在 {routerSelected.length} 个候选里按评价自动选，额度用光切下一个
              </span>
            </div>
            <button className="btn ghost small" onClick={() => setAliasOpen(true)}>设置</button>
          </div>
        </div>
      </Panel>

      <Panel beam className="token-ad">
        <div className="panel-body token-ad-body">
          <div className="token-ad-main">
            <div className="kicker">全渠道额度估算</div>
            <div className="token-ad-figure">
              每月约 <b className="num">{adScale.value}</b> <span className="token-ad-unit">{adScale.unit}</span> 免费可用
            </div>
            <p className="token-ad-sub">
              按已勾选 <b className="num">{selectedEstimateRows.length}</b> 个渠道折算 · 每天约 <b className="num">{tokens(selectedDaily)}</b> tokens ·
              合计每月 <b className="num">{tokens(selectedMonthly)}</b> tokens
            </p>
            <div className="token-ad-tags">
              <span className="tag">0 元起用</span>
              <span className="tag">免密渠道直连</span>
              <span className="tag">全部请求本机记账</span>
              <span className="badge amber">估算口径 · 非账户余额</span>
            </div>
          </div>
          <div className="token-ad-actions">
            <button className="btn primary" onClick={() => void runAllModelProbes()} disabled={busy === 'probe-all' || realModels.length === 0}>
              {busy === 'probe-all' ? `体检 ${probeProgress.done}/${probeProgress.total}` : `一键体检全部 ${realModels.length} 个模型`}
            </button>
            <button type="button" className="btn ghost" onClick={() => void copy(baseUrl, 'url')}>
              {copied === 'url' ? '已复制' : '复制网关地址'}
            </button>
          </div>
        </div>
      </Panel>

      <div className="stat-grid">
        <Stat
          label="当前可生成"
          value={testedModels ? `${healthyModels}/${testedModels}` : '待体检'}
          unit={testedModels ? '个已测模型' : undefined}
          gem
          foot={`清单共 ${realModels.length} 个 · 其中 ${enabledModelCount} 个来自已启用渠道`}
        />
        <Stat
          label="Kilo 本小时请求余量"
          value={kiloQuota?.hourRemaining != null ? String(kiloQuota.hourRemaining) : '—'}
          unit={kiloQuota?.hourLimit ? `/ ${kiloQuota.hourLimit} 次` : undefined}
          tone="violet"
          foot={kiloQuota ? `本机已用 ${kiloQuota.hourUsed} 次 · 官方按出口 IP 限流` : '启用 Kilo 后统计'}
        />
        <Stat
          label="今日免费 tokens"
          value={tokens(totalTodayTokens)}
          unit="tokens"
          foot={`${usage.today.requests} 次请求 · 失败 ${usage.today.failed} 次 · 仅本机账本`}
        />
        <Stat
          label="累计节省用量"
          value={tokens(totalAllTokens)}
          unit="tokens"
          foot={`${usage.totals.requests} 次请求 · 跨渠道总量，不是上游剩余额度`}
        />
      </div>

      <Panel beam>
        <PanelHead
          title="所有免费模型可用 token 估算"
          extra={<span className="badge amber">勾选渠道 · 合计实时更新</span>}
        />
        <div className="panel-body estimate-body">
          <div className="estimate-summary">
            <div>
              <div className="quota-big">
                {tokens(selectedMonthly)}
                <span className="estimate-unit">tokens / 月</span>
              </div>
              <div className="desc estimate-lead">
                已勾选 <b className="num mint">{selectedEstimateRows.length}</b> 个渠道 · 每天约{' '}
                <b className="num mint">{tokens(selectedDaily)}</b> tokens · 按每次约{' '}
                {insights.estimate.tokensPerRequest.toLocaleString()} tokens、每月 {insights.estimate.daysPerMonth} 天折算
              </div>
            </div>
            <div className="estimate-actions">
              <button type="button" className="btn ghost small" disabled={allEstimateSelected} onClick={() => setEstimateExcluded([])}>
                全选渠道
              </button>
              <button
                type="button"
                className="btn ghost small"
                disabled={selectedEstimateRows.length === 0}
                onClick={() => setEstimateExcluded(estimateSelectable.map((row) => row.id))}
              >
                全部取消
              </button>
            </div>
          </div>

          <div className="estimate-table-wrap">
            <table className="estimate-table">
              <thead>
                <tr>
                  <th scope="col">计入</th>
                  <th scope="col">渠道</th>
                  <th scope="col">计费方式</th>
                  <th scope="col">每日 tokens</th>
                  <th scope="col">每月 tokens</th>
                  <th scope="col">折算依据</th>
                </tr>
              </thead>
              <tbody>
                {insights.estimate.rows.map((row) => {
                  const channel = snapshot.channels.find((item) => item.id === row.id)
                  const checked = row.included && !estimateExcluded.includes(row.id)
                  return (
                    <tr key={row.id} className={`${checked ? '' : 'off'} ${row.enabled ? '' : 'muted'}`}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!row.included}
                          aria-label={`${row.included ? '计入' : '无法计入'}${channel?.label ?? row.id}的估算`}
                          title={row.included ? '勾选后计入合计' : '该渠道没有可核实的固定额度，无法计入'}
                          onChange={(event) => toggleEstimateRow(row.id, event.target.checked)}
                        />
                      </td>
                      <td>
                        <b>{channel?.label ?? row.id}</b>
                        <span className={`badge ${row.enabled ? 'mint' : 'grey'}`}>{row.enabled ? '已启用' : '未启用'}</span>
                      </td>
                      <td>
                        {row.mode === 'requests'
                          ? `按请求 × ${row.dailyRequests ?? '—'}/天`
                          : row.mode === 'tokens'
                            ? '官方 token 上限'
                            : row.mode === 'local'
                              ? '本机推理'
                              : '未公开'}
                      </td>
                      <td className="num">{row.dailyTokens != null ? tokens(row.dailyTokens) : '—'}</td>
                      <td className="num">
                        {row.monthlyTokens != null ? tokens(row.monthlyTokens) : '—'}
                        {row.creditedMonthlyTokens != null && (
                          <span className="estimate-credited">充值后 {tokens(row.creditedMonthlyTokens)}</span>
                        )}
                      </td>
                      <td className="estimate-basis" title={row.assumption}>{row.assumption}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="desc estimate-note">{insights.estimate.note}</div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="实时窗口与官方规则" extra={<span className="badge amber">不能把上下文当余额</span>} />
        <div className="panel-body" style={{ paddingTop: 8 }}>
          <div className="quota-grid">
            {snapshot.channels.filter((channel) => channel.enabled).map((channel) => {
              const quota = quotaByChannel.get(channel.id)
              if (!quota) return null
              return (
                <div className="quota-card" key={channel.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <b style={{ fontSize: 12 }}>{channel.label}</b>
                    <span className={`badge ${quota.remainingTokens != null || quota.hourRemaining != null ? 'mint' : 'grey'}`}>
                      {quota.mode === 'local' ? '本机无限额' : quota.mode === 'tokens' ? 'token 窗口' : quota.mode === 'requests' ? '请求窗口' : '额度未知'}
                    </span>
                  </div>
                  <div className="quota-headline">{quota.headline}</div>
                  <div className="quota-note">{quota.note}</div>
                  {quota.hourLimit != null && (
                    <Progress value={quota.hourRemaining == null ? 0 : quota.hourRemaining / quota.hourLimit} thin />
                  )}
                  {quota.observedAt > 0 && (
                    <div className="quota-observed">响应头更新于 {timeAgo(quota.observedAt)}{quota.resetTokens ? ` · tokens ${quota.resetTokens}后重置` : ''}</div>
                  )}
                </div>
              )
            })}
            {snapshot.channels.every((channel) => !channel.enabled) && (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>还没有启用渠道。Kilo 免密，打开下方渠道开关即可获取模型清单。</div>
            )}
          </div>
          <div className="desc" style={{ margin: '10px 0 0' }}>{insights.summary.note}</div>
        </div>
      </Panel>

      <Panel>
        <PanelHead
          title="渠道模型列表"
          extra={<span className="badge grey">{filteredModels.length}/{realModels.length} 个{catalog.at ? ` · 更新于 ${timeAgo(catalog.at)}` : ''}</span>}
        />
        <div className="panel-body" style={{ paddingTop: 10 }}>
          <div className="model-toolbar">
            <div className="search-box">
              <input
                id="model-search"
                className="input"
                type="search"
                name="model-search"
                autoComplete="off"
                spellCheck={false}
                placeholder="搜索模型 ID / 渠道…"
                aria-label="搜索模型 ID 或渠道（⌘K 快速聚焦）"
                title="⌘/Ctrl + K 快速聚焦"
                value={modelQuery}
                onChange={(event) => setModelQuery(event.target.value)}
              />
              {modelQuery && (
                <button type="button" className="search-clear" aria-label="清空搜索" onClick={() => setModelQuery('')}>×</button>
              )}
            </div>
            <select className="select" aria-label="按渠道筛选模型" value={channelFilter} onChange={(event) => setChannelFilter(event.target.value)}>
              <option value="all">全部渠道（{realModels.length}）</option>
              {channelOptions.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.label}（{channel.count}）{channel.enabled ? '' : ' · 未启用'}
                </option>
              ))}
            </select>
            <select className="select" aria-label="按状态筛选模型" value={modelFilter} onChange={(event) => setModelFilter(event.target.value)}>
              <option value="all">全部模型（{filterCounts.all}）</option>
              <option value="healthy">最近可生成（{filterCounts.healthy}）</option>
              <option value="issues">最近异常/空回复（{filterCounts.issues}）</option>
              <option value="untested">尚未体检（{filterCounts.untested}）</option>
              <option value="high">仅 S/A 高质量档（{filterCounts.high}）</option>
            </select>
            {filtersDirty && (
              <button type="button" className="btn ghost small" onClick={resetFilters}>清空筛选</button>
            )}
            <span style={{ fontSize: 11, color: 'var(--dim)', lineHeight: 1.7 }}>
              清单按渠道分组展示全部渠道：状态、对话延迟、端点 PING、近 7 天可用率与最近 60 次记录。
              未配置的渠道会提示缺少 Key / Base URL，本机服务未启动也会标出来；额度列为空表示上游未公开/无法核实，不是无限。
            </span>
          </div>
          {catalogPending ? (
            <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.9 }}>正在加载模型清单…</div>
          ) : visibleGroups.length === 0 ? (
            <div className="model-list-empty">
              <span>没有符合筛选条件的模型。</span>
              {filtersDirty && <button type="button" className="btn ghost small" onClick={resetFilters}>清空筛选条件</button>}
            </div>
          ) : (
            <div className="model-list">
              <div className="model-list-head">
                <span>渠道 / 模型</span>
                <span>状态</span>
                <span>对话延迟</span>
                <span>端点 PING</span>
                <span>可用率 · 近 7 天</span>
                <span>近 60 次记录</span>
                <span>最近更新</span>
                <span />
              </div>
              {visibleGroups.map((group) => (
                <div className={`model-group ${group.enabled ? '' : 'is-off'}`} key={group.id}>
                  <div className="model-group-head">
                    <span className={`model-icon ${(CHANNEL_MARK[group.id] ?? { tone: 'grey' }).tone}`}>
                      {(CHANNEL_MARK[group.id] ?? { text: group.id.slice(0, 2).toUpperCase() }).text}
                    </span>
                    <b>{group.label}</b>
                    <span className={`badge ${group.enabled ? 'mint' : 'grey'}`}>{group.enabled ? '已启用' : '未启用'}</span>
                    <span className="tag">{group.models.length} 个匹配 · 清单 {group.modelCount} 个</span>
                    {group.error && <span className="model-group-note" title={group.error}>{group.error}</span>}
                  </div>
                  {group.models.length === 0 ? (
                    <div className="model-group-empty">
                      {!group.ready
                        ? `${group.error}，填好后会自动列出免费模型。`
                        : group.modelCount === 0
                          ? `清单里暂时没有免费模型${group.error ? `：${group.error}` : ''}。`
                          : '没有符合当前筛选条件的模型。'}
                    </div>
                  ) : group.models.map((model) => {
                const health = model.health
                const state = health?.lastState ?? 'unknown'
                const message = probe[`model:${model.key}`] || health?.lastError || ''
                const expanded = expandedModel === model.key
                const detailId = `model-detail-${model.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`
                const mark = CHANNEL_MARK[model.channel] ?? { text: model.channel.slice(0, 2).toUpperCase(), tone: 'grey' }
                const availability = health?.availability7d ?? health?.availability
                const latency = health?.avgLatencyMs || health?.lastLatencyMs || 0
                const statusLabel = state === 'ok' ? '正常' : !health?.lastCheckedAt ? '待体检' : '异常'
                const statusToneClass = state === 'ok' ? 'mint' : !health?.lastCheckedAt ? 'grey' : 'danger'
                return (
                  <div className={`model-row ${expanded ? 'open' : ''}`} key={model.key}>
                    <button
                      type="button"
                      className="model-row-main"
                      aria-expanded={expanded}
                      aria-controls={detailId}
                      onClick={() => setExpandedModel(expanded ? '' : model.key)}
                    >
                      <div className="model-ident">
                        <span className={`model-icon ${mark.tone}`}>{mark.text}</span>
                        <span className="model-ident-text">
                          <b className="mono" title={model.model}>{model.model}</b>
                          <em>
                            {model.channelLabel}
                            {model.enabled === false && <span className="tag" style={{ marginLeft: 6, fontStyle: 'normal' }}>未启用</span>}
                            {model.quality ? ` · ${model.quality.tier} 档` : ''}
                            {model.tools ? ' · tools' : ''}{model.reasoning ? ' · reasoning' : ''}{model.vision ? ' · vision' : ''}
                          </em>
                        </span>
                      </div>
                      <span><span className={`badge ${statusToneClass}`}>{statusLabel}</span></span>
                      <span className="num model-metric">{latency ? `${latency} ms` : '—'}</span>
                      <span className="num model-metric">{model.pingMs != null ? `${model.pingMs} ms` : '—'}</span>
                      <span className={`num model-metric availability ${availability != null && availability >= 0.9 ? 'good' : ''}`}>
                        {availability != null ? `${(availability * 100).toFixed(2)}%` : '—'}
                      </span>
                      <HistoryBars model={model} />
                      <span className="model-time" title={health?.lastCheckedAt ? new Date(health.lastCheckedAt).toLocaleString('zh-CN') : undefined}>
                        {health?.lastCheckedAt ? timeAgo(health.lastCheckedAt) : '尚未检测'}
                      </span>
                      <span className={`model-chevron ${expanded ? 'open' : ''}`} aria-hidden="true">›</span>
                    </button>
                    {expanded && (
                      <div className="model-row-detail" id={detailId}>
                        <div className="model-detail-grid">
                          <div>
                            <span className="detail-label">质量</span>
                            <QualityBadge model={model} />
                          </div>
                          <div>
                            <span className="detail-label">最近状态</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                              <span className={`badge ${healthTone(state)}`}>{HEALTH_TEXT[state] ?? state}</span>
                              <HealthDots model={model} />
                            </div>
                          </div>
                          <div>
                            <span className="detail-label">剩余 / 今日用量</span>
                            <div className="quota-cell">
                              {model.quota?.estimatedRemaining != null ? (
                                <><b className="num mint">{tokens(model.quota.estimatedRemaining)}</b><span> tokens 估算剩余</span></>
                              ) : model.channel === 'kilo' ? (
                                <><b className="num">{quotaByChannel.get('kilo')?.hourRemaining ?? '—'}</b><span> 次/小时（全池共享）</span></>
                              ) : model.channel === 'openrouter' ? (
                                <span>共享 50/1000 次/日</span>
                              ) : (
                                <span>余额未知</span>
                              )}
                            </div>
                            <div className="detail-sub">
                              今日 {tokens(model.quota?.todayTokens ?? insights.windows.byModel[model.key]?.todayTokens ?? 0)} tok
                              {' · '}{insights.windows.byModel[model.key]?.todayRequests ?? 0} 次
                            </div>
                          </div>
                          <div>
                            <span className="detail-label">上下文 / 输出</span>
                            <div className="num detail-value">
                              {model.context ? tokens(model.context) : '—'} / {model.maxOutput ? tokens(model.maxOutput) : '—'}
                            </div>
                          </div>
                          <div>
                            <span className="detail-label">路由评价</span>
                            <Stars value={snapshot.router.ratings[model.key] ?? 0} onChange={(stars) => void rate(model.key, stars)} />
                          </div>
                          <div className="model-detail-actions">
                            <button type="button" className="btn ghost small" onClick={() => void runModelProbe(model.key)}>体检</button>
                            <button
                              className={`btn ${selected === model.key ? 'primary' : 'ghost'} small`}
                              disabled={model.enabled === false}
                              title={model.enabled === false ? '该渠道未启用：先在下方渠道卡片打开开关，再回来试跑' : undefined}
                              onClick={() => {
                                setSelected(model.key)
                                document.getElementById('try-model')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                              }}
                            >
                              {selected === model.key ? '已选' : '试它'}
                            </button>
                          </div>
                        </div>
                        {model.quality?.reasons?.length ? (
                          <div className="detail-sub">质量依据：{model.quality.reasons.join('；')}</div>
                        ) : null}
                        {message && (
                          <div className={`model-error ${state === 'ok' ? 'ok' : ''}`} style={{ maxWidth: '100%' }} title={message} role="status" aria-live="polite">
                            {message}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
                </div>
              ))}
            </div>
          )}
          {catalog.warnings.length > 0 && (
            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--line)' }}>
              {catalog.warnings.map((warning) => (
                <div key={warning.channel + warning.message} style={{ fontSize: 11.5, color: 'var(--amber)', lineHeight: 1.8 }}>
                  · {warning.message}
                </div>
              ))}
            </div>
          )}
          <div className="method-note">
            健康状态来自真实最小对话，不只是 GET /models。HTTP 200 但只返回推理、没有可见内容时标为“只有推理”；
            强制 tools 的专用模型需要工具参数，普通文本体检失败不代表清单不可用。
            近 7 天可用率与 60 次记录取自本机健康账本，端点 PING 为最近一次拉取模型清单的耗时。
            今日剩余用官方日上限减去本机账本估算，可能遗漏其他调用方或上游计量差异；以平台控制台为准。
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="渠道、额度规则与配置" extra={<span className="badge mint">密钥只存本机 · 0600</span>} />
        <div className="panel-body channel-grid">
          {snapshot.channels.map((channel) => {
            const quota = quotaByChannel.get(channel.id)
            return (
              <div className="channel-card" key={channel.id}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12.5, color: 'var(--text-soft)' }}>{channel.label}</span>
                    <span className="tag">{kindLabel(channel)}</span>
                    {channel.experimental && <span className="badge amber">实验</span>}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={channel.enabled}
                    className={`switch ${channel.enabled ? 'on' : ''}`}
                    aria-label={`${channel.enabled ? '关闭' : '启用'} ${channel.label}`}
                    onClick={() => void saveChannel(channel.id, { enabled: !channel.enabled }).then(() => refreshCatalog(true))}
                  />
                </div>
                <div style={{ fontSize: 10.8, color: 'var(--muted)', marginTop: 6, lineHeight: 1.75 }}>{channel.freeMode}</div>
                <div style={{ fontSize: 10.5, color: 'var(--dim)', marginTop: 5, lineHeight: 1.7 }}>{quota?.note || channel.limits}</div>
                {channel.needsKey && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <input
                      className="input"
                      type="password"
                      name={`apikey-${channel.id}`}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label={`${channel.label} 的 API Key`}
                      placeholder={channel.hasKey ? `已保存 ${channel.keyHint}，输入新值覆盖…` : '粘贴 API Key…'}
                      value={channelKeys[channel.id] ?? ''}
                      onChange={(event) => setChannelKeys((current) => ({ ...current, [channel.id]: event.target.value }))}
                    />
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={() => {
                        void saveChannel(channel.id, { apiKey: channelKeys[channel.id] ?? '' }).then(() => {
                          setChannelKeys((current) => ({ ...current, [channel.id]: '' }))
                          return refreshCatalog(true)
                        })
                      }}
                    >
                      保存
                    </button>
                  </div>
                )}
                {(channel.editableBaseUrl || channel.wire === 'anon') && (
                  <input
                    className="input"
                    style={{ marginTop: 7 }}
                    key={channel.baseUrl}
                    name={`baseurl-${channel.id}`}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={`${channel.label} 的接口地址 Base URL`}
                    defaultValue={channel.baseUrl}
                    placeholder={channel.baseUrl || 'https://…/v1'}
                    onBlur={(event) => {
                      const value = event.target.value.trim()
                      if (value !== channel.baseUrl) void saveChannel(channel.id, { baseUrl: value }).then(() => refreshCatalog(true))
                    }}
                  />
                )}
                {channel.requiresContract && (
                  <div className="contract-line">
                    <span className={`badge ${snapshot.contract.ready ? 'mint' : 'amber'}`}>
                      {snapshot.contract.ready ? `契约 ${snapshot.contract.toolCount} 工具` : '未导入契约'}
                    </span>
                    <button
                      type="button"
                      className="btn ghost small"
                      onClick={async () => {
                        if (!api) return
                        const result = await api.importContract()
                        if (!result.canceled && !result.error) {
                          setProbe((current) => ({ ...current, [channel.id]: `契约已导入：${result.contract?.toolCount ?? 0} 个工具` }))
                          await reload()
                        } else if (result.error) {
                          setProbe((current) => ({ ...current, [channel.id]: result.error || '' }))
                        }
                      }}
                    >
                      导入契约
                    </button>
                    {snapshot.contract.ready && (
                      <button type="button" className="btn ghost small" onClick={() => void api.clearContract().then(reload)}>清除</button>
                    )}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, gap: 8 }}>
                  <span className={`badge ${statusTone(channel.status)}`}>
                    {statusText[channel.status] ?? channel.status} · {channel.modelCount} 个
                  </span>
                  <button type="button" className="btn ghost small" onClick={() => void runProbe(channel.id)}>测清单</button>
                </div>
                {(probe[channel.id] || channel.lastError) && (
                  <div className="channel-error" role="status" aria-live="polite">{probe[channel.id] || channel.lastError}</div>
                )}
                <div className="channel-links">
                  {channel.homepage && <a href={channel.homepage} target="_blank" rel="noreferrer">官网</a>}
                  {channel.docs && <a href={channel.docs} target="_blank" rel="noreferrer">额度/限流文档</a>}
                  <span title={channel.caveat}>隐私：{channel.caveat}</span>
                </div>
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel>
        <div id="try-model" />
        <PanelHead
          title="试跑"
          extra={
            <select className="select" aria-label="选择试跑模型" value={selected} onChange={(event) => setSelected(event.target.value)}>
              <option value={snapshot.router.alias}>{snapshot.router.alias}（自动路由）</option>
              {realModels.filter((model) => model.enabled !== false).map((model) => (
                <option key={model.key} value={model.key}>{model.model}</option>
              ))}
            </select>
          }
        />
        <div className="panel-body">
          <div style={{ display: 'grid', gap: 10 }}>
            <textarea
              className="input"
              aria-label="试跑提示词"
              placeholder="输入要发送给模型的提示词…"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                  event.preventDefault()
                  void send()
                }
              }}
            />
            <div className="chat-foot">
              <span className="chat-hint">⌘/Ctrl + Enter 发送 · 请求由主进程直连上游，不经过本应用的服务器。</span>
              <button type="button" className="btn primary small" disabled={!selected || busy === 'chat' || !prompt.trim()} onClick={() => void send()}>
                {busy === 'chat' ? '请求中…' : '发送'}
              </button>
            </div>

            {(thinking || busy === 'chat') && (
              <div className={`think-box ${busy === 'chat' && !answer ? 'live' : ''}`}>
                <button
                  type="button"
                  className="think-head"
                  aria-expanded={showThinking}
                  aria-controls="think-body"
                  onClick={() => setShowThinking((open) => !open)}
                >
                  <span>{busy === 'chat' && !answer ? '思考中…' : '思考过程'}</span>
                  <span style={{ color: 'var(--dim)' }}>{showThinking ? '收起' : '展开'}</span>
                </button>
                {showThinking && <div className="think-body" id="think-body">{thinking || '…'}</div>}
              </div>
            )}

            <div
              className={`chat-out ${busy === 'chat' ? 'streaming' : ''}`}
              aria-live="polite"
              aria-busy={busy === 'chat'}
            >
              {answer || (error || busy === 'chat' ? '' : '回答会实时出现在这里。')}
            </div>

            {error && <div style={{ fontSize: 12, color: 'var(--amber)', lineHeight: 1.8 }} role="alert">{error}</div>}
            {(meta || answer) && (
              <div className="chat-foot">
                <div className="answer-meta" style={{ marginTop: 0 }}>
                  {meta && (
                    <>
                      <span>回答来自 <b>{meta.model}</b></span>
                      <span>渠道 <b>{meta.channel}</b></span>
                      <span className="num">{meta.usage}</span>
                      <span className="num" style={{ color: 'var(--dim)' }}>{(meta.ms / 1000).toFixed(2)}s</span>
                    </>
                  )}
                </div>
                {answer && busy !== 'chat' && (
                  <button type="button" className="btn ghost small" onClick={() => void copy(answer, 'answer')}>
                    {copied === 'answer' ? '已复制' : '复制回答'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </Panel>

      <div className="split">
        <Panel>
          <PanelHead title="按渠道记账" extra={<span className="badge grey">本机账本</span>} />
          <div className="panel-body">
            {channelTotals.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>还没有请求记录。</div>
            ) : (
              channelTotals.map((row) => (
                <BarRow key={row.id} label={row.id} value={row.total} max={channelMax} suffix={tokens(row.total)} />
              ))
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHead
            title="最近请求"
            extra={
              <button
                type="button"
                className={`btn ${confirmReset ? 'danger' : 'ghost'} small`}
                title="清空本机用量账本，操作不可恢复"
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true)
                    return
                  }
                  setConfirmReset(false)
                  void api.resetUsage().then(setUsage)
                }}
              >
                {confirmReset ? '确认清空？' : '清空'}
              </button>
            }
          />
          <div className="panel-body" style={{ paddingTop: 4 }}>
            {usage.recent.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '10px 0' }}>暂无记录</div>
            ) : (
              usage.recent.slice(0, 7).map((row) => (
                <div key={`${row.at}-${row.model}`} className="kv">
                  <dt style={{ fontSize: 11.5 }}>
                    {new Date(row.at).toLocaleTimeString('zh-CN', { hour12: false })} · {row.channel}
                    <div style={{ color: 'var(--dim)', fontSize: 10.5 }}>{row.model}{row.keyLabel ? ` · ${row.keyLabel}` : ''}</div>
                  </dt>
                  <dd style={{ textAlign: 'right', fontSize: 11 }}>
                    <span className={row.ok ? 'mint' : 'danger'}>
                      {row.ok ? `${tokens(row.input + row.output)} tok` : '失败'}
                    </span>
                    {row.estimated && <span style={{ color: 'var(--dim)' }}> · 估</span>}
                    <div style={{ color: 'var(--dim)', fontSize: 10.5 }}>{row.latencyMs}ms</div>
                  </dd>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>

      <Modal
        open={aliasOpen}
        title="通用模型名设置"
        onClose={() => setAliasOpen(false)}
        footer={
          <>
            <button type="button" className="btn ghost small" onClick={() => setAliasOpen(false)}>取消</button>
            <button type="button" className="btn primary small" onClick={() => void saveAlias()}>保存</button>
          </>
        }
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>调用方填写的模型名</span>
            <input
              className="input"
              name="router-alias"
              autoComplete="off"
              spellCheck={false}
              placeholder="例如 my-free-model…"
              value={aliasDraft}
              onChange={(event) => {
                setAliasDraft(event.target.value)
                if (aliasError) setAliasError('')
              }}
            />
          </label>
          <p style={{ margin: 0, fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.85 }}>
            请求里写这个名字时，服务端会按「你的星级评价 → 模型能力预设 → 上下文长度」排序，
            依次尝试候选模型；某个模型额度用光或报错就冷却一段时间，自动切到下一个。
          </p>
          {aliasError && <div style={{ fontSize: 11.5, color: 'var(--amber)' }} role="alert">{aliasError}</div>}
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 8 }}>
              参与自动切换的模型（{routerSelected.length}/{realModels.length}）
            </div>
            <div className="pick-list">
              {realModels.map((model) => {
                const checked = routerSelected.includes(model.key)
                return (
                  <label key={model.key} className="pick-item">
                    <input type="checkbox" checked={checked} onChange={() => void toggleRouterModel(model.key)} />
                    <span className="mono" style={{ fontSize: 11.5 }}>{model.model}</span>
                    <span style={{ fontSize: 10.5, color: 'var(--dim)' }}>{model.channelLabel}</span>
                  </label>
                )
              })}
            </div>
          </div>
        </div>
      </Modal>
      <span className="sr-only" role="status" aria-live="polite">{copied ? '已复制到剪贴板' : ''}</span>
    </div>
  )
}
