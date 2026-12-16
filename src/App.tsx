import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Shell } from './components/Shell'
import Free from './pages/Free'
import Sources from './pages/Sources'
import Gateway from './pages/Gateway'
import Donate from './pages/Donate'
import Settings from './pages/Settings'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.querySelector('.content')?.scrollTo({ top: 0 })
  }, [pathname])
  return null
}

export default function App() {
  return (
    <HashRouter>
      <ScrollTop />
      <Shell>
        <Routes>
          <Route path="/" element={<Free />} />
          <Route path="/free" element={<Navigate to="/" replace />} />
          <Route path="/sources" element={<Sources />} />
          <Route path="/gateway" element={<Gateway />} />
          <Route path="/donate" element={<Donate />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </HashRouter>
  )
}
