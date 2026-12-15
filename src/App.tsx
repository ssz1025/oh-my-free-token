import { useEffect } from 'react'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import { Shell } from './components/Shell'
import { StoreProvider } from './lib/store'
import Overview from './pages/Overview'
import Host from './pages/Host'
import Plan from './pages/Plan'
import Join from './pages/Join'
import Dashboard from './pages/Dashboard'
import Rules from './pages/Rules'
import Free from './pages/Free'
import Sources from './pages/Sources'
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
    <StoreProvider>
      <HashRouter>
        <ScrollTop />
        <Shell>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/host" element={<Host />} />
            <Route path="/plan" element={<Plan />} />
            <Route path="/join" element={<Join />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/free" element={<Free />} />
            <Route path="/sources" element={<Sources />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/rules" element={<Rules />} />
            <Route path="*" element={<Overview />} />
          </Routes>
        </Shell>
      </HashRouter>
    </StoreProvider>
  )
}
