import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { Suspense, lazy, useEffect } from 'react'
import { AuthProvider, useAuth } from './lib/auth'
import { BrewSessionProvider } from './lib/brewSession'
import { ScaleSessionProvider } from './lib/scaleSession'
import { MachineSessionProvider } from './lib/machineSession'
import { BrewActivity } from './lib/brewActivity'
import { isConfigured } from './lib/supabase'
import { BottomNav } from './components/BottomNav'
import { StatusBanner } from './components/StatusBanner'
import { Toaster } from './components/Toaster'
import { ShareOffer } from './components/ShareOffer'
import { VersionNote } from './components/VersionNote'
import { FunFact } from './components/FunFact'
import { NoticeSheet } from './components/NoticeSheet'
import { Loading } from './components/ui'
import { Auth } from './routes/Auth'
import { NewPassword } from './routes/NewPassword'
import { ConfirmedElsewhere } from './routes/ConfirmedElsewhere'
import { Privacy } from './routes/Privacy'
import { WhatsNew } from './routes/WhatsNew'
import { Setup } from './routes/Setup'
import { Brew } from './routes/Brew'
import { Beans } from './routes/Beans'
import { CoffeeForm } from './routes/CoffeeForm'
import { CoffeeDetail } from './routes/CoffeeDetail'
import { History } from './routes/History'
import { BrewDetail } from './routes/BrewDetail'
import { BrewEdit } from './routes/BrewEdit'
import { BrewShare } from './routes/BrewShare'
import { Recipes } from './routes/Recipes'
import { RecipeDetail } from './routes/RecipeDetail'
import { Settings } from './routes/Settings'

/**
 * The owner's admin screen, in a chunk of its own. One account opens it, so
 * nobody else's phone should download it; the route is here for everyone,
 * and what it loads is not.
 */
const Admin = lazy(() => import('./routes/Admin').then((mod) => ({ default: mod.Admin })))

/** Work mode's cupping table (lib/cupping.ts); lazy so no one outside Work mode downloads it. */
const Cupping = lazy(() => import('./routes/Cupping').then((mod) => ({ default: mod.Cupping })))
const CuppingResults = lazy(() =>
  import('./routes/CuppingResults').then((mod) => ({ default: mod.CuppingResults })),
)

export function App() {
  if (!isConfigured) return <Setup />

  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Gate />
      </BrowserRouter>
    </AuthProvider>
  )
}

/**
 * Start a new screen at the top.
 *
 * The browser keeps the scroll position across a client-side navigation, so
 * opening a page from halfway down another one lands halfway down the new
 * one — which reads as a page that opens pre-scrolled rather than as a
 * position that was never reset.
 *
 * Back and forward are left alone: returning to a list you had scrolled
 * should put you back where you were reading, which is the one case where
 * keeping the position is the whole point.
 */
function ScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()

  useEffect(() => {
    if (navigationType === 'POP') return
    window.scrollTo({ top: 0 })
  }, [pathname, navigationType])

  return null
}

/** Auth is all-or-nothing here: there is no useful signed-out view of a journal. */
function Gate() {
  const { session, loading, recovering, startedIn } = useAuth()
  const { pathname } = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loading label="" />
      </div>
    )
  }

  // Reachable signed out, or the link on the sign-up screen goes nowhere:
  // everything below this line is behind the session check.
  if (!session) return pathname === '/privacy' ? <Privacy /> : <Auth />

  // Ahead of the app itself: a reset link signs the user in, so without this
  // they land on the Brew screen looking fine and still cannot log in
  // tomorrow. It sits inside the session check because by now they have one.
  if (recovering) return <NewPassword />

  // A confirmation link opened in Safari for an account made in the app: say
  // to go back there rather than becoming the app in a browser tab.
  if (startedIn) return <ConfirmedElsewhere />

  return (
    <BrewSessionProvider>
      <ScaleSessionProvider>
        {/* The espresso machine, in the iOS app; inside the scale's session
            because stopping a shot by weight reads the scale. */}
        <MachineSessionProvider>
        {/* The brew on the iOS Lock Screen. Draws nothing here. */}
        <BrewActivity />
        {/* Keyed on the path so each screen plays its entrance. The chrome —
            tab bar, toaster and status banner — sits outside and stays put, so
            what moves is the content and only the content. */}
        <div key={pathname} className="route-in">
          <Routes>
            <Route path="/" element={<Brew />} />
            <Route path="/beans" element={<Beans />} />
            <Route path="/beans/new" element={<CoffeeForm />} />
            <Route path="/beans/:id" element={<CoffeeDetail />} />
            <Route path="/beans/:id/edit" element={<CoffeeForm />} />
            <Route path="/recipes" element={<Recipes />} />
            <Route path="/recipes/:id" element={<RecipeDetail />} />
            <Route path="/history" element={<History />} />
            <Route path="/history/:id" element={<BrewDetail />} />
            <Route path="/history/:id/edit" element={<BrewEdit />} />
            <Route path="/history/:id/share" element={<BrewShare />} />
            <Route
              path="/cupping"
              element={
                <Suspense fallback={<Loading label="" />}>
                  <Cupping />
                </Suspense>
              }
            />
            <Route
              path="/cupping/results"
              element={
                <Suspense fallback={<Loading label="" />}>
                  <CuppingResults />
                </Suspense>
              }
            />
            <Route path="/settings" element={<Settings />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/whats-new" element={<WhatsNew />} />
            <Route
              path="/admin"
              element={
                <Suspense fallback={<Loading label="" />}>
                  <Admin />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        {/* One stack, clear of the tab bar. The tab bar is 69px tall and this
            sat 64px up, so it was being clipped by five of them; 5rem leaves a
            gap instead. Both children are centred and neither is positioned
            itself, so a toast can never land on top of the banner. */}
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--safe-bar-b)+5rem)] z-40 flex flex-col items-center gap-2 px-6">
          <Toaster />
          <StatusBanner />
          {/* The carafe's fact: tapped for, so it takes taps, and asked for,
              so it sits above the two that arrive unasked. */}
          <FunFact />
          {/* Last, nearest the thumb: these two are the ones that want to be
              tapped. The share offer sits below the toast on purpose — the save
              is the news and this is what you might do about it, and they are
              read in that order. */}
          <VersionNote />
          <ShareOffer />
        </div>
        {/* A message from the owner. Inside the brew session because the one
            thing it must know before appearing is whether a brew is running. */}
        <NoticeSheet />
        <BottomNav />
        </MachineSessionProvider>
      </ScaleSessionProvider>
    </BrewSessionProvider>
  )
}
