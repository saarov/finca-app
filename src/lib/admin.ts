import { supabase } from './supabase'

/**
 * The admin screen's side of the database: who has an account, what has been
 * sent, and sending.
 *
 * Every call here is one of the functions in schema.sql's "Admin" block (and
 * `send_notice` from the block above it), and every one of those checks, on
 * the server and on each call, that the caller is an admin. Nothing in this
 * file is what keeps anybody out.
 *
 * ## None of it is kept
 *
 * These reads are not wrapped in `cached()` and nothing is written to
 * storage. The account list is other people's email addresses, and the read
 * cache is a copy of server data left on a phone on purpose: it has no
 * business holding that. It is also a screen for acting on what is true now —
 * who is in the app this minute — and a list from an hour ago is worse than
 * a spinner. Offline, the screen says it could not load.
 */

export type Reach = 'online' | 'all'

export interface Person {
  id: string
  email: string
  /** An unconfirmed address cannot sign in, so there is nobody to show a notice to. */
  confirmed: boolean
  joinedAt: string
  /** The last check-in, or null if the app has not been opened since it began checking in (v1.18). */
  lastSeenAt: string | null
  /** In the app now, as the server judges it: the same test a send applies. */
  online: boolean
  /** One of ours (the e2e and demo accounts). Left out of "everyone". */
  internal: boolean
  admin: boolean
  /** Has Work mode (the `cafe` role). False from a database from before it. */
  cafe: boolean
}

export interface Receipt {
  userId: string
  email: string | null
  seenAt: string | null
}

export interface SentNotice {
  id: string
  title: string
  body: string
  link: string | null
  linkLabel: string | null
  reach: Reach
  audience: 'everyone' | 'selected'
  expiresAt: string | null
  sentAt: string
  receipts: Receipt[]
}

/** A notice ready to go: what `send_notice` takes. */
export interface Outgoing {
  title: string
  body: string
  link: string | null
  linkLabel: string | null
  reach: Reach
  audience: 'everyone' | 'selected'
  recipients: string[]
  expiresAt: string | null
}

/** The database's own limits (schema.sql), so the form can count against them. */
export const TITLE_MAX = 80
export const BODY_MAX = 600
export const LINK_LABEL_MAX = 30

/**
 * Where a notice's button can lead.
 *
 * A list to pick from rather than a box to type a path into. The database
 * would refuse anything that is not a path inside the app, but a path that is
 * well-formed and goes nowhere — `/whatsnew` — is just as accepted and lands
 * everyone who taps it on the Brew tab wondering what they were meant to see.
 */
export const DESTINATIONS: { path: string; name: string }[] = [
  { path: '/whats-new', name: 'What’s new' },
  { path: '/', name: 'Brew' },
  { path: '/beans', name: 'Beans' },
  { path: '/history', name: 'History' },
  { path: '/settings', name: 'Settings' },
  { path: '/settings#grinders', name: 'Grinders' },
]

/** How long a notice goes on being shown to whoever has not opened it. */
export type Lifetime = '1h' | '1d' | '1w' | 'never'
export const LIFETIMES: { id: Lifetime; label: string; ms: number | null }[] = [
  { id: '1h', label: '1 hour', ms: 3_600_000 },
  { id: '1d', label: '1 day', ms: 86_400_000 },
  { id: '1w', label: '1 week', ms: 7 * 86_400_000 },
  { id: 'never', label: 'Until seen', ms: null },
]

/**
 * An online notice ends after an hour unless told otherwise; one for
 * everybody keeps until it is seen. The same defaults `npm run notify` has,
 * for the same reason: an online notice is about now, and the receipt nobody
 * picked up before closing the app should not surface tomorrow.
 */
export function defaultLifetime(reach: Reach): Lifetime {
  return reach === 'online' ? '1h' : 'never'
}

export function expiryFor(lifetime: Lifetime, from = Date.now()): string | null {
  const ms = LIFETIMES.find((l) => l.id === lifetime)?.ms ?? null
  return ms === null ? null : new Date(from + ms).toISOString()
}

/**
 * Who "everyone" is: every account that can sign in, less our own. Unconfirmed
 * addresses cannot open the app; the e2e and demo accounts could, and a
 * notice waiting on one is a sheet over whatever a check script taps next.
 */
export function everyone(people: Person[]): Person[] {
  return people.filter((p) => p.confirmed && !p.internal)
}

interface RpcError {
  message: string
  code?: string
}

function fail(error: RpcError): never {
  // 42501 is what every admin function raises for a caller who is not one.
  if (error.code === '42501') throw new Error('This account is not an admin.')
  throw new Error(error.message || 'The server did not answer.')
}

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null)

export async function loadPeople(): Promise<Person[]> {
  const { data, error } = await supabase.rpc('admin_people')
  if (error) fail(error)
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : []
  return rows.map((r) => ({
    id: String(r.id),
    email: text(r.email) ?? '',
    confirmed: r.confirmed === true,
    joinedAt: text(r.joined_at) ?? '',
    lastSeenAt: text(r.last_seen_at),
    online: r.online === true,
    internal: r.internal === true,
    admin: r.admin === true,
    cafe: r.cafe === true,
  }))
}

/** Gives Work mode to an account, or takes it away. The server writes only the `cafe` role. */
export async function setWork(id: string, on: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_set_work', { p_user: id, p_on: on })
  if (error) fail(error)
}

export async function loadSent(): Promise<SentNotice[]> {
  const { data, error } = await supabase.rpc('admin_notices')
  if (error) fail(error)
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : []
  return rows.map((r) => ({
    id: String(r.id),
    title: text(r.title) ?? '',
    body: text(r.body) ?? '',
    link: text(r.link),
    linkLabel: text(r.link_label),
    reach: r.reach === 'online' ? 'online' : 'all',
    audience: r.audience === 'selected' ? 'selected' : 'everyone',
    expiresAt: text(r.expires_at),
    sentAt: text(r.sent_at) ?? '',
    receipts: (Array.isArray(r.receipts) ? (r.receipts as Record<string, unknown>[]) : []).map((x) => ({
      userId: String(x.user_id),
      email: text(x.email),
      seenAt: text(x.seen_at),
    })),
  }))
}

async function call(notice: Outgoing, dryRun: boolean): Promise<{ id: string | null; recipients: string[] }> {
  const { data, error } = await supabase.rpc('send_notice', {
    p_title: notice.title,
    p_body: notice.body,
    p_recipients: notice.recipients,
    p_reach: notice.reach,
    p_audience: notice.audience,
    p_link: notice.link,
    p_link_label: notice.link ? notice.linkLabel : null,
    p_expires_at: notice.expiresAt,
    // Said every time, both ways. The function's own default is a dry run,
    // so leaving it out could only ever fail to send; but a send is not the
    // call to leave to a default.
    p_dry_run: dryRun,
  })
  if (error) fail(error)
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : []
  return {
    id: rows.length ? text(rows[0].notice) : null,
    recipients: rows.map((r) => String(r.recipient)),
  }
}

/**
 * Who would get this if it were sent this instant. Writes nothing.
 *
 * Asked of the same function a send uses, so for an online notice the answer
 * is the server's own judgement of who is in the app, not this screen's
 * half-minute-old list.
 */
export async function previewNotice(notice: Outgoing): Promise<string[]> {
  return (await call(notice, true)).recipients
}

/**
 * Send it. Answers with who it went to, which for an online notice can be
 * fewer than the preview said, or nobody: people leave. With nobody, nothing
 * was written and `id` is null.
 */
export async function sendNotice(notice: Outgoing): Promise<{ id: string | null; recipients: string[] }> {
  return call(notice, false)
}

/** Take a notice back. Whoever has not opened it never will. */
export async function recallNotice(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_recall_notice', { p_notice: id })
  if (error) fail(error)
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date. */
export function ago(iso: string, now = Date.now()): string {
  const then = Date.parse(iso)
  if (!Number.isFinite(then)) return ''
  const minutes = Math.floor((now - then) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  return new Date(then).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** "6 Oct, 22:44" — when a notice went out. */
export function stamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })}`
}
