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

const THEME_COLORS = { light: '#f7f4ef', dark: '#120d0a' } as const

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
 * Long enough to get the kettle over the grounds. Starting the clock the
 * instant the button is pressed means every brew begins a beat late and the
 * first pour is never quite where the plan says it is.
 */
export const DEFAULT_START_DELAY_S = 3

/**
 * A pause between pressing Start and the clock running, so the kettle can be
 * in hand before the count begins. A device preference like the theme, so it
 * lives in local storage rather than in the brew record.
 */
export function useStartDelay() {
  const [seconds, setSeconds] = useState<number>(() => {
    const raw = localStorage.getItem(START_DELAY_KEY)
    // Absent and zero are different answers, and reading with Number() alone
    // makes them the same one: Number(null) is 0, which is a valid option, so
    // "never chose" would silently become "chose none" — and anyone who did
    // deliberately turn the lead-in off would have it handed back to them.
    if (raw === null) return DEFAULT_START_DELAY_S
    const stored = Number(raw)
    return (START_DELAY_OPTIONS as readonly number[]).includes(stored)
      ? stored
      : DEFAULT_START_DELAY_S
  })

  const set = useCallback((next: number) => {
    localStorage.setItem(START_DELAY_KEY, String(next))
    setSeconds(next)
  }, [])

  return { startDelayS: seconds, setStartDelayS: set }
}

const PLAN_VIEW_KEY = 'brew:planView'

export type PlanView = 'graph' | 'list'

/**
 * How a timed stage plan is shown while the brew runs: drawn as water against
 * the clock, or listed a row per stage. The graph is the default; the list is
 * there for anyone who would rather read weights than a shape. Kept per
 * device, like the start delay — it is about how somebody likes to look at
 * their counter, not about the brew.
 */
export function usePlanView() {
  const [view, setView] = useState<PlanView>(() => {
    try {
      return localStorage.getItem(PLAN_VIEW_KEY) === 'list' ? 'list' : 'graph'
    } catch {
      return 'graph'
    }
  })

  const set = useCallback((next: PlanView) => {
    try {
      localStorage.setItem(PLAN_VIEW_KEY, next)
    } catch {
      // Private mode: the choice holds for this visit and no longer.
    }
    setView(next)
  }, [])

  return { planView: view, setPlanView: set }
}

const VOICE_KEY = 'brew:voice'

/**
 * Whether the steps of a brew are said out loud (lib/voice.ts). On unless
 * muted: a voice nobody knows about is a feature nobody has, and the mute is
 * one tap away on the Brew tab and a switch in Settings. Only the mute is
 * stored, so "never chose" stays different from "chose quiet". About the
 * phone and where it is being used, like the theme, so it lives here and not
 * in the brew.
 */
export function useVoice() {
  const [on, setOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(VOICE_KEY) !== 'off'
    } catch {
      return true
    }
  })

  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.removeItem(VOICE_KEY)
      else localStorage.setItem(VOICE_KEY, 'off')
    } catch {
      // Private mode: the choice holds for this visit and no longer.
    }
    setOn(next)
  }, [])

  return { voiceOn: on, setVoiceOn: set }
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
