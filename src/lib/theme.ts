import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

export type Theme = 'dark' | 'light'

const STORAGE_KEY = 'pooltoken-theme'
const META_COLORS: Record<Theme, string> = { dark: '#050608', light: '#DCE3EC' }

function readStored(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function resolveTheme(): Theme {
  const stored = readStored()
  if (stored) return stored
  return 'light'
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[theme])
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    /* 存储不可用时忽略 */
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document === 'undefined') return 'dark'
    const preset = document.documentElement.dataset.theme
    if (preset === 'light' || preset === 'dark') return preset
    return resolveTheme()
  })

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const toggle = useCallback(
    (origin?: { x: number; y: number }) => {
      const next: Theme = theme === 'dark' ? 'light' : 'dark'
      const commit = () => {
        applyTheme(next)
        setTheme(next)
      }
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (!('startViewTransition' in document) || reduced) {
        commit()
        return
      }
      const transition = document.startViewTransition(() => {
        flushSync(commit)
      })
      const x = origin?.x ?? window.innerWidth - 56
      const y = origin?.y ?? 30
      transition.ready
        .then(() => {
          const radius = Math.hypot(
            Math.max(x, window.innerWidth - x),
            Math.max(y, window.innerHeight - y),
          )
          document.documentElement.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            {
              duration: 560,
              easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
              pseudoElement: '::view-transition-new(root)',
            },
          )
        })
        .catch(() => {
          /* 过渡被中断时忽略 */
        })
    },
    [theme],
  )

  return { theme, toggle }
}
