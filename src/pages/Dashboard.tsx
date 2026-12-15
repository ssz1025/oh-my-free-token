import { Link } from 'react-router-dom'
import { Panel, PanelHead, Progress, Ring, Stat } from '../components/ui'
import { plan, settlements, shares, usageLog } from '../mock/data'
import { money, num, pct, tokens } from '../lib/format'
import { useStore } from '../lib/store'

export default function Dashboard() {
  const { heldShares, monthlyQuota } = useStore()
  const usedRatio = Math.min(1, shares.usedThisMonth / monthlyQuota)
  const remainQuota = monthlyQuota - shares.usedThisMonth
  const heldValue = heldShares * plan.pricePerShare

  const chartData = [...settlements].reverse()
  const chartMax = Math.max(...chartData.map((s) => s.used)) * 1.15

  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <div className="kicker">我的份额</div>
          <h1 className="title" style={{ marginTop: 10 }}>你好，SZ</h1>
          <p className="desc" style={{ marginTop: 8 }}>
            持有 {heldShares} 份 · 加入于 {shares.joinedAt} · 已持有 {shares.daysHeld} 天
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link className="btn ghost" to="/plan">查看方案</Link>
          <Link className="btn primary" to="/join">加份</Link>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="持有份额" value={num(heldShares)} unit="份" tone="mint" foot={`当前市值 ${money(heldValue)}`} />
        <Stat label="本月 token 额度" value={tokens(monthlyQuota)} unit="tokens" tone="violet" foot={`${heldShares} 份 × 620 万`} />
        <Stat label="本月已用" value={tokens(shares.usedThisMonth)} unit="tokens" foot={`使用率 ${pct(usedRatio)} · 剩余 ${tokens(remainQuota)}`} />
        <Stat label="累计出租分成" value={money(shares.cumulativeIncome, 1)} tone="amber" foot="6 期结算 · 全部已发放" />
      </div>

      <div className="split">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHead title="本月额度使用" extra={<span className="badge mint">2026-12 结算中</span>} />
            <div className="panel-body" style={{ display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
              <div style={{ display: 'grid', placeItems: 'center' }}>
                <Ring
                  value={usedRatio}
                  size={148}
                  label={pct(usedRatio, 0)}
                  sub={`${tokens(shares.usedThisMonth)} / ${tokens(monthlyQuota)}`}
                  color="var(--violet)"
                />
              </div>
              <div style={{ flex: 1, minWidth: 240, display: 'grid', gap: 14 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <span className="dim">剩余额度</span>
                    <span className="num mint">{tokens(remainQuota)} tokens</span>
                  </div>
                  <Progress value={1 - usedRatio} thin />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <span className="dim">滚存额度（上月结余）</span>
                    <span className="num">{num(shares.tokenBalance)} tokens</span>
                  </div>
                  <Progress value={0.62} thin />
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.9 }}>
                  额度每月 1 日 00:00 重置，未使用部分可滚存 1 个月；滚存额度优先消耗。
                </div>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHead title="近 6 个月 token 消耗" extra={<span className="badge grey">单位 万 tokens</span>} />
            <div className="panel-body">
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 170, padding: '6px 4px 0' }}>
                {chartData.map((s) => {
                  const h = (s.used / chartMax) * 100
                  return (
                    <div key={s.month} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, height: '100%', justifyContent: 'flex-end' }}>
                      <div className="num" style={{ fontSize: 10, color: 'var(--muted)' }}>{Math.round(s.used / 10000)}</div>
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 46,
                          height: `${h}%`,
                          borderRadius: '6px 6px 2px 2px',
                          background: 'linear-gradient(180deg, rgba(70,224,176,0.85), rgba(70,224,176,0.18))',
                          boxShadow: '0 0 18px rgba(70,224,176,0.15)',
                          transition: 'height .8s cubic-bezier(.2,.8,.2,1)',
                        }}
                      />
                      <div style={{ fontSize: 10.5, color: 'var(--dim)' }}>{s.month.slice(5)} 月</div>
                    </div>
                  )
                })}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHead title="最近调用记录" extra={<span className="badge grey">按 token 降序</span>} />
            <table className="data">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>模型</th>
                  <th>任务</th>
                  <th style={{ textAlign: 'right' }}>消耗 tokens</th>
                </tr>
              </thead>
              <tbody>
                {usageLog.map((u) => (
                  <tr key={u.time + u.task}>
                    <td style={{ color: 'var(--dim)', fontSize: 12 }}>{u.time}</td>
                    <td className="num" style={{ fontSize: 12, color: '#dde4ef' }}>{u.model}</td>
                    <td style={{ fontSize: 12, color: 'var(--muted)' }}>{u.task}</td>
                    <td className="num" style={{ textAlign: 'right' }}>{u.tokens}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>

        <div style={{ display: 'grid', gap: 14 }}>
          <Panel>
            <PanelHead title="结算流水" extra={<span className="badge mint">每月 5 日</span>} />
            <div className="panel-body" style={{ paddingTop: 6 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>月份</th>
                    <th style={{ textAlign: 'right' }}>已用 tokens</th>
                    <th style={{ textAlign: 'right' }}>出租分成</th>
                  </tr>
                </thead>
                <tbody>
                  {settlements.map((s) => (
                    <tr key={s.month}>
                      <td className="num" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{s.month.slice(5)} 月</td>
                      <td className="num" style={{ textAlign: 'right', fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{tokens(s.used)}</td>
                      <td className="num" style={{ textAlign: 'right', fontSize: 12, color: 'var(--violet)', whiteSpace: 'nowrap' }}>{money(s.rentShare, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ marginTop: 10, fontSize: 10.5, color: 'var(--dim)' }}>6 期结算均已发放 · 每月 5 日 T+0 到账</div>
            </div>
          </Panel>

          <Panel>
            <PanelHead title="权益状态" />
            <div className="panel-body" style={{ paddingTop: 8 }}>
              <div className="kv"><dt>优先队列</dt><dd className="mint">已启用</dd></div>
              <div className="kv"><dt>本月滚存</dt><dd>1 次可用</dd></div>
              <div className="kv"><dt>转让窗口</dt><dd className="mint">已解锁</dd></div>
              <div className="kv"><dt>API Key</dt><dd>pt-****-8f2c</dd></div>
              <div className="kv"><dt>硬件净值</dt><dd>{money(plan.pricePerShare * 0.83 * heldShares)}</dd></div>
              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                <button className="btn ghost small" style={{ flex: 1 }}>导出凭证</button>
                <button className="btn ghost small" style={{ flex: 1 }}>申请转让</button>
              </div>
              <div style={{ marginTop: 10, fontSize: 10.5, color: 'var(--dim)', lineHeight: 1.7 }}>
                转让手续费 2%，撮合成功后 T+1 到账。
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}
