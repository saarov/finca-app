/**
 * The brew saved most recently in this session, until History has shown it.
 *
 * Saving happens on the Brew tab and the new entry is seen later, on another
 * screen, so the two need somewhere to meet. A module variable is enough: it
 * only has to survive a tab switch, and a reload is a fresh start in which
 * nothing is new any more.
 */
let fresh: string | null = null

export function markFresh(id: string): void {
  fresh = id
}

/** The id to highlight, once. Reading it spends it. */
export function takeFresh(): string | null {
  const id = fresh
  fresh = null
  return id
}
