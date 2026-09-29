import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { inject } from '@vercel/analytics'
import { App } from './App'
import { initAppUpdate } from './lib/appUpdate'
import { initTheme } from './lib/theme'
import './styles/theme.css'

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// After the render call: registering pulls in workbox-window, and nothing it
// does is worth a millisecond of the first paint.
initAppUpdate()

// Vercel Web Analytics: cookieless pageviews, counted server-side from a
// script Vercel itself serves at /_vercel/insights, so nothing here is
// bundled beyond the loader. It goes last for the same reason as the update
// check: it must never compete with the first paint. It follows history
// changes, so each screen of the router counts as its own page. The script
// only exists on Vercel; on the dev server and `preview` it 404s quietly.
inject()
