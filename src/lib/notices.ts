import { useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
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
 * seconds while it is on screen, so with nothing else to go on an open phone
 * shows a notice within about half a minute of it being sent. A hidden app does not check in: it is not
 * being looked at, which is what online has to mean for a message addressed
 * to people who are. The server allows 75 seconds between stamps (schema.sql)
 * — two of these and some slack — so if this interval changes, that does too.
 *
 * ## Told at once, as well
 *
 * Half a minute is a long time to wait for something somebody just sent, so
 * while the app is on screen it also holds a socket open (Supabase Realtime)
 * and listens on one topic. When a notice is sent or recalled, the database
 * says so there (the trigger on `notices`, schema.sql), and every open phone
 * checks in straight away instead of at its next half minute.
 *
 * The signal says nothing but "something changed": no notice, no name, not
 * who it was for. A phone that hears it asks the question it would have asked
 * anyway and gets the answer it would have got, so who sees what is still
 * decided by the receipts and nothing else. It is one topic for everybody
 * for that reason — a topic per person would put account ids on the wire to
 * save a request that costs nothing.
 *
 * It is an accelerator and never the delivery. iOS drops a hidden app's
 * socket without telling it, and a notice that depended on one would be
 * missed by exactly the phones that had been in a pocket. So the half-minute
 * check-in stays, the socket is closed when the app is hidden and opened
 * afresh when it comes back rather than trusted to have survived, and a
 * socket that is refused or times out is dropped until the next half minute
 * rather than retried on the library's own schedule of every few seconds.
 * With it down, the app is exactly what it was before it existed.
 *
 * Only signed-in accounts may listen and no phone may speak on the topic: a
 * policy on Realtime's own table for the first, the absence of one for the
 * second (schema.sql). A signal skips the gap that spaces ordinary check-ins
 * apart, since the point of it is not to wait; nothing but the database can
 * raise one, so there is no stream of them to be throttled against.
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
/** Where the database says a notice was sent or recalled. The same word as in schema.sql. */
const SIGNAL_TOPIC = 'notices'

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
/**
 * A signal arrived while a check-in was in the air. That request may have
 * been asked a moment before the notice existed and will come back without
 * it, so one more is owed the moment it lands.
 */
let owed = false

/** The socket's subscription, while the app is on screen and it is up. */
let channel: RealtimeChannel | null = null
/**
 * The last hang-up, still in progress or done. The client hands back the
 * same channel object for the same topic for as long as it holds one, so a
 * new subscription made while the old one is still leaving would be the old
 * one, half closed. Listening again waits for this.
 */
let leaving: Promise<unknown> = Promise.resolve()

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

/**
 * `signalled` is a check-in the database asked for: it does not wait out the
 * gap, and if one is already in the air it queues another behind it.
 */
async function checkIn(signalled = false): Promise<void> {
  if (!owner || document.hidden) return
  // A false is a false, and a request that cannot leave the phone takes
  // seconds to admit it. A true proves nothing, so the call is simply tried.
  if (!navigator.onLine) return
  if (flying === generation) {
    if (signalled) owed = true
    return
  }
  if (!signalled && Date.now() - lastCheckAt < MIN_GAP_MS) return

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
    if (owed && mine === generation) {
      owed = false
      void checkIn(true)
    }
  }
}

/**
 * Open the socket and listen for the database's signal.
 *
 * Asked for freely — on start, on every return to the front, on every half
 * minute — and does nothing if it is already listening, which is what makes
 * the half-minute call the retry after a refusal.
 */
function listen(): void {
  const mine = generation
  void leaving.then(() => {
    if (channel || mine !== generation || !owner || document.hidden) return
    const next = supabase.channel(SIGNAL_TOPIC, { config: { private: true } })
    channel = next
    next
      .on('broadcast', { event: '*' }, () => void checkIn(true))
      .subscribe((status) => {
        // Refused (the policy is not there, or the token is not good) or
        // never answered. Left alone, the client would try again within
        // seconds and keep trying; dropped, the next half minute does.
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') hangUp(next)
      })
  })
}

function hangUp(which: RealtimeChannel | null = channel): void {
  if (!which) return
  if (channel === which) channel = null
  leaving = leaving.then(() => supabase.removeChannel(which)).catch(() => {})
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
  owed = false

  const onVisibility = () => {
    if (document.hidden) {
      // Not trusted to survive being hidden, so not asked to.
      hangUp()
      return
    }
    void checkIn()
    listen()
  }
  const onOnline = () => void checkIn()
  const tick = () => {
    void checkIn()
    listen()
  }

  void checkIn()
  listen()
  const interval = window.setInterval(tick, CHECK_IN_MS)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('online', onOnline)

  return () => {
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('online', onOnline)
    hangUp()
    generation += 1
    owner = null
    seen = []
    owed = false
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
