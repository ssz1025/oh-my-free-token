import { NavLink, useLocation } from 'react-router-dom'
import { useEffect, type ReactNode } from 'react'
import { useTheme } from '../lib/theme'

const nav = [
  { to: '/', label: '免费模型控制台', idx: '01', end: true },
  { to: '/sources', label: '渠道', idx: '02', end: false },
  { to: '/settings', label: '网关密钥', idx: '03', end: false },
]

const titles: Record<string, { crumb: string; title: string }> = {
  '/': { crumb: 'FREE TOKENS', title: '控制台' },
  '/sources': { crumb: 'SOURCES', title: '渠道' },
  '/settings': { crumb: 'GATEWAY KEYS', title: '网关密钥' },
}

function ThemeIcon({ kind }: { kind: 'sun' | 'moon' }) {
  if (kind === 'sun') {
    return (
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2Z" />
    </svg>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const meta = titles[pathname] ?? titles['/']
  const { theme, toggle } = useTheme()

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const root = document.querySelector<HTMLElement>('.shell')
    if (!root) return
    const onMove = (event: PointerEvent) => {
      const target = event.target as Element | null
      const card = target?.closest<HTMLElement>('.glass-specular, .panel, .page-head')
      if (!card) return
      const rect = card.getBoundingClientRect()
      card.style.setProperty('--gx', `${(event.clientX - rect.left).toFixed(0)}px`)
      card.style.setProperty('--gy', `${(event.clientY - rect.top).toFixed(0)}px`)
    }
    root.addEventListener('pointermove', onMove, { passive: true })
    return () => root.removeEventListener('pointermove', onMove)
  }, [])

  return (
    <>
      <div className="ambient-mesh" aria-hidden="true" />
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
              <span className="badge mint top-badge">免费模型优先</span>
              <button
                type="button"
                className="theme-toggle"
                onClick={(event) => toggle({ x: event.clientX, y: event.clientY })}
                aria-pressed={theme === 'light'}
                aria-label={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
                title={theme === 'dark' ? '切换到亮色模式' : '切换到暗色模式'}
              >
                <span className="tt-icon tt-sun"><ThemeIcon kind="sun" /></span>
                <span className="tt-icon tt-moon"><ThemeIcon kind="moon" /></span>
                <span className="tt-knob" />
              </button>
              <div className="avatar">PT</div>
            </div>
          </header>
          <main className="content">{children}</main>
        </div>
      </div>
    </>
  )
}
