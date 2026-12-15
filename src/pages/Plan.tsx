import { Link } from 'react-router-dom'
import { Panel, PanelHead, Stat } from '../components/ui'
import { benefits, plan, rentPlan } from '../mock/data'
import { money, num, pct, tokens } from '../lib/format'

const tokenValuePerMillion = 8
const rentPerShare = (plan.monthlyRentGross * (1 - plan.commissionRate)) / plan.totalShares
const tokenValuePerShare = (plan.tokenPerShare / 1_000_000) * tokenValuePerMillion
const monthlyPerShare = tokenValuePerShare + rentPerShare
const tiers = [1, 3, 5, 10, 20, 40]

export default function Plan() {
  return (
    <div className="page">
      <div>
        <div className="kicker">拼车方案与权益</div>
        <h1 className="title" style={{ marginTop: 10 }}>一份 {money(plan.pricePerShare)}，买下这台机器的 1/200</h1>
        <p className="desc" style={{ marginTop: 8, maxWidth: 700 }}>
          份额均分硬件所有权：token 额度按月发放，出租收益按月结算，硬件净值与流水全量公开。
          份额可以自用、可以转让，也可以只领分红不用 token。
        </p>
      </div>

      <div className="stat-grid">
        <Stat label="单份价格" value={money(plan.pricePerShare)} tone="mint" foot={`共 ${plan.totalShares} 份 · 单人上限 40 份`} />
        <Stat label="单份月 token 额度" value={tokens(plan.tokenPerShare)} unit="tokens" tone="violet" foot={`全部模型通用 · 可滚存 1 个月`} />
        <Stat label="单份出租分成" value={money(rentPerShare, 1)} tone="amber" foot={`月流水 ${money(plan.monthlyRentGross)} ÷ ${plan.totalShares} 份`} />
        <Stat label="静态回本周期" value={`${plan.paybackMonths}`} unit="个月" foot={`测算年化 ${pct(plan.annualized, 0)} · 不含硬件残值`} />
      </div>

      <Panel>
        <PanelHead title="不同份数的收益测算" extra={<span className="badge grey">按当前市场价 · 不含折旧</span>} />
        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead>
              <tr>
                <th>持有份数</th>
                <th>投入金额</th>
                <th>月 token 额度</th>
                <th>折合 API 市价</th>
                <th>月出租分成</th>
                <th>月度合计</th>
                <th>测算年化</th>
                <th>静态回本</th>
              </tr>
            </thead>
            <tbody>
              {tiers.map((n) => {
                const cost = n * plan.pricePerShare
                const monthly = monthlyPerShare * n
                return (
                  <tr key={n}>
                    <td className="num" style={{ color: 'var(--mint)' }}>{n} 份</td>
                    <td className="num">{money(cost)}</td>
                    <td className="num">{tokens(n * plan.tokenPerShare)}</td>
                    <td className="num">{money(tokenValuePerShare * n, 1)}</td>
                    <td className="num">{money(rentPerShare * n, 1)}</td>
                    <td className="num" style={{ color: '#eaf6f2' }}>{money(monthly, 1)}</td>
                    <td className="num violet">{pct((monthly * 12) / cost, 1)}</td>
                    <td className="num">{(cost / monthly).toFixed(1)} 个月</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '12px 20px 16px', fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.9 }}>
          token 按 ¥8 / 百万 tokens 的公有云均价折算。实际使用时无需折算，直接消耗额度；折算值仅用于计算收益。
        </div>
      </Panel>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) 380px' }}>
        <Panel>
          <PanelHead title="闲时出租算力方案" extra={<span className="badge violet">额外补贴</span>} />
          <div className="panel-body">
            <div className="grid-2" style={{ gap: 14 }}>
              <div style={{ border: '1px solid var(--line)', borderRadius: 11, padding: '13px 14px' }}>
                <div style={{ fontSize: 11, color: 'var(--dim)' }}>可出租时段</div>
                <div style={{ fontSize: 14, marginTop: 5 }}>每日 00:00 – 08:00</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>白天成员优先，夜间整机对外</div>
              </div>
              <div style={{ border: '1px solid var(--line)', borderRadius: 11, padding: '13px 14px' }}>
                <div style={{ fontSize: 11, color: 'var(--dim)' }}>打包单价</div>
                <div style={{ fontSize: 14, marginTop: 5 }} className="num">¥{rentPlan.pricePerHour} / 小时</div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>单卡 ¥{rentPlan.pricePerCard} / 小时</div>
              </div>
            </div>

            <div style={{ marginTop: 16, fontSize: 12.5, color: '#c4ccd9', lineHeight: 2 }}>
              <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 6 }}>月流水测算</div>
              <div className="num" style={{ fontSize: 12, color: 'var(--dim)', lineHeight: 2 }}>
                8 h × 30 d × ¥{rentPlan.pricePerHour}/h × {pct(rentPlan.fillRate, 0)}成交率 ≈ {money(plan.monthlyRentGross)}
                <br />
                扣除平台佣金 {pct(rentPlan.commission, 0)} 后 {money(plan.monthlyRentGross * (1 - rentPlan.commission))} 全部进入分配池
                <br />
                单份（1/{plan.totalShares}）= {money(rentPerShare, 1)} / 月
              </div>
            </div>

            <div style={{ marginTop: 16, padding: 13, borderRadius: 10, border: '1px solid rgba(138,124,255,0.22)', background: 'rgba(138,124,255,0.07)', fontSize: 11.5, color: '#cfc9ff', lineHeight: 1.9 }}>
              出租由平台统一对接实名企业客户（推理 API 转售、科研批量任务、渲染农场夜间档）。
              成员无需参与运营，也不承担客户违约风险。
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHead title="权益清单" extra={<span className="badge grey">全部份额适用</span>} />
          <div className="panel-body">
            {benefits.map((b) => (
              <div key={b.title} style={{ display: 'flex', gap: 10, padding: '9px 0', borderBottom: '1px solid rgba(255,255,255,0.045)' }}>
                <span className={`badge ${b.tone}`} style={{ flex: 'none', height: 18, marginTop: 2 }}>✓</span>
                <div>
                  <div style={{ fontSize: 12.5, color: '#dde4ef' }}>{b.title}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.7, marginTop: 2 }}>{b.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHead title="收益分配公式" extra={<span className="badge mint">每月 5 日结算</span>} />
        <div className="panel-body">
          <div
            className="num"
            style={{
              padding: '16px 18px',
              borderRadius: 11,
              border: '1px solid var(--line)',
              background: 'rgba(255,255,255,0.02)',
              fontSize: 12.5,
              lineHeight: 2.1,
              color: '#c9d2df',
            }}
          >
            <div><span className="violet">单份月收益</span> = ( 出租流水 × (1 − 15% 佣金) + 超额 token 外销收入 ) ÷ {plan.totalShares}</div>
            <div><span className="mint">单份 token 额度</span> = 月度 token 池 {num(plan.monthlyTokenPool / 100_000_000, 2)} 亿 ÷ {plan.totalShares} 份 = 620 万</div>
            <div><span className="amber">硬件净值</span> = 采购价 × (36 − 已使用月数) ÷ 36</div>
            <div><span className="dim">未使用额度</span> → 滚存 1 个月；<span className="dim">未达 ¥10 的收益</span> → 并入下月</div>
          </div>
        </div>
      </Panel>

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <Link className="btn ghost" to="/host">再看一眼硬件</Link>
        <Link className="btn primary" to="/join">去认购测算 →</Link>
      </div>
    </div>
  )
}
