import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Wall-clock timer.
 *
 * Elapsed time is always derived from `Date.now() - startedAt - pausedTotal`,
 * never accumulated tick by tick. `setInterval` drifts, and mobile browsers
 * throttle or suspend timers outright when the tab is backgrounded — locking
 * the phone mid-pour would otherwise freeze the count.
 *
 * The whole state is a plain serialisable object so the caller can mirror it
 * into storage and restore a brew that was interrupted.
 */

export type TimerState =
  | { status: 'idle' }
  | { status: 'running'; startedAt: number; pausedTotal: number }
  | { status: 'paused'; startedAt: number; pausedTotal: number; pausedAt: number }

export const IDLE_TIMER: TimerState = { status: 'idle' }

export function elapsedMsOf(state: TimerState, now: number): number {
  switch (state.status) {
    case 'idle':
      return 0
    case 'running':
      return Math.max(0, now - state.startedAt - state.pausedTotal)
    case 'paused':
      return Math.max(0, state.pausedAt - state.startedAt - state.pausedTotal)
  }
}

export interface Timer {
  state: TimerState
  /** Advances in 100ms steps — the finest resolution the UI actually shows. */
  elapsedMs: number
  running: boolean
  started: boolean
  /**
   * `at` back-dates the start to a moment already past. The scale uses it:
   * it confirms a pour a reading or two after the water first lands, and the
   * brew began at the first of them, not when the app was sure.
   */
  start: (at?: number) => void
  /**
   * `at` back-dates the pause the same way: the scale sees the dripper come
   * off a few seconds after it did, and the brew ended then.
   */
  pause: (at?: number) => void
  resume: () => void
  /**
   * Takes a pause back as if it had never happened, the time since counted
   * as brewing. For a stop the scale got wrong; Resume, which leaves the
   * paused time out, is for a pause somebody meant.
   */
  unpause: () => void
  reset: () => void
  restore: (state: TimerState) => void
}

export function useTimer(onChange?: (state: TimerState) => void): Timer {
  const [state, setState] = useState<TimerState>(IDLE_TIMER)
  const [elapsedMs, setElapsedMs] = useState(0)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const stateRef = useRef(state)
  stateRef.current = state

  const update = useCallback((next: TimerState) => {
    stateRef.current = next
    setState(next)
    setElapsedMs(elapsedMsOf(next, Date.now()))
    onChangeRef.current?.(next)
  }, [])

  // Render loop. Only commits when the displayed decisecond actually changes,
  // so a 60Hz rAF does not cause 60 React renders a second.
  useEffect(() => {
    if (state.status !== 'running') {
      setElapsedMs(elapsedMsOf(state, Date.now()))
      return
    }
    let frame = 0
    let lastDecisecond = -1
    const tick = () => {
      const ms = elapsedMsOf(state, Date.now())
      const decisecond = Math.floor(ms / 100)
      if (decisecond !== lastDecisecond) {
        lastDecisecond = decisecond
        setElapsedMs(ms)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [state])

  // rAF stops while the tab is hidden; resync the moment it comes back so the
  // display never shows a stale number.
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) setElapsedMs(elapsedMsOf(state, Date.now()))
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [state])

  useWakeLock(state.status === 'running')

  const start = useCallback(
    (at?: number) => {
      const now = Date.now()
      update({ status: 'running', startedAt: Math.min(at ?? now, now), pausedTotal: 0 })
    },
    [update],
  )

  // Transitions read the live state from a ref rather than from a functional
  // setState updater: the updater must stay pure, and notifying the persistence
  // callback from inside one would fire twice under StrictMode.
  const pause = useCallback(
    (at?: number) => {
      const prev = stateRef.current
      if (prev.status !== 'running') return
      const now = Date.now()
      // Never before the brew started, nor before time already paused out.
      const floor = prev.startedAt + prev.pausedTotal
      update({ ...prev, status: 'paused', pausedAt: Math.max(floor, Math.min(at ?? now, now)) })
    },
    [update],
  )

  const unpause = useCallback(() => {
    const prev = stateRef.current
    if (prev.status !== 'paused') return
    update({ status: 'running', startedAt: prev.startedAt, pausedTotal: prev.pausedTotal })
  }, [update])

  const resume = useCallback(() => {
    const prev = stateRef.current
    if (prev.status !== 'paused') return
    update({
      status: 'running',
      startedAt: prev.startedAt,
      pausedTotal: prev.pausedTotal + (Date.now() - prev.pausedAt),
    })
  }, [update])

  const reset = useCallback(() => update(IDLE_TIMER), [update])

  const restore = useCallback((next: TimerState) => {
    stateRef.current = next
    setState(next)
    setElapsedMs(elapsedMsOf(next, Date.now()))
  }, [])

  return {
    state,
    elapsedMs,
    running: state.status === 'running',
    started: state.status !== 'idle',
    start,
    pause,
    resume,
    unpause,
    reset,
    restore,
  }
}

/** Keeps the screen awake mid-brew. Silently absent on browsers without it. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let sentinel: WakeLockSentinel | null = null
    let cancelled = false

    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (cancelled) {
          void lock.release()
          return
        }
        sentinel = lock
      } catch {
        // Denied, or the document lost visibility mid-request. Not worth surfacing.
      }
    }

    // The OS drops the lock whenever the page is hidden; take it again on return.
    const onVisible = () => {
      if (!document.hidden && !sentinel) void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void sentinel?.release().catch(() => {})
      sentinel = null
    }
  }, [active])
}
