import { Link } from 'react-router-dom'
import { AreaChart, Countdown, MiniGauge, Panel, PanelHead, Progress, Ring, Stat } from '../components/ui'
import { bidFeed, models, monthly, plan, rentPlan, timeline } from '../mock/data'
import { money, num, pct, tokens } from '../lib/format'
import { useStore } from '../lib/store'

export default function Overview() {
  const { fundedShares, remainingShares, raisedAmount, heldShares } = useStore()
  const progress = fundedShares / plan.totalShares
  const myTokenValue = (plan.tokenPerShare / 1_000_000) * 8
  const rentPerShare = (plan.monthlyRentGross * (1 - plan.commissionRate)) / plan.totalShares
  const myMonthly = (myTokenValue + rentPerShare) * heldShares

  return (
    <div className="page">
      <div className="hero">
        <div className="hero-main">
          <div className="kicker">{plan.round} · 正在众筹</div>
          <h1 className="title" style={{ marginTop: 12 }}>
            {plan.title}
          </h1>
          <p className="desc" style={{ marginTop: 10, maxWidth: 560 }}>
            200 人拼一台 192GB 显存推理主机，按份额共享全部预装模型的 token 额度；
            夜间闲置算力对外出租，收益 100% 按份额回流给持有者。
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            <span className="tag">8 × RTX 4090</span>
            <span className="tag">192 GB 显存</span>
            <span className="tag">{plan.totalModels} 个预装模型</span>
            <span className="tag">单份 {money(plan.pricePerShare)}</span>
            <span className="tag">静态回本 {plan.paybackMonths} 个月</span>
          </div>

          <div style={{ marginTop: 22 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 9 }}>
              <div>
                <span className="num" style={{ fontSize: 20, fontWeight: 620 }}>{money(raisedAmount)}</span>
                <span className="dim" style={{ fontSize: 12, marginLeft: 6 }}>/ 目标 {money(plan.totalBudget)}</span>
              </div>
              <div className="num mint" style={{ fontSize: 15 }}>{pct(progress)}</div>
            </div>
            <Progress value={progress} />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 9, fontSize: 11.5, color: 'var(--dim)' }}>
              <span className="num">
                已认购 {num(fundedShares)} / {plan.totalShares} 份
              </span>
              <span className="num">
                剩余 <b style={{ color: 'var(--amber)', fontWeight: 600 }}>{num(remainingShares)}</b> 份
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              marginTop: 22,
              paddingTop: 18,
              borderTop: '1px dashed rgba(255,255,255,0.09)',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div>
                <div style={{ fontSize: 10.5, color: 'var(--dim)', letterSpacing: '0.12em', marginBottom: 4 }}>距募集截止</div>
                <Countdown deadline={plan.deadline} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <Link className="btn primary" to="/join">立即认购</Link>
              <Link className="btn ghost" to="/host">查看主机与模型</Link>
            </div>
          </div>
        </div>

        <div className="hero-side">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12.5, color: '#c2cad6' }}>实时算力</span>
            <span className="badge mint"><i style={{ width: 5, height: 5, borderRadius: 9, background: 'currentColor' }} />LIVE</span>
          </div>

          <div style={{ display: 'grid', placeItems: 'center', margin: '16px 0 14px' }}>
            <Ring value={plan.gpuUtil} label={`${Math.round(plan.gpuUtil * 100)}%`} sub="8 卡平均 GPU 利用率" />
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            <MiniGauge value={168 / 192} label="显存占用" valueText="168 / 192 GB" />
            <MiniGauge value={plan.gpuTemp / 90} label="GPU 温度" valueText={`${plan.gpuTemp} °C`} />
            <MiniGauge value={plan.powerDraw / 3.6} label="整机功率" valueText={`${plan.powerDraw.toFixed(2)} kW`} />
          </div>

          <div
            style={{
              marginTop: 16,
              paddingTop: 14,
              borderTop: '1px solid var(--line)',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 11.5,
              color: 'var(--dim)',
            }}
          >
            <span>在线模型 <b className="num" style={{ color: 'var(--mint)' }}>{plan.onlineModels}/{plan.totalModels}</b></span>
            <span>排队 <b className="num" style={{ color: 'var(--text)' }}>{plan.queue}</b> 请求</span>
          </div>
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--dim)', lineHeight: 1.7 }}>
            当前承载 Qwen3-235B-A22B · 1,860 tok/s
          </div>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="本月 token 池" value={tokens(plan.monthlyTokenPool)} unit="tokens" tone="mint" foot="按份均分，未用完可滚存 1 个月" />
        <Stat label="我的月额度" value={tokens(heldShares * plan.tokenPerShare)} unit="tokens" tone="violet" foot={`持有 ${heldShares} 份 · 单份 620 万`} />
        <Stat label="闲时出租月流水" value={money(plan.monthlyRentGross)} tone="amber" foot={`成交率 ${pct(rentPlan.fillRate, 0)} · 佣金 ${pct(rentPlan.commission, 0)}`} />
        <Stat label="我的月度权益价值" value={money(myMonthly, 1)} foot={`token 值 ${money(myTokenValue, 1)} + 出租分成 ${money(rentPerShare, 1)} × ${heldShares} 份`} />
      </div>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px' }}>
        <Panel>
          <PanelHead
            title="token 产出与消耗"
            extra={<span className="badge grey">近 6 个月</span>}
          />
          <div className="panel-body" style={{ paddingTop: 14 }}>
            <AreaChart data={monthly} />
          </div>
        </Panel>

        <Panel>
          <PanelHead title="闲时算力出租方案" extra={<span className="badge violet">补贴收益</span>} />
          <div className="panel-body">
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.85, marginBottom: 14 }}>
              成员优先使用 08:00–24:00；夜间算力对外出租给实名企业客户，净收入全部分给持份人。
            </div>

            <div style={{ position: 'relative', height: 34, borderRadius: 8, overflow: 'hidden', display: 'flex', border: '1px solid var(--line)' }}>
              <div style={{ width: '33.3%', background: 'rgba(138,124,255,0.28)', display: 'grid', placeItems: 'center', fontSize: 10.5, color: '#c9c2ff' }}>出租 00–08</div>
              <div style={{ flex: 1, background: 'rgba(70,224,176,0.16)', display: 'grid', placeItems: 'center', fontSize: 10.5, color: '#a9f4de' }}>成员自用 08–24</div>
            </div>

            <dl style={{ margin: '14px 0 0' }}>
              <div className="kv"><dt>打包单价</dt><dd>{money(rentPlan.pricePerHour)}/小时 · 单卡 ¥{rentPlan.pricePerCard}</dd></div>
              <div className="kv"><dt>可出租时段</dt><dd>{rentPlan.window}</dd></div>
              <div className="kv"><dt>历史成交率</dt><dd>{pct(rentPlan.fillRate, 0)}</dd></div>
              <div className="kv"><dt>收益分配</dt><dd>100% 按份额分发</dd></div>
              <div className="kv"><dt>结算日</dt><dd>每月 5 日</dd></div>
            </dl>

            <Link className="btn ghost small" to="/plan" style={{ marginTop: 14, width: '100%' }}>查看完整分配细则</Link>
          </div>
        </Panel>
      </div>

      <div className="grid-3">
        <Panel>
          <PanelHead title="预装模型" extra={<Link to="/host" style={{ fontSize: 11.5, color: 'var(--mint)', textDecoration: 'none' }}>全部 7 个 →</Link>} />
          <div className="panel-body" style={{ paddingTop: 12 }}>
            {models.slice(0, 4).map((m) => (
              <div key={m.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, color: '#dde4ef', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--dim)' }}>{m.quant} · {m.gpus} 卡 · {m.vram}</div>
                </div>
                <div style={{ textAlign: 'right', flex: 'none' }}>
                  <div className="num" style={{ fontSize: 11.5, color: 'var(--mint)' }}>{m.throughput}</div>
                  <div style={{ fontSize: 10, color: m.online ? 'var(--mint)' : 'var(--dim)' }}>{m.online ? '● 在线' : '○ 排队部署'}</div>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHead title="最新认购" extra={<span className="badge mint">实时</span>} />
          <div className="panel-body" style={{ paddingTop: 10 }}>
            {bidFeed.map((b) => (
              <div key={b.user + b.time} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '7.5px 0', fontSize: 12.5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span className={`badge ${b.tone}`} style={{ minWidth: 40, justifyContent: 'center' }}>{b.shares} 份</span>
                  <span style={{ color: '#c4ccd9' }}>{b.user}</span>
                </div>
                <span style={{ fontSize: 11, color: 'var(--dim)' }}>{b.time}</span>
              </div>
            ))}
            <div style={{ marginTop: 10, fontSize: 11, color: 'var(--dim)', borderTop: '1px dashed rgba(255,255,255,0.07)', paddingTop: 10 }}>
              近 24 小时新增 47 份 · 平均认购 5.4 份
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHead title="交付节点" extra={<span className="badge grey">PT-01</span>} />
          <div className="panel-body" style={{ paddingTop: 14 }}>
            <div className="timeline">
              {timeline.map((t) => (
                <div key={t.date} className={`timeline-item ${t.done ? 'done' : ''}`}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                    <span className="num" style={{ fontSize: 11, color: t.current ? 'var(--mint)' : 'var(--dim)' }}>{t.date}</span>
                    <span style={{ fontSize: 12.5, color: t.current ? '#eaf6f2' : '#c4ccd9' }}>{t.title}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 2, lineHeight: 1.6 }}>{t.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>

      <div className="panel pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="kicker">收益测算</div>
          <div style={{ fontSize: 14, marginTop: 8, color: '#dde4ef' }}>
            当前 1 份 = 每月 620 万 tokens + 出租分成 {money(rentPerShare, 1)}，测算年化 {pct(plan.annualized, 0)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link className="btn ghost small" to="/rules">查看风险提示</Link>
          <Link className="btn primary small" to="/join">算算我的收益 →</Link>
        </div>
      </div>
    </div>
  )
}
