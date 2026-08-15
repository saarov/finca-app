import { useCallback, useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'brew:theme'

/**
 * Light unless asked otherwise.
 *
 * Defaulting to the device meant a phone left in dark mode opened a coffee
 * journal in near-black, which is not what the app is for. Matching the
 * device is still on offer in Settings; it is just no longer assumed.
 */
function read(): ThemePreference {
  const stored = localStorage.getItem(STORAGE_KEY)
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'light'
}

function resolve(preference: ThemePreference): 'light' | 'dark' {
  if (preference !== 'system') return preference
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const THEME_COLORS = { light: '#f7f4ef', dark: '#151311' } as const

function apply(preference: ThemePreference): void {
  const resolved = resolve(preference)
  document.documentElement.dataset.theme = resolved

  // The status bar behind the notch takes its colour from theme-color. The
  // document ships two of them, media-scoped, so the very first paint is
  // right before this runs. Both must then be rewritten to the resolved
  // colour: stripping `media` from both while setting only the first left a
  // stray dark tag behind, and Safari honoured that one — a dark status bar
  // over a light page.
  const colour = THEME_COLORS[resolved]
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.removeAttribute('media')
    meta.content = colour
  })
}

/** Applied before React mounts so the first paint is already the right colour. */
export function initTheme(): void {
  apply(read())
}

const START_DELAY_KEY = 'brew:startDelay'

/** Seconds of lead-in offered before the clock starts. */
export const START_DELAY_OPTIONS = [0, 3, 5, 10] as const

/**
 * A pause between pressing Start and the clock running, so the kettle can be
 * in hand before the count begins. A device preference like the theme, so it
 * lives in local storage rather than in the brew record.
 */
export function useStartDelay() {
  const [seconds, setSeconds] = useState<number>(() => {
    const stored = Number(localStorage.getItem(START_DELAY_KEY))
    return (START_DELAY_OPTIONS as readonly number[]).includes(stored) ? stored : 0
  })

  const set = useCallback((next: number) => {
    localStorage.setItem(START_DELAY_KEY, String(next))
    setSeconds(next)
  }, [])

  return { startDelayS: seconds, setStartDelayS: set }
}

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(read)

  useEffect(() => {
    apply(preference)
    if (preference !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => apply('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [preference])

  const set = useCallback((next: ThemePreference) => {
    localStorage.setItem(STORAGE_KEY, next)
    setPreference(next)
  }, [])

  return { preference, setPreference: set }
}
