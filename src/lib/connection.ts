import { useEffect, useState } from 'react'

/**
 * Whether the app can actually reach the server.
 *
 * `navigator.onLine` alone is not that. It answers "is this device attached
 * to a network", which on café wifi that wants a login, or a train carriage
 * between masts, is true while nothing at all gets through. So the browser's
 * own events are taken as a hint and a read that reached Supabase — or
 * failed to — is taken as the answer.
 *
 * Being wrong in one direction costs more than the other: claiming to be
 * offline while a save is landing is confusing, so only a failure that looks
 * like the network sets this false, never a refusal from the server itself.
 */

type Listener = (online: boolean) => void

const listeners = new Set<Listener>()
let online = navigator.onLine

function set(next: boolean): void {
  if (next === online) return
  online = next
  for (const listener of listeners) listener(next)
}

/** A read reached Supabase and came back. */
export function reportReachable(): void {
  set(true)
}

/** A read did not, and it looked like the connection rather than the server. */
export function reportUnreachable(): void {
  set(false)
}

/**
 * Whether a failed request means "no connection" rather than "no".
 *
 * Every engine words it differently and none of them use a code. Safari's
 * "Load failed" is the one that matters most here, since that is what the
 * phones this runs on will say.
 */
export function looksOffline(error: unknown): boolean {
  if (!navigator.onLine) return true
  const message = error instanceof Error ? error.message : String(error)
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(
    message,
  )
}

// The browser notices the cable being pulled sooner than a request can time
// out, so it moves the state immediately. Coming back is only a hint: the
// next read that actually lands is what confirms it.
window.addEventListener('offline', () => set(false))
window.addEventListener('online', () => set(true))

export function useOnline(): boolean {
  const [value, setValue] = useState(online)

  useEffect(() => {
    // The state may have moved between this component rendering and its
    // effect running.
    setValue(online)
    const listener: Listener = (next) => setValue(next)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  return value
}
