import { useEffect, useState } from 'react'

/**
 * A brief confirmation that something landed.
 *
 * Deliberately not a context: the places that need to say "saved" are often
 * unmounting as they say it — the log sheet closes on the same tick — so the
 * message has to outlive its sender. A module-level subscription does that
 * without threading a provider through every route.
 */

type Listener = (message: string) => void
const listeners = new Set<Listener>()

export function toast(message: string): void {
  for (const listener of listeners) listener(message)
}

export function useToast(): { message: string; shownAt: number } | null {
  const [current, setCurrent] = useState<{ message: string; shownAt: number } | null>(null)

  useEffect(() => {
    // shownAt keys the element, so a second toast restarts the animation
    // rather than sliding into a already-running one.
    const listener: Listener = (message) => setCurrent({ message, shownAt: Date.now() })
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  useEffect(() => {
    if (!current) return
    const timer = window.setTimeout(() => setCurrent(null), 1900)
    return () => window.clearTimeout(timer)
  }, [current])

  return current
}
