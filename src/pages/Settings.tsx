import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel, PanelHead } from '../components/ui'
import { bridge, tokens, unavailable, type Snapshot, type UsageSummary } from '../lib/freeModel'
import { useTheme } from '../lib/theme'

const EMPTY_BUCKET = { input: 0, output: 0, cached: 0, requests: 0, failed: 0, estimated: 0 }
const EMPTY_USAGE: UsageSummary = {
  totals: EMPTY_BUCKET,
  today: EMPTY_BUCKET,
  byChannel: {},
  byKey: {},
  series: [],
  recent: [],
}

const VERSION = 'v1.0.0'

export default function Settings() {
  const api = useMemo(() => bridge(), [])
  const { theme, toggle } = useTheme()
  const [snapshot, setSnapshot] = useState<Snapshot>(unavailable)
  const [usage, setUsage] = useState<UsageSummary>(EMPTY_USAGE)
  const [copied, setCopied] = useState('')
  const [note, setNote] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  const reload = useCallback(async () => {
    if (!api) return
    const [nextSnapshot, nextUsage] = await Promise.all([api.snapshot(), api.usage()])
    setSnapshot(nextSnapshot)
    setUsage(nextUsage)
  }, [api])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!confirmReset) return undefined
    const timer = setTimeout(() => setConfirmReset(false), 5000)
    return () => clearTimeout(timer)
  }, [confirmReset])

  const copy = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(tag)
      setTimeout(() => setCopied(''), 1500)
    } catch {
      setNote('剪贴板不可用，请手动选中复制')
    }
  }

  const resetUsage = async () => {
    if (!api) return
    setConfirmReset(false)
    setUsage(await api.resetUsage())
    setNote('本机用量账本已清空，上游额度不受影响。')
  }

  const settingsFile = snapshot.settingsFile || 'userData/free-model/free-model.json'
  const usageFile = snapshot.usageFile || 'userData/free-model/free-usage.json'
  const usedTokens = usage.totals.input + usage.totals.output
  const totalRequests = usage.totals.requests

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="kicker">设置</div>
          <h1 className="title" style={{ marginTop: 10 }}>本机偏好与数据</h1>
          <p className="desc" style={{ marginTop: 8, maxWidth: 760 }}>
            外观、本机文件位置与用量账本都在这里管理。所有设置只作用于这台机器，
            不会上传，也不影响上游渠道的免费额度规则。
          </p>
        </div>
        <span className={`badge ${api ? 'mint' : 'amber'}`}>{api ? '本机主进程已连接' : '未连接主进程'}</span>
      </div>

      <Panel>
        <PanelHead
          title="外观主题"
          extra={<span className={`badge ${theme === 'dark' ? 'violet' : 'mint'}`}>{theme === 'dark' ? '暗色' : '亮色'}</span>}
        />
        <div className="panel-body" style={{ paddingTop: 10 }}>
          <p className="desc" style={{ margin: '0 0 12px', maxWidth: 760 }}>
            切换后立即生效，并记住到本机。系统开启「减少动态效果」时不播放过渡动画。
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`btn small ${theme === 'light' ? 'primary' : 'ghost'}`}
              aria-pressed={theme === 'light'}
              onClick={() => {
                if (theme !== 'light') toggle()
              }}
            >
              亮色
            </button>
            <button
              type="button"
              className={`btn small ${theme === 'dark' ? 'primary' : 'ghost'}`}
              aria-pressed={theme === 'dark'}
              onClick={() => {
                if (theme !== 'dark') toggle()
              }}
            >
              暗色
            </button>
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="通用模型名" extra={<span className="badge mint">{snapshot.router.alias}</span>} />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <div className="kv">
            <dt>当前名称</dt>
            <dd>{snapshot.router.alias}</dd>
          </div>
          <div className="kv">
            <dt>参与自动切换</dt>
            <dd>{snapshot.router.models.length > 0 ? `${snapshot.router.models.length} 个模型` : '全部免费模型'}</dd>
          </div>
          <p className="desc" style={{ margin: '10px 0 12px', maxWidth: 780 }}>
            调用方在请求里写这个模型名时，本机从可用免费模型里自动挑选并按顺序尝试，
            不需要逐个指定渠道与模型。名称与候选范围在免费模型页调整。
          </p>
          <Link className="btn ghost small" to="/">去免费模型页调整</Link>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="本机文件" extra={<span className="badge grey">只存本机</span>} />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <div className="copy-field">
            <div className="copy-label">渠道与密钥配置</div>
            <div className="copy-row">
              <code className="copy-value">{settingsFile}</code>
              <button className="btn ghost small" onClick={() => void copy(settingsFile, 'settings')}>
                {copied === 'settings' ? '已复制' : '复制'}
              </button>
            </div>
          </div>
          <div className="copy-field" style={{ marginTop: 10 }}>
            <div className="copy-label">用量账本</div>
            <div className="copy-row">
              <code className="copy-value">{usageFile}</code>
              <button className="btn ghost small" onClick={() => void copy(usageFile, 'usage')}>
                {copied === 'usage' ? '已复制' : '复制'}
              </button>
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 10, lineHeight: 1.85 }}>
            配置文件以 0600 权限保存在应用数据目录，删除后渠道开关与已填密钥会一并丢失；
            用量账本只用于本机统计，可以随时清空。
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead
          title="用量账本"
          extra={<span className={`badge ${usedTokens > 0 ? 'mint' : 'grey'}`}>累计 {tokens(usedTokens)} tokens</span>}
        />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <div className="kv">
            <dt>累计请求</dt>
            <dd>{totalRequests} 次</dd>
          </div>
          <div className="kv">
            <dt>失败请求</dt>
            <dd>{usage.totals.failed} 次</dd>
          </div>
          <div className="kv">
            <dt>今日用量</dt>
            <dd>{tokens(usage.today.input + usage.today.output)} tokens</dd>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            {confirmReset ? (
              <>
                <button type="button" className="btn danger small" onClick={() => void resetUsage()}>确认清空</button>
                <button type="button" className="btn ghost small" onClick={() => setConfirmReset(false)}>取消</button>
              </>
            ) : (
              <button
                type="button"
                className="btn ghost small"
                disabled={!api}
                title={api ? '只清空本机统计，不影响上游额度' : '需在桌面应用中操作'}
                onClick={() => setConfirmReset(true)}
              >
                清空用量记录
              </button>
            )}
            <span style={{ fontSize: 11, color: 'var(--dim)' }}>清空动作不可撤销，但不会影响渠道配置与密钥。</span>
          </div>
          {note && (
            <div
              style={{ fontSize: 11.5, color: note.startsWith('剪贴板') ? 'var(--amber)' : 'var(--mint)', marginTop: 10 }}
              role="status"
              aria-live="polite"
            >
              {note}
            </div>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHead title="支持项目" extra={<span className="badge mint">支持一下</span>} />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <p className="desc" style={{ margin: '0 0 12px', maxWidth: 780 }}>
            如果这个本机网关帮你省下了调用成本，可以通过爱发电、GitHub Sponsors、微信或支付宝随缘支持，
            让免费模型的额度维持得更久。支持不影响免费额度与自动切换。
          </p>
          <Link className="btn ghost small" to="/donate">去支持一下</Link>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="关于" extra={<span className="badge grey">{VERSION}</span>} />
        <div className="panel-body" style={{ paddingTop: 12 }}>
          <div className="kv">
            <dt>项目名称</dt>
            <dd>oh-my-free-token</dd>
          </div>
          <div className="kv">
            <dt>运行方式</dt>
            <dd>桌面应用 · 仅本机</dd>
          </div>
          <div className="kv">
            <dt>网关监听</dt>
            <dd>
              {snapshot.gatewayRuntime.url || (snapshot.gateway.port ? `http://127.0.0.1:${snapshot.gateway.port}/v1` : '未连接主进程')}
            </dd>
          </div>
          <p className="desc" style={{ margin: '10px 0 0', maxWidth: 780 }}>
            把各家免费模型渠道汇聚成本机一个 OpenAI 兼容入口，附带模型体检、额度估算与本机用量账本。
            免费额度由上游单方面提供，本应用不生产模型、不托管回答，也不替上游做任何承诺。
          </p>
        </div>
      </Panel>
    </div>
  )
}
