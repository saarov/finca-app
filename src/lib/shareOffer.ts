import { useEffect, useState } from 'react'

/**
 * The offer to share a brew that has just been saved.
 *
 * A module-level subscription, for the same reason `toast.ts` is one: the log
 * sheet closes on the tick it saves, so whatever announces the save has to
 * outlive the thing that announced it.
 *
 * It is not a toast, though, and the difference is the whole point of it being
 * a separate file. A toast *reports* — it says the brew is safe and then gets
 * out of the way, because nothing is being asked. This *offers*, and an offer
 * that disappears while you are still reading it is worse than no offer: you
 * have been shown something you can no longer take. So it waits, on every
 * screen, until it is taken or dismissed.
 *
 * It does not survive a reload. A share offer is about the brew you just
 * finished, and finding one waiting the next morning would be a puzzle rather
 * than a convenience — which is why this holds an id in memory rather than
 * putting one in localStorage beside the session.
 */

type Listener = (brewId: string | null) => void
const listeners = new Set<Listener>()
let current: string | null = null

function publish() {
  for (const listener of listeners) listener(current)
}

/**
 * Offer to share the brew with this id.
 *
 * Only ever called on the path where the save actually reached the server: a
 * queued brew has no row to read yet, so a share screen for it would open on
 * an error. Offline, the brew is saved and that is all it says.
 */
export function offerShare(brewId: string): void {
  current = brewId
  publish()
}

export function clearShareOffer(): void {
  if (current === null) return
  current = null
  publish()
}

export function useShareOffer(): string | null {
  const [brewId, setBrewId] = useState<string | null>(current)
  useEffect(() => {
    const listener: Listener = (next) => setBrewId(next)
    listeners.add(listener)
    // Another mount may have changed it between render and effect.
    setBrewId(current)
    return () => {
      listeners.delete(listener)
    }
  }, [])
  return brewId
}
