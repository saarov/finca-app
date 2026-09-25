import { useEffect, useState } from 'react'

/**
 * The fact the carafe just poured, for the popup in App's fixed stack.
 *
 * The mark that is tapped lives in the Brew screen's header and the popup
 * lives in the stack above the tab bar, which is the only place anything is
 * allowed to float — so, like `toast.ts` and `shareOffer.ts`, the two meet in
 * a module-level subscription rather than through the tree.
 */

/** How long a fact stays up. The popup's draining line runs for exactly this. */
export const FACT_MS = 5000

export interface Fact {
  text: string
  index: number
  total: number
  /** Advance to the next fact, or close after the last. */
  next: () => void
}

type Listener = (fact: Fact | null) => void
const listeners = new Set<Listener>()
let current: Fact | null = null

export function showFact(fact: Fact | null): void {
  current = fact
  for (const listener of listeners) listener(current)
}

export function useFunFact(): Fact | null {
  const [fact, setFact] = useState<Fact | null>(current)
  useEffect(() => {
    listeners.add(setFact)
    return () => {
      listeners.delete(setFact)
    }
  }, [])
  return fact
}
