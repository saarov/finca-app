import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { BrewSessionProvider } from './lib/brewSession'
import { isConfigured } from './lib/supabase'
import { BottomNav } from './components/BottomNav'
import { PendingBanner } from './components/PendingBanner'
import { Loading } from './components/ui'
import { Auth } from './routes/Auth'
import { Setup } from './routes/Setup'
import { Brew } from './routes/Brew'
import { Beans } from './routes/Beans'
import { BagForm } from './routes/BagForm'
import { BagDetail } from './routes/BagDetail'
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
      <Routes>
        <Route path="/" element={<Brew />} />
        <Route path="/beans" element={<Beans />} />
        <Route path="/beans/new" element={<BagForm />} />
        <Route path="/beans/:id" element={<BagDetail />} />
        <Route path="/beans/:id/edit" element={<BagForm />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/:id" element={<BrewDetail />} />
        <Route path="/history/:id/edit" element={<BrewEdit />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PendingBanner />
      <BottomNav />
    </BrewSessionProvider>
  )
}
