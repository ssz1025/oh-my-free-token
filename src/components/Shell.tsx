import { NavLink, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'

const nav = [
  { to: '/', label: '免费模型控制台', idx: '01', end: true },
  { to: '/sources', label: '渠道与风险', idx: '02', end: false },
  { to: '/settings', label: '网关密钥', idx: '03', end: false },
]

const titles: Record<string, { crumb: string; title: string }> = {
  '/': { crumb: 'FREE TOKENS', title: '控制台' },
  '/sources': { crumb: 'SOURCES', title: '渠道与风险' },
  '/settings': { crumb: 'GATEWAY KEYS', title: '网关密钥' },
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const meta = titles[pathname] ?? titles['/']

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">T</div>
          <div className="brand-text">
            <div className="brand-name">拼Token</div>
            <div className="brand-sub">FREE TOKEN HUB</div>
          </div>
        </div>

        <div className="nav-label">Workspace</div>
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <i className="nav-dot" />
            <span>{item.label}</span>
            <span className="nav-idx">{item.idx}</span>
          </NavLink>
        ))}

        <div className="nav-label">数据边界</div>
        <div className="sidebar-note">
          上游额度分别计算
          <br />
          上下文 ≠ 剩余 token
          <br />
          健康记录只存本机
        </div>

        <div className="sidebar-foot">
          LOCAL FIRST · LOOPBACK ONLY
          <br />
          NO CROWDFUNDING DATA
          <br />
          <span style={{ color: 'var(--dim)' }}>POOLTOKEN · v1.0.0</span>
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
            <span className="live"><i />直连上游</span>
            <span className="badge mint">免费模型优先</span>
            <div className="avatar">PT</div>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  )
}
