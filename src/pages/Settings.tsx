import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel, PanelHead } from '../components/ui'
import { bridge, tokens, unavailable, type Snapshot, type UsageSummary } from '../lib/freeModel'

const EMPTY_BUCKET = { input: 0, output: 0, cached: 0, requests: 0, failed: 0, estimated: 0 }
const EMPTY_USAGE: UsageSummary = {
  totals: EMPTY_BUCKET,
  today: EMPTY_BUCKET,
  byChannel: {},
  byKey: {},
  series: [],
  recent: [],
}

const DAY = 86_400_000
const EXPIRY_OPTIONS = [
  { value: 0, label: '永久' },
  { value: 7, label: '7 天' },
  { value: 30, label: '30 天' },
  { value: 90, label: '90 天' },
  { value: 365, label: '365 天' },
]

function maskKey(key: string) {
  if (!key) return '—'
  return key.length > 14 ? `${key.slice(0, 10)}••••${key.slice(-4)}` : key
}

function fmtDate(ts: number) {
  const date = new Date(ts)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export default function Settings() {
  const api = useMemo(() => bridge(), [])
  const [snapshot, setSnapshot] = useState<Snapshot>(unavailable)
  const [usage, setUsage] = useState<UsageSummary>(EMPTY_USAGE)
  const [label, setLabel] = useState('')
  const [expiryDays, setExpiryDays] = useState(0)
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const reload = useCallback(async () => {
    if (!api) return
    const [nextSnapshot, nextUsage] = await Promise.all([api.snapshot(), api.usage()])
    setSnapshot(nextSnapshot)
    setUsage(nextUsage)
  }, [api])

  useEffect(() => {
    void reload()
  }, [reload])

  const copy = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(tag)
      setTimeout(() => setCopied(''), 1500)
    } catch {
      setError('剪贴板不可用，请手动选中复制')
    }
  }

  const create = async () => {
    if (!api) return
    setBusy('create')
    try {
      const expiresAt = expiryDays > 0 ? Date.now() + expiryDays * DAY : 0
      setSnapshot(await api.createKey(label.trim(), expiresAt))
      setLabel('')
      setError('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy('')
    }
  }

  const setExpiry = async (id: string, days: number) => {
    if (!api) return
    const expiresAt = days > 0 ? Date.now() + days * DAY : 0
    setSnapshot(await api.setKeyExpiry(id, expiresAt))
  }

  const rotate = async (id: string) => {
    if (!api) return
    setSnapshot(await api.rotateKey(id))
  }

  const remove = async (id: string) => {
    if (!api) return
    try {
      setSnapshot(await api.deleteKey(id))
      setError('')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const baseUrl = snapshot.gatewayRuntime.url || snapshot.gateway.url || `http://127.0.0.1:${snapshot.gateway.port}/v1`
  const now = Date.now()

  if (!api) {
    return (
      <div className="page">
        <Panel>
          <PanelHead title="设置" extra={<span className="badge amber">未连接主进程</span>} />
          <div className="panel-body">
            <p className="desc" style={{ margin: 0 }}>密钥由主进程保管，只能在桌面应用里管理。</p>
          </div>
        </Panel>
      </div>
    )
  }

  return (
    <div className="page">
      <div>
        <div className="kicker">设置</div>
        <h1 className="title" style={{ marginTop: 10 }}>密钥与过期时间</h1>
        <p className="desc" style={{ marginTop: 8, maxWidth: 760 }}>
          本地网关的每一把密钥对应一个调用方。到期后该密钥立即失效并返回 401，
          需要重新发放或改成永久；至少保留一把，否则网关开着也没人能用。
        </p>
      </div>

      <Panel>
        <PanelHead
          title="网关密钥"
          extra={<span className={`badge ${snapshot.gatewayRuntime.running ? 'mint' : 'grey'}`}>{snapshot.gatewayRuntime.running ? '网关运行中' : '网关已关闭'}</span>}
        />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <div className="key-create" style={{ borderRadius: 10, border: '1px solid var(--line)', marginBottom: 12 }}>
            <input
              className="input"
              placeholder="标识，例如 codex-cli / 手机端 / 同事小王"
              value={label}
              onChange={(event) => {
                setLabel(event.target.value)
                setError('')
              }}
            />
            <select className="select" value={expiryDays} onChange={(event) => setExpiryDays(Number(event.target.value))}>
              {EXPIRY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>有效期 {option.label}</option>
              ))}
            </select>
            <button className="btn primary small" disabled={busy === 'create'} onClick={() => void create()}>
              新建密钥
            </button>
          </div>

          <table className="data">
            <thead>
              <tr>
                <th style={{ paddingLeft: 0 }}>标识</th>
                <th>密钥</th>
                <th>创建</th>
                <th>过期</th>
                <th>累计 tokens</th>
                <th style={{ textAlign: 'right', paddingRight: 0 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.gateway.keys.map((entry) => {
                const expired = entry.expiresAt > 0 && entry.expiresAt <= now
                const left = entry.expiresAt > 0 ? Math.ceil((entry.expiresAt - now) / DAY) : 0
                const bucket = usage.byKey[entry.id]
                const total = bucket ? bucket.input + bucket.output : 0
                return (
                  <tr key={entry.id}>
                    <td style={{ paddingLeft: 0 }}>
                      <div style={{ fontSize: 12.5, color: '#e2e8f2' }}>{entry.label}</div>
                      <div className="mono" style={{ fontSize: 10, color: 'var(--dim)' }}>{entry.id.slice(0, 8)}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <code className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>{maskKey(entry.key)}</code>
                        <button className="btn ghost small" onClick={() => void copy(entry.key, entry.id)}>
                          {copied === entry.id ? '已复制' : '复制'}
                        </button>
                      </div>
                    </td>
                    <td style={{ fontSize: 11.5, color: 'var(--muted)' }}>{fmtDate(entry.createdAt)}</td>
                    <td>
                      <div style={{ display: 'grid', gap: 4 }}>
                        <span className={`badge ${expired ? 'danger' : entry.expiresAt > 0 && left <= 3 ? 'amber' : 'grey'}`}>
                          {entry.expiresAt === 0 ? '永久' : expired ? '已过期' : `${fmtDate(entry.expiresAt)} · 剩 ${left} 天`}
                        </span>
                        <select
                          className="select"
                          style={{ height: 26, minWidth: 120 }}
                          value={0}
                          onChange={(event) => {
                            const days = Number(event.target.value)
                            if (days !== 0) void setExpiry(entry.id, days)
                          }}
                        >
                          <option value={0}>{entry.expiresAt === 0 ? '设置为…' : '续期…'}</option>
                          {EXPIRY_OPTIONS.filter((option) => option.value > 0).map((option) => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                          <option value={-1}>改为永久</option>
                        </select>
                      </div>
                    </td>
                    <td className="num" style={{ fontSize: 12, color: total > 0 ? 'var(--mint)' : 'var(--dim)' }}>
                      {tokens(total)}
                      {bucket ? <div style={{ fontSize: 10, color: 'var(--dim)' }}>{bucket.requests} 次</div> : null}
                    </td>
                    <td style={{ textAlign: 'right', paddingRight: 0 }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button className="btn ghost small" onClick={() => void rotate(entry.id)}>换一把</button>
                        <button className="btn ghost small" onClick={() => void remove(entry.id)}>删除</button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {snapshot.gateway.keys.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--dim)', padding: '10px 0' }}>
              还没有密钥。开启网关时会自动生成一把，也可以在上面新建。
            </div>
          )}
          {error && <div style={{ fontSize: 11.5, color: 'var(--amber)', marginTop: 10 }}>{error}</div>}
        </div>
      </Panel>

      <Panel>
        <PanelHead title="网关地址" extra={<Link className="btn ghost small" to="/free">返回免费模型</Link>} />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <div className="copy-field">
            <div className="copy-label">API Base URL</div>
            <div className="copy-row">
              <code className="copy-value">{baseUrl}</code>
              <button className="btn ghost small" onClick={() => void copy(baseUrl, 'url')}>
                {copied === 'url' ? '已复制' : '复制'}
              </button>
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 10, lineHeight: 1.85 }}>
            密钥只存在本机配置文件里（0600），过期判断在网关侧完成：到期后即使密钥字符串正确也会返回 401，
            并提示具体是哪一把过期了。换一把会立即替换该标识的密钥，旧值马上失效。
          </div>
        </div>
      </Panel>
    </div>
  )
}
