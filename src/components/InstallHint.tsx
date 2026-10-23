import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Button } from './ui'
import { nativeApp } from '../lib/native'

/**
 * Shown once, before signing in, explaining how to keep the app on the home
 * screen.
 *
 * It is worth interrupting for: installed, the app runs full screen, holds a
 * screen wake lock during a brew and launches offline. In a browser tab it
 * does none of those, and there is nothing on the page that would tell you
 * so. Once dismissed it never returns.
 */

const SEEN_KEY = 'finca:installHintSeen'

type Platform = 'ios' | 'android' | 'desktop'

function detectPlatform(): Platform {
  const ua = navigator.userAgent
  // iPadOS reports itself as a Mac, and is only separable by touch points.
  const iPadAsMac = /macintosh/i.test(ua) && navigator.maxTouchPoints > 1
  if (/iphone|ipod|ipad/i.test(ua) || iPadAsMac) return 'ios'
  if (/android/i.test(ua)) return 'android'
  return 'desktop'
}

/**
 * Already installed: the page is running as its own app, not in a tab. The
 * iOS app counts. Its web view reports neither standalone signal, so without
 * the bridge check it was told to tap a Share button that the app does not
 * have, in a Safari it is not running in.
 */
function isStandalone(): boolean {
  return (
    nativeApp() ||
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

const STEPS: Record<Platform, { title: string; steps: string[] }> = {
  ios: {
    title: 'Keep Finca on your home screen',
    steps: [
      'Tap the Share button at the bottom of Safari.',
      'Scroll down and choose Add to Home Screen.',
      'Tap Add. Finca will open like any other app.',
    ],
  },
  android: {
    title: 'Keep Finca on your home screen',
    steps: [
      'Open the browser menu, top right.',
      'Choose Install app, or Add to Home screen.',
      'Confirm. Finca will open like any other app.',
    ],
  },
  desktop: {
    title: 'Finca works best on a phone',
    steps: [
      'Open it on your phone and add it to the home screen.',
      'It then runs full screen and keeps the display awake while a brew is timing.',
    ],
  },
}

export function InstallHint() {
  const [open, setOpen] = useState(false)
  const [platform, setPlatform] = useState<Platform>('ios')

  useEffect(() => {
    if (isStandalone()) return
    try {
      if (localStorage.getItem(SEEN_KEY)) return
    } catch {
      // Private mode: show it, but it will come back next time. Better than
      // never showing it at all.
    }
    setPlatform(detectPlatform())
    // A beat after the screen settles, so it arrives rather than ambushes.
    const timer = window.setTimeout(() => setOpen(true), 700)
    return () => window.clearTimeout(timer)
  }, [])

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      /* nothing to be done */
    }
    setOpen(false)
  }

  const { title, steps } = STEPS[platform]

  return (
    <Sheet open={open} title={title} onClose={dismiss}>
      <div className="space-y-6">
        <p className="text-body leading-relaxed text-muted">
          Added to the home screen it runs full screen, keeps the display awake while a brew is
          timing, and opens even without a connection.
        </p>

        <ol className="space-y-4">
          {steps.map((step, i) => (
            <li key={step} className="flex gap-3.5">
              <span className="tnum mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-caption font-semibold text-accent">
                {i + 1}
              </span>
              <span className="text-body leading-snug text-ink">{step}</span>
            </li>
          ))}
        </ol>

        <Button variant="primary" full onClick={dismiss} className="py-3.5">
          Got it
        </Button>
      </div>
    </Sheet>
  )
}
