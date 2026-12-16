import { NavLink, useLocation } from 'react-router-dom'
import { useEffect, type ReactNode } from 'react'
import { useTheme } from '../lib/theme'

const nav = [
  { to: '/', label: '免费模型', idx: '01', end: true },
  { to: '/sources', label: '渠道', idx: '02', end: false },
  { to: '/gateway', label: '网关', idx: '03', end: false },
  { to: '/donate', label: '支持一下', idx: '04', end: false },
  { to: '/settings', label: '设置', idx: '05', end: false },
]

const titles: Record<string, { crumb: string; title: string }> = {
  '/': { crumb: '总览', title: '免费模型' },
  '/sources': { crumb: '接入', title: '渠道' },
  '/gateway': { crumb: '本机服务', title: '网关' },
  '/donate': { crumb: '支持', title: '支持一下' },
  '/settings': { crumb: '偏好', title: '设置' },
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

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const root = document.querySelector<HTMLElement>('.content')
    if (!root || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-in')
          io.unobserve(entry.target)
        }
      },
      { root, rootMargin: '0px 0px -6% 0px', threshold: 0.04 },
    )
    let frame = 0
    const scan = () => {
      root.querySelectorAll<HTMLElement>('.page > *:not(.is-in)').forEach((el) => {
        el.classList.add('reveal-item')
        io.observe(el)
      })
    }
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        scan()
      })
    }
    scan()
    const mo = new MutationObserver(schedule)
    mo.observe(root, { childList: true, subtree: true })
    return () => {
      if (frame) cancelAnimationFrame(frame)
      mo.disconnect()
      io.disconnect()
    }
  }, [pathname])

  return (
    <>
      <div className="ambient-mesh" aria-hidden="true" />
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">池</div>
            <div className="brand-text">
              <div className="brand-name">免费模型池</div>
              <div className="brand-sub">本机免费额度网关</div>
            </div>
          </div>

          <div className="nav-label">主要功能</div>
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
            各家额度分别计算
            <br />
            上下文长度不等于余额
            <br />
            健康与用量只存本机
          </div>

          <div className="sidebar-foot">
            仅本机运行 · 只监听回环地址
            <br />
            所有请求直连上游
            <br />
            <span style={{ color: 'var(--dim)' }}>版本 v1.0.0</span>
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
              <div className="avatar">池</div>
            </div>
          </header>
          <main className="content">{children}</main>
        </div>
      </div>
    </>
  )
}
