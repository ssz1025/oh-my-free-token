import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Panel, PanelHead } from '../components/ui'
import { plan, rentPlan } from '../mock/data'
import { money, num, pct, tokens } from '../lib/format'
import { useStore } from '../lib/store'

const PER_LIMIT = 40
const tokenValue = (shareCount: number) => (shareCount * plan.tokenPerShare * 8) / 1_000_000
const rentValue = (shareCount: number) => (shareCount * plan.monthlyRentGross * (1 - plan.commissionRate)) / plan.totalShares

export default function Join() {
  const { remainingShares, addShares } = useStore()
  const maxBuy = Math.max(1, Math.min(PER_LIMIT, remainingShares))
  const [count, setCount] = useState(5)
  const [agree, setAgree] = useState(false)
  const [payMethod, setPayMethod] = useState<'wechat' | 'alipay' | 'transfer'>('wechat')
  const [step, setStep] = useState<'idle' | 'confirm' | 'paying' | 'success'>('idle')

  useEffect(() => {
    if (step !== 'paying') return
    const t = setTimeout(() => {
      addShares(count)
      setStep('success')
    }, 2000)
    return () => clearTimeout(t)
  }, [step])

  const calc = useMemo(() => {
    const cost = count * plan.pricePerShare
    const token = count * plan.tokenPerShare
    const tokenWorth = tokenValue(count)
    const rent = rentValue(count)
    const monthly = tokenWorth + rent
    return { cost, token, tokenWorth, rent, monthly, annualized: (monthly * 12) / cost, payback: cost / monthly }
  }, [count])

  const clamp = (n: number) => Math.max(1, Math.min(maxBuy, Math.round(n) || 1))

  const closeAll = () => setStep('idle')

  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <div className="kicker">认购测算</div>
          <h1 className="title" style={{ marginTop: 10 }}>选择你要拼的份数</h1>
          <p className="desc" style={{ marginTop: 8 }}>
            每份 {money(plan.pricePerShare)}，对应每月 {tokens(plan.tokenPerShare)} tokens 额度与出租分成。
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, color: 'var(--dim)' }}>本轮剩余</div>
          <div className="num" style={{ fontSize: 24, color: 'var(--amber)', fontWeight: 620 }}>{num(remainingShares)} <span style={{ fontSize: 12, color: 'var(--dim)' }}>份</span></div>
        </div>
      </div>

      <div className="split">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHead title="份数选择" extra={<span className="badge grey">单人上限 {PER_LIMIT} 份</span>} />
            <div className="panel-body">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                <div className="stepper">
                  <button onClick={() => setCount((c) => clamp(c - 1))} aria-label="减少">−</button>
                  <span>{count}</span>
                  <button onClick={() => setCount((c) => clamp(c + 1))} aria-label="增加">+</button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[1, 3, 5, 10, 20].map((n) => (
                    <button
                      key={n}
                      className={`tag`}
                      style={{
                        cursor: 'pointer',
                        background: count === n ? 'rgba(70,224,176,0.14)' : 'transparent',
                        borderColor: count === n ? 'rgba(70,224,176,0.4)' : undefined,
                        color: count === n ? 'var(--mint)' : undefined,
                      }}
                      onClick={() => setCount(clamp(n))}
                    >
                      {n} 份
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginTop: 20 }}>
                <input
                  className="range"
                  type="range"
                  min={1}
                  max={maxBuy}
                  value={count}
                  onChange={(e) => setCount(clamp(Number(e.target.value)))}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--dim)', marginTop: 8 }}>
                  <span>1 份</span>
                  <span>{maxBuy} 份（可购上限）</span>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 10, marginTop: 22 }}>
                {[
                  { k: '获得份额', v: `${count} / ${plan.totalShares} 份`, note: '约等于整机 ' + pct(count / plan.totalShares, 2) + ' 的所有权' },
                  { k: '每月 token 额度', v: `${tokens(calc.token)} tokens`, note: '全部 7 个模型通用，额度可滚存 1 个月' },
                  { k: '出租分成', v: money(calc.rent, 1) + ' / 月', note: `按 1/${plan.totalShares} 份额等比分配` },
                  { k: '持股凭证', v: '链上存证 + 电子协议', note: '协议编号与份额哈希可随时核验' },
                ].map((row) => (
                  <div key={row.k} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '11px 14px', borderRadius: 11, border: '1px solid var(--line)', background: 'rgba(255,255,255,0.02)' }}>
                    <div>
                      <div style={{ fontSize: 12.5, color: '#dde4ef' }}>{row.k}</div>
                      <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 2 }}>{row.note}</div>
                    </div>
                    <div className="num" style={{ fontSize: 12.5, color: 'var(--mint)', whiteSpace: 'nowrap' }}>{row.v}</div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHead title="认购流程" extra={<span className="badge mint">当前 Step 1</span>} />
            <div className="panel-body">
              <div className="grid-3" style={{ gap: 12 }}>
                {[
                  { n: '01', t: '确认份额', d: '锁定份数与金额，生成订单' },
                  { n: '02', t: '支付到托管', d: '资金进入第三方托管账户' },
                  { n: '03', t: '成团上架', d: '开机后发放额度与 API Key' },
                ].map((s) => (
                  <div key={s.n} style={{ border: '1px solid var(--line)', borderRadius: 11, padding: '13px 14px' }}>
                    <div className="num" style={{ fontSize: 11, color: 'var(--mint)' }}>STEP {s.n}</div>
                    <div style={{ fontSize: 12.5, marginTop: 4 }}>{s.t}</div>
                    <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 3, lineHeight: 1.7 }}>{s.d}</div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>

        <div style={{ display: 'grid', gap: 14, position: 'sticky', top: 0 }}>
          <Panel>
            <PanelHead title="收益测算" extra={<span className="badge violet">实时</span>} />
            <div className="panel-body">
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--dim)' }}>需支付</span>
                <span className="num" style={{ fontSize: 26, fontWeight: 650, letterSpacing: '-0.8px' }}>{money(calc.cost)}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--dim)', textAlign: 'right', marginBottom: 12 }}>
                {count} 份 × {money(plan.pricePerShare)}
              </div>

              <dl style={{ margin: 0 }}>
                <div className="kv"><dt>每月 token 额度</dt><dd>{tokens(calc.token)}</dd></div>
                <div className="kv"><dt>折合 API 市价</dt><dd className="mint">{money(calc.tokenWorth, 1)}</dd></div>
                <div className="kv"><dt>每月出租分成</dt><dd className="violet">{money(calc.rent, 1)}</dd></div>
                <div className="kv"><dt>月度合计</dt><dd>{money(calc.monthly, 1)}</dd></div>
                <div className="kv"><dt>测算年化</dt><dd className="amber">{pct(calc.annualized, 1)}</dd></div>
                <div className="kv"><dt>静态回本</dt><dd>{calc.payback.toFixed(1)} 个月</dd></div>
              </dl>

              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 11, color: 'var(--dim)', marginBottom: 8 }}>支付方式</div>
                <div style={{ display: 'grid', gap: 7 }}>
                  {[
                    { id: 'wechat', label: '微信支付', note: '实时到账托管账户' },
                    { id: 'alipay', label: '支付宝', note: '支持花呗分期' },
                    { id: 'transfer', label: '对公转账', note: '≥ 20 份 · 可开票' },
                  ].map((m) => (
                    <label
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '9px 12px',
                        borderRadius: 9,
                        cursor: 'pointer',
                        border: `1px solid ${payMethod === m.id ? 'rgba(70,224,176,0.4)' : 'var(--line)'}`,
                        background: payMethod === m.id ? 'rgba(70,224,176,0.07)' : 'transparent',
                      }}
                    >
                      <input
                        type="radio"
                        name="pay"
                        checked={payMethod === m.id}
                        onChange={() => setPayMethod(m.id as typeof payMethod)}
                        className="check"
                        style={{ marginTop: 0 }}
                      />
                      <span style={{ fontSize: 12.5 }}>{m.label}</span>
                      <span style={{ fontSize: 10.5, color: 'var(--dim)', marginLeft: 'auto' }}>{m.note}</span>
                    </label>
                  ))}
                </div>
              </div>

              <label style={{ display: 'flex', gap: 9, marginTop: 14, fontSize: 11.5, color: 'var(--muted)', cursor: 'pointer', lineHeight: 1.7 }}>
                <input type="checkbox" className="check" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                <span>
                  我已阅读并同意《份额认购协议》与《收益分配规则》，理解收益为测算值、存在
                  <Link to="/rules" style={{ color: 'var(--mint)', textDecoration: 'none' }}> 风险 </Link>
                  且不承诺保本。
                </span>
              </label>

              <button className="btn primary" style={{ width: '100%', marginTop: 14 }} disabled={!agree || remainingShares <= 0} onClick={() => setStep('confirm')}>
                {remainingShares > 0 ? `认购 ${count} 份 · ${money(calc.cost)}` : '本轮份额已售罄'}
              </button>
              <div style={{ marginTop: 10, fontSize: 10.5, color: 'var(--dim)', textAlign: 'center' }}>
                演示环境，不会产生真实扣款
              </div>
            </div>
          </Panel>
        </div>
      </div>

      {step !== 'idle' && (
        <div className="modal-mask" onClick={step === 'paying' ? undefined : closeAll}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {step === 'confirm' && (
              <>
                <div className="panel-hd">
                  <div className="panel-title"><i className="bar" />确认订单</div>
                  <button className="btn ghost small" onClick={closeAll}>取消</button>
                </div>
                <div style={{ padding: '18px 22px 22px' }}>
                  <dl style={{ margin: 0 }}>
                    <div className="kv"><dt>方案</dt><dd>{plan.code} · {plan.hostModel}</dd></div>
                    <div className="kv"><dt>份额</dt><dd>{count} / {plan.totalShares} 份</dd></div>
                    <div className="kv"><dt>应付金额</dt><dd className="mint">{money(calc.cost)}</dd></div>
                    <div className="kv"><dt>每月额度</dt><dd>{tokens(calc.token)} tokens</dd></div>
                    <div className="kv"><dt>支付方式</dt><dd>{payMethod === 'wechat' ? '微信支付' : payMethod === 'alipay' ? '支付宝' : '对公转账'}</dd></div>
                  </dl>
                  <div style={{ fontSize: 11.5, color: 'var(--dim)', marginTop: 12, lineHeight: 1.8 }}>
                    支付成功后份额立即锁定，募集未达 80% 时 48 小时内原路全额退款。
                  </div>
                  <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                    <button className="btn ghost" style={{ flex: 1 }} onClick={closeAll}>再想想</button>
                    <button className="btn primary" style={{ flex: 1 }} onClick={() => setStep('paying')}>确认支付</button>
                  </div>
                </div>
              </>
            )}

            {step === 'paying' && (
              <div style={{ padding: '40px 24px', textAlign: 'center' }}>
                <div className="num mint" style={{ fontSize: 13, letterSpacing: '0.16em' }}>PROCESSING</div>
                <div style={{ fontSize: 15, marginTop: 10 }}>正在与托管账户确认资金…</div>
                <div className="progress" style={{ marginTop: 20 }}>
                  <i style={{ width: '100%', transition: 'width 2s linear' }} />
                </div>
                <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 12 }}>{money(calc.cost)} · {count} 份</div>
              </div>
            )}

            {step === 'success' && (
              <div style={{ padding: '30px 24px 24px', textAlign: 'center' }}>
                <div
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: '50%',
                    margin: '0 auto 14px',
                    display: 'grid',
                    placeItems: 'center',
                    border: '1px solid rgba(70,224,176,0.45)',
                    background: 'rgba(70,224,176,0.1)',
                    color: 'var(--mint)',
                    fontSize: 24,
                  }}
                >
                  ✓
                </div>
                <div style={{ fontSize: 17, fontWeight: 620 }}>认购成功</div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 6 }}>
                  {count} 份已入账 · {money(calc.cost)} 进入托管账户
                </div>
                <div style={{ marginTop: 18, padding: '13px 16px', borderRadius: 11, border: '1px solid var(--line)', background: 'rgba(255,255,255,0.02)', textAlign: 'left' }}>
                  <div className="kv"><dt>新增月额度</dt><dd className="mint">{tokens(calc.token)} tokens</dd></div>
                  <div className="kv"><dt>新增月分成</dt><dd>{money(calc.rent, 1)}</dd></div>
                  <div className="kv"><dt>预计开机</dt><dd>2026-01-12</dd></div>
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
                  <button className="btn ghost" style={{ flex: 1 }} onClick={closeAll}>继续浏览</button>
                  <Link className="btn primary" style={{ flex: 1 }} to="/dashboard" onClick={closeAll}>查看我的份额</Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
