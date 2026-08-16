import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { BrewSessionProvider } from './lib/brewSession'
import { isConfigured } from './lib/supabase'
import { BottomNav } from './components/BottomNav'
import { PendingBanner } from './components/PendingBanner'
import { Toaster } from './components/Toaster'
import { Loading } from './components/ui'
import { Auth } from './routes/Auth'
import { Setup } from './routes/Setup'
import { Brew } from './routes/Brew'
import { Beans } from './routes/Beans'
import { CoffeeForm } from './routes/CoffeeForm'
import { CoffeeDetail } from './routes/CoffeeDetail'
import { History } from './routes/History'
import { BrewDetail } from './routes/BrewDetail'
import { BrewEdit } from './routes/BrewEdit'
import { Settings } from './routes/Settings'

export function App() {
  if (!isConfigured) return <Setup />

  return (
    <AuthProvider>
      <BrowserRouter>
        <Gate />
      </BrowserRouter>
    </AuthProvider>
  )
}

/** Auth is all-or-nothing here: there is no useful signed-out view of a journal. */
function Gate() {
  const { session, loading } = useAuth()
  const { pathname } = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loading label="" />
      </div>
    )
  }

  if (!session) return <Auth />

  return (
    <BrewSessionProvider>
      {/* Keyed on the path so each screen plays its entrance. The chrome —
          tab bar, toaster and pending banner — sits outside and stays put, so
          what moves is the content and only the content. */}
      <div key={pathname} className="route-in">
        <Routes>
          <Route path="/" element={<Brew />} />
          <Route path="/beans" element={<Beans />} />
          <Route path="/beans/new" element={<CoffeeForm />} />
          <Route path="/beans/:id" element={<CoffeeDetail />} />
          <Route path="/beans/:id/edit" element={<CoffeeForm />} />
          <Route path="/history" element={<History />} />
          <Route path="/history/:id" element={<BrewDetail />} />
          <Route path="/history/:id/edit" element={<BrewEdit />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
      <Toaster />
      <PendingBanner />
      <BottomNav />
    </BrewSessionProvider>
  )
}
