import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'

/**
 * Notices: a message from the owner, shown inside the app.
 *
 * Sent from the owner's Mac (`npm run notify`), to everyone or to named
 * people. The server keeps one receipt per person who is to see it, and this
 * module is the phone's half: say "I am here", ask what is waiting, and
 * remember what has been dismissed. When to put one on screen is not decided
 * here but in `components/NoticeSheet.tsx`, which is the part that knows
 * whether a brew is running.
 *
 * ## One call, twice a minute
 *
 * `check_in()` does two things in one request: it stamps this account as
 * being in the app right now, and it answers with the notices this account
 * has not seen. They are one call on purpose. A notice can be sent to "whoever
 * is online", and online is nothing more than a recent stamp — so the people
 * the server counts as online are exactly the people about to be handed
 * whatever was sent, by the same request that made them count.
 *
 * It runs when the app opens, when it comes back to the front, and every 30
 * seconds while it is on screen, so an open phone shows a notice within about
 * half a minute of it being sent. A hidden app does not check in: it is not
 * being looked at, which is what online has to mean for a message addressed
 * to people who are. The server allows 75 seconds between stamps (schema.sql)
 * — two of these and some slack — so if this interval changes, that does too.
 *
 * A websocket would deliver in under a second and is the plan for later. It
 * is an accelerator, though, not a replacement: iOS drops a hidden app's
 * socket without telling it, and a notice that depended on one would be
 * missed by exactly the phones that had been in a pocket. The receipts are
 * the truth and asking for them is how the app learns it; a socket would
 * only say "ask now".
 *
 * ## Nothing here is kept for offline
 *
 * The answer is not wrapped in `cached()` and not written anywhere. A notice
 * read back from yesterday's cache could be one that has since expired, been
 * recalled, or been dismissed on another phone, and a pop-up is a poor thing
 * to be wrong about. With no connection there is simply nothing waiting.
 *
 * It does not touch `lib/connection.ts` either. A failed check-in says
 * nothing a failed read would not say sooner, and it must never be the reason
 * the app claims to be offline.
 *
 * ## Dismissed is remembered on the phone as well
 *
 * Dismissing a notice marks the receipt seen on the server, which is what
 * stops it on every other device. That request can fail — the lift, the
 * tunnel — and a notice that came back because of it would be an
 * announcement that will not take no for an answer. So the id is written
 * down here first, a notice whose id is written down is never shown, and
 * each later check-in that still lists it tries the mark again.
 *
 * The list is kept per account. Two people can share a phone, a notice sent
 * to both has one id, and the second must not lose it because the first
 * closed it.
 */

export interface Notice {
  id: string
  title: string
  body: string
  /** A path inside the app that the sheet offers to open, or null. */
  link: string | null
  /** What the button that opens it says. Null means the sheet's own wording. */
  linkLabel: string | null
  /** When it stops being worth showing, in ms since the epoch. Null: never. */
  expiresAt: number | null
}

const CHECK_IN_MS = 30_000
/** Resumes arrive in bursts — the app switcher, the lock screen, a share sheet. */
const MIN_GAP_MS = 5_000

const SEEN_KEY = 'finca:noticesSeen'
/** Far more than will ever be outstanding at once; it only has to outlive a failed mark. */
const SEEN_KEPT = 40

/**
 * The same shape the database insists on. Checked again here because the
 * sheet hands this to the router, and "it came from our own server" is not a
 * reason to navigate wherever a string says.
 */
const IN_APP_PATH = /^\/([A-Za-z0-9_-]+\/?)*(#[A-Za-z0-9_-]+)?$/

let owner: string | null = null
let waiting: Notice[] = []
let seen: string[] = []
let lastCheckAt = 0
/**
 * Which start a request belongs to. Signing out and in again, or StrictMode
 * mounting twice, can leave an answer in the air for an account that is no
 * longer the one on screen; it is dropped rather than shown to the next.
 */
let generation = 0
/**
 * The start whose request is in the air, or null. A generation rather than a
 * flag, because "one is already out" must not be true of a request this
 * start will throw away: with a plain flag, a second start found the first
 * one's request in flight, skipped its own, then dropped that answer as not
 * its own, and nothing was asked again for half a minute.
 */
let flying: number | null = null

const listeners = new Set<() => void>()

function publish(next: Notice[]): void {
  // Every check-in answers with a fresh array, and nearly every one says the
  // same thing as the last. Keeping the old array when nothing changed is
  // what stops the sheet's timers restarting twice a minute.
  if (next.length === waiting.length && next.every((n, i) => same(n, waiting[i]))) return
  waiting = next
  for (const listener of listeners) listener()
}

function same(a: Notice, b: Notice): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.body === b.body &&
    a.link === b.link &&
    a.linkLabel === b.linkLabel &&
    a.expiresAt === b.expiresAt
  )
}

function loadSeen(user: string): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null') as { user?: unknown; ids?: unknown } | null
    if (!kept || kept.user !== user || !Array.isArray(kept.ids)) return []
    return kept.ids.filter((id): id is string => typeof id === 'string')
  } catch {
    return []
  }
}

function rememberSeen(id: string): void {
  if (seen.includes(id)) return
  seen = [...seen, id].slice(-SEEN_KEPT)
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ user: owner, ids: seen }))
  } catch {
    // Private mode. It is still remembered for as long as this page lives,
    // and the server's own mark is what matters past that.
  }
}

function parse(row: unknown): Notice | null {
  if (typeof row !== 'object' || row === null) return null
  const r = row as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.title !== 'string' || typeof r.body !== 'string') return null
  if (!r.title.trim() || !r.body.trim()) return null

  const expires = typeof r.expires_at === 'string' ? Date.parse(r.expires_at) : NaN
  const link = typeof r.link === 'string' && IN_APP_PATH.test(r.link) ? r.link : null
  return {
    id: r.id,
    title: r.title.trim(),
    body: r.body.trim(),
    link,
    // A label with nothing to open is not a button.
    linkLabel: link && typeof r.link_label === 'string' && r.link_label.trim() ? r.link_label.trim() : null,
    expiresAt: Number.isFinite(expires) ? expires : null,
  }
}

/** Tell the server it was dismissed. Quiet either way: see the note on `seen` above. */
async function confirmSeen(id: string): Promise<void> {
  try {
    await supabase.rpc('mark_notice_seen', { p_notice: id })
  } catch {
    // The next check-in that still lists it tries again.
  }
}

async function checkIn(): Promise<void> {
  if (!owner || document.hidden) return
  // A false is a false, and a request that cannot leave the phone takes
  // seconds to admit it. A true proves nothing, so the call is simply tried.
  if (!navigator.onLine) return
  if (flying === generation || Date.now() - lastCheckAt < MIN_GAP_MS) return

  lastCheckAt = Date.now()
  const mine = generation
  flying = mine
  try {
    const { data, error } = await supabase.rpc('check_in')
    if (mine !== generation) return
    // A refusal is as quiet as no connection. The likeliest is a database
    // that does not have the function yet, and that is not the user's news.
    if (error || !Array.isArray(data)) return

    const next: Notice[] = []
    for (const row of data) {
      const notice = parse(row)
      if (!notice) continue
      if (seen.includes(notice.id)) void confirmSeen(notice.id)
      else next.push(notice)
    }
    publish(next)
  } catch {
    // supabase-js answers with an error rather than throwing, but a pop-up
    // nobody is waiting for is not worth an unhandled rejection if it does.
  } finally {
    if (flying === mine) flying = null
  }
}

/**
 * Begin checking in as this account. Returns the way to stop, which also
 * forgets whatever was waiting: it belonged to whoever just left.
 */
export function startNotices(user: string): () => void {
  generation += 1
  owner = user
  seen = loadSeen(user)
  lastCheckAt = 0

  const onVisible = () => {
    if (!document.hidden) void checkIn()
  }
  const onOnline = () => void checkIn()

  void checkIn()
  const interval = window.setInterval(() => void checkIn(), CHECK_IN_MS)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)

  return () => {
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onOnline)
    generation += 1
    owner = null
    seen = []
    publish([])
  }
}

/** Dismissed: never shown again on this phone, and marked seen for the others. */
export function dismissNotice(id: string): void {
  rememberSeen(id)
  publish(waiting.filter((n) => n.id !== id))
  void confirmSeen(id)
}

/** Whether a notice is still worth showing, by the phone's own clock. */
export function current(notice: Notice): boolean {
  return notice.expiresAt === null || notice.expiresAt > Date.now()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Everything waiting for this account, oldest first. */
export function useNotices(): Notice[] {
  return useSyncExternalStore(subscribe, () => waiting)
}
