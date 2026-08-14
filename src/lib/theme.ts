import { useCallback, useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'brew:theme'

function read(): ThemePreference {
  const stored = localStorage.getItem(STORAGE_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

function resolve(preference: ThemePreference): 'light' | 'dark' {
  if (preference !== 'system') return preference
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function apply(preference: ThemePreference): void {
  const resolved = resolve(preference)
  document.documentElement.dataset.theme = resolved
  // Keep the iOS status bar tint in step with the resolved theme.
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => meta.removeAttribute('media'))
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = resolved === 'dark' ? '#151311' : '#f7f4ef'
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
