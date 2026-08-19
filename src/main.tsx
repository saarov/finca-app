import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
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
