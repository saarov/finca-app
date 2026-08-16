import { useEffect, useRef, useState } from 'react'

/**
 * Walks a number to its new value instead of replacing it.
 *
 * Derived figures — the water a ratio implies, the yield a dose implies —
 * change as a consequence of something the user did somewhere else on screen.
 * Snapping makes that look like a separate event; travelling makes it read as
 * the same one.
 *
 * Interrupting is the normal case, not the edge case: holding a stepper fires
 * a change every repeat, so each run starts from whatever is currently shown
 * rather than from the last settled value, and the number never jumps back to
 * catch up with itself.
 *
 * The app's reduced-motion rule lives in CSS and cannot reach an animation
 * driven by rAF, so this checks the query itself.
 */
export function useTicker(value: number, ms = 260): number {
  const [shown, setShown] = useState(value)
  // What is on screen right now, readable from inside the frame callback
  // without making the effect depend on it.
  const displayed = useRef(value)

  useEffect(() => {
    if (displayed.current === value) return

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      displayed.current = value
      setShown(value)
      return
    }

    const from = displayed.current
    const started = performance.now()
    let frame = 0

    const step = (now: number) => {
      const t = Math.min(1, (now - started) / ms)
      // Ease out cubic: quick to commit, unhurried to arrive.
      const eased = 1 - (1 - t) ** 3
      displayed.current = from + (value - from) * eased
      setShown(displayed.current)
      if (t < 1) frame = requestAnimationFrame(step)
      else displayed.current = value
    }

    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, ms])

  return shown
}
