import { Panel, PanelHead } from '../components/ui'
import { faqs, plan, risks, rules } from '../mock/data'
import { money, pct } from '../lib/format'

export default function Rules() {
  return (
    <div className="page">
      <div>
        <div className="kicker">规则与风险</div>
        <h1 className="title" style={{ marginTop: 10 }}>先把规则写清楚，再谈收益</h1>
        <p className="desc" style={{ marginTop: 8, maxWidth: 740 }}>
          份额怎么分、钱怎么花、额度怎么发、收益怎么算、什么情况下能退出 —— 都在这里。
          规则变更需经持有份额过半的成员在应用内投票通过。
        </p>
      </div>

      <div className="grid-2">
        {rules.map((group) => (
          <Panel key={group.title}>
            <PanelHead title={group.title} />
            <div className="panel-body" style={{ paddingTop: 12 }}>
              {group.items.map((item, i) => (
                <div key={item} style={{ display: 'flex', gap: 10, padding: '7px 0', fontSize: 12.5, color: '#c4ccd9', lineHeight: 1.8 }}>
                  <span className="num" style={{ color: 'var(--mint)', fontSize: 11, flex: 'none', paddingTop: 2 }}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>

      <Panel>
        <PanelHead title="风险提示" extra={<span className="badge amber">请务必阅读</span>} />
        <div className="panel-body">
          <div className="grid-2">
            {risks.map((r) => (
              <div key={r.title} style={{ border: '1px solid var(--line)', borderRadius: 11, padding: '13px 15px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 13, color: '#e2e8f2' }}>{r.title}</span>
                  <span className={`badge ${r.level === '中' ? 'amber' : 'grey'}`}>{r.level}风险</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--dim)', lineHeight: 1.8, marginTop: 6 }}>{r.text}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, padding: '13px 15px', borderRadius: 11, border: '1px solid rgba(255,180,92,0.22)', background: 'rgba(255,180,92,0.06)', fontSize: 11.5, color: '#f0d3ad', lineHeight: 1.9 }}>
            本应用为产品演示，页面数据均为模拟样例。任何份额认购都不构成保本承诺，测算年化 {pct(plan.annualized, 0)} 建立在
            token 市价 ¥8/百万、出租成交率 {pct(0.62, 0)}、电价稳定的前提之上，实际收益可能显著低于测算值。
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHead title="常见问题" extra={<span className="badge grey">{faqs.length} 个问题</span>} />
        <div className="panel-body" style={{ paddingTop: 4, paddingBottom: 8 }}>
          {faqs.map((f) => (
            <details className="faq" key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </Panel>

      <div className="panel pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
          当前方案 {plan.code} · 单份 {money(plan.pricePerShare)} · 共 {plan.totalShares} 份 · 募集截止 2026-12-27 20:00
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <a className="btn ghost small" href="mailto:ops@pooltoken.demo">联系运营</a>
          <a className="btn primary small" href="#/join">立即认购</a>
        </div>
      </div>
    </div>
  )
}
