import { NavLink, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { num } from '../lib/format'
import { useStore } from '../lib/store'
import { plan } from '../mock/data'

const nav = [
  { to: '/', label: '总览台', idx: '01' },
  { to: '/host', label: '主机与模型', idx: '02' },
  { to: '/plan', label: '拼车方案', idx: '03' },
  { to: '/join', label: '认购测算', idx: '04' },
  { to: '/dashboard', label: '我的份额', idx: '05' },
  { to: '/free', label: '免费模型', idx: '06' },
  { to: '/sources', label: '渠道说明', idx: '07' },
  { to: '/rules', label: '规则与风险', idx: '08' },
  { to: '/settings', label: '设置', idx: '09' },
]

const titles: Record<string, { crumb: string; title: string }> = {
  '/': { crumb: 'OVERVIEW', title: '总览台' },
  '/host': { crumb: 'HARDWARE', title: '主机与模型' },
  '/plan': { crumb: 'PLAN', title: '拼车方案' },
  '/join': { crumb: 'SUBSCRIBE', title: '认购测算' },
  '/dashboard': { crumb: 'PORTFOLIO', title: '我的份额' },
  '/free': { crumb: 'FREE MODELS', title: '免费模型' },
  '/sources': { crumb: 'SOURCES', title: '渠道说明' },
  '/rules': { crumb: 'RULES', title: '规则与风险' },
  '/settings': { crumb: 'SETTINGS', title: '设置' },
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { heldShares, remainingShares } = useStore()
  const meta = titles[pathname] ?? titles['/']

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">T</div>
          <div className="brand-text">
            <div className="brand-name">拼Token</div>
            <div className="brand-sub">POOL COMPUTE</div>
          </div>
        </div>

        <div className="nav-label">Workspace</div>
        {nav.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <i className="nav-dot" />
            <span>{item.label}</span>
            <span className="nav-idx">{item.idx}</span>
          </NavLink>
        ))}

        <div className="nav-label">This round</div>
        <div style={{ padding: '4px 10px 2px', fontSize: 12, color: 'var(--muted)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="num" style={{ fontSize: 11.5 }}>{plan.code}</span>
            <span className="num mint" style={{ fontSize: 11.5 }}>{((plan.fundedShares / plan.totalShares) * 100).toFixed(1)}%</span>
          </div>
          <div className="progress thin">
            <i style={{ width: `${(plan.fundedShares / plan.totalShares) * 100}%` }} />
          </div>
          <div style={{ fontSize: 11, color: 'var(--dim)', marginTop: 8, lineHeight: 1.8 }}>
            {plan.hostModel}
            <br />
            {plan.location}
          </div>
        </div>

        <div className="sidebar-foot">
          NODE CN-SH-B4
          <br />
          UPTIME {(plan.uptime * 100).toFixed(2)}% · 68°C
          <br />
          <span style={{ color: 'var(--dim)' }}>DEMO DATA · v1.0.0</span>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumb">
            <span>{meta.crumb}</span>
            <span style={{ opacity: 0.4 }}>/</span>
            <b>{meta.title}</b>
          </div>
          <div className="top-right">
            <span className="live"><i />算力在线</span>
            <span className="badge grey">剩余 {num(remainingShares)} 份</span>
            <span className="badge mint">我的份额 {heldShares}</span>
            <div className="avatar">SZ</div>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  )
}
