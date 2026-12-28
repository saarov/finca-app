/**
 * Sends a notice: a message that pops up inside the app, as a sheet.
 *
 * Not the email — that is `npm run announce`. This writes to the database and
 * the app shows it (src/lib/notices.ts, components/NoticeSheet.tsx); the
 * schema.sql block headed "Notices" is the other half and says how.
 *
 *   npm run notify -- --title "…" --body "…" --to everyone --reach all
 *   npm run notify -- --file announcements/notice.txt --to a@x.com,b@y.com --reach online
 *       A dry run, as written: who would get it, and nothing sent.
 *       Add --send to send.
 *
 *   npm run notify -- --list            the last ten, and who has seen each
 *   npm run notify -- --recall <id>     take one back; whoever has not opened it never will
 *
 * The two choices that have to be made every time, so neither has a default:
 *
 *   --to     everyone, or addresses separated by commas
 *   --reach  all     everyone chosen; someone not in the app sees it when they next open it
 *            online  only whoever is in the app right now. Someone who is away never sees
 *                    it, however soon they come back.
 *
 * And the ones that have:
 *
 *   --link /whats-new         a path inside the app, offered as a button
 *   --link-label "Show me"    what that button says (30 characters at most)
 *   --expires 1h              30m, 2h, 3d, or never. An online notice gets an hour unless
 *                             told otherwise; an `all` notice keeps until it is seen.
 *
 * `--file` reads the title from the first line and the body from the rest,
 * which is kinder than quoting paragraphs in a shell. Paragraphs are
 * separated by a blank line. The body is plain text: 600 characters, no
 * markup, no links in it.
 *
 * Who "everyone" is: every account with a confirmed address, less the e2e and
 * demo accounts, which are ours and whose check scripts would find a sheet
 * over whatever they were about to tap. Name one of those with --to and it is
 * sent to like anyone else, which is how to try a notice before sending it.
 *
 * "In the app right now" is decided by the database in the same statement
 * that writes the notice, not here: the dry run asks the same function the
 * send uses, so its list is what a send at that instant would reach. People
 * come and go, so a send a minute later may differ.
 *
 * A phone holds a notice back while a brew is running and shows it once the
 * brew is saved or discarded. That is the app's doing; nothing here waits.
 *
 * Reads the user list and writes with the service-role key from .e2e.local,
 * like the other scripts. That key never leaves this machine.
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { isAbsolute } from 'node:path'
import { serviceHeaders } from './service-headers.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

const args = process.argv.slice(2)
const has = (flag) => args.includes(flag)
const opt = (flag) => {
  const at = args.indexOf(flag)
  const value = at === -1 ? undefined : args[at + 1]
  return value === undefined || value.startsWith('--') ? undefined : value
}
const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const read = async (f) => readFile(isAbsolute(f) ? f : ROOT + f, 'utf8').catch(() => '')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()

const e2e = await read('.e2e.local')
const test = await read('.test.local')
const app = await read('.env.local')
const URL_ = val(app, 'VITE_SUPABASE_URL')
const SERVICE = val(e2e, 'SUPABASE_SERVICE_ROLE')
if (!URL_ || !SERVICE) fail('Missing a key: need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE.')

const headers = { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' }
const mask = (e) => e.replace(/^(.).*(.)@/, '$1***$2@')

/** A request to the database, as the service role. Stops on anything but a 2xx. */
async function db(path, init = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } })
  const text = await r.text()
  const body = text ? JSON.parse(text) : null
  if (!r.ok) {
    // PGRST202 and PGRST205 are "no such function" and "no such table": the
    // schema block has not been applied to this database yet.
    if (r.status === 404 || /PGRST20[25]/.test(body?.code ?? '')) {
      fail('The database does not have notices yet. Apply the "Notices" block of supabase/schema.sql first.')
    }
    fail(`The database refused (${r.status}): ${body?.message ?? text}`)
  }
  return body
}

/**
 * Every account, read once and only when something needs it: a notice with a
 * title too long should be told so before anything is asked of the server.
 */
const users = []
const emailOf = new Map()
async function loadUsers() {
  if (users.length) return
  for (let page = 1; ; page++) {
    const r = await fetch(`${URL_}/auth/v1/admin/users?page=${page}&per_page=200`, { headers })
    if (!r.ok) fail(`Could not list users (${r.status}).`)
    const j = await r.json()
    users.push(...j.users)
    if (j.users.length < 200) break
  }
  for (const u of users) emailOf.set(u.id, (u.email || '').toLowerCase())
}
const who = (id) => mask(emailOf.get(id) ?? 'an account since deleted')

/* --list ------------------------------------------------------------------- */

const when = (iso) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

async function recent() {
  return db(
    'notices?select=id,title,reach,audience,expires_at,created_at,notice_receipts(user_id,seen_at)&order=created_at.desc&limit=10',
  )
}

if (has('--list')) {
  await loadUsers()
  const notices = await recent()
  if (!notices.length) console.log('No notices have been sent.')
  for (const n of notices) {
    const receipts = n.notice_receipts
    const seen = receipts.filter((r) => r.seen_at).length
    const expired = n.expires_at && new Date(n.expires_at) < new Date()
    console.log(`\n${n.id.slice(0, 8)}  ${when(n.created_at)}  "${n.title}"`)
    console.log(
      `  to ${n.audience}, reach ${n.reach}` +
        (n.expires_at ? `, ${expired ? 'expired' : 'expires'} ${when(n.expires_at)}` : '') +
        `. Seen by ${seen} of ${receipts.length}.`,
    )
    for (const r of receipts) console.log(`    ${r.seen_at ? 'seen   ' : expired ? 'missed ' : 'waiting'}  ${who(r.user_id)}`)
  }
  process.exit(0)
}

/* --recall ----------------------------------------------------------------- */

if (has('--recall')) {
  const given = opt('--recall')
  if (!given) fail('Recall which? Give the id from --list: --recall 1a2b3c4d')
  // A prefix is enough, and is what --list prints. It is matched against the
  // recent ones rather than sent as a pattern, so a short prefix can only
  // ever pick out one notice or none.
  const matches = (await recent()).filter((n) => n.id.startsWith(given.toLowerCase()))
  if (matches.length !== 1) {
    fail(matches.length ? `"${given}" matches ${matches.length} notices. Give more of the id.` : `No recent notice starts with "${given}".`)
  }
  const [n] = matches
  const unseen = n.notice_receipts.filter((r) => !r.seen_at).length
  if (!has('--send')) {
    console.log(`Would recall "${n.title}" (${n.id.slice(0, 8)}): ${unseen} of ${n.notice_receipts.length} have not opened it and never would.`)
    console.log('\nDry run. Nothing changed. Add --send to recall it.')
    process.exit(0)
  }
  // The receipts go with it (on delete cascade). A phone showing it at this
  // moment keeps showing it until it is dismissed; nothing reaches in to
  // close a sheet somebody is reading.
  await db(`notices?id=eq.${n.id}`, { method: 'DELETE' })
  console.log(`Recalled "${n.title}". ${unseen} had not opened it.`)
  process.exit(0)
}

/* The message -------------------------------------------------------------- */

let title = opt('--title')
let body = opt('--body')
const file = opt('--file')
if (file) {
  const text = (await read(file)).replace(/\r\n/g, '\n').trim()
  if (!text) fail(`Nothing to read in ${file}.`)
  const [first, ...rest] = text.split('\n')
  title = title ?? first.trim()
  body = body ?? rest.join('\n').trim()
}
title = title?.trim()
body = body?.trim()
if (!title || !body) fail('A notice needs a title and a body: --title and --body, or --file. See the top of scripts/notify.mjs.')
// The database checks all of these too. Said here so a dry run says them,
// rather than a send finding out.
if (title.length > 80) fail(`The title is ${title.length} characters; 80 is the most.`)
if (body.length > 600) fail(`The body is ${body.length} characters; 600 is the most.`)

const link = opt('--link') ?? null
const linkLabel = opt('--link-label')?.trim() || null
if (link && !/^\/([A-Za-z0-9_-]+\/?)*(#[A-Za-z0-9_-]+)?$/.test(link)) fail('--link is a path inside the app, like /whats-new or /settings#grinders.')
if (linkLabel && !link) fail('--link-label needs a --link to open.')
if (linkLabel && linkLabel.length > 30) fail(`The link label is ${linkLabel.length} characters; 30 is the most.`)

const reach = opt('--reach')
if (reach !== 'online' && reach !== 'all') {
  fail('Say who it is for: --reach all (everyone chosen, whenever they next open the app) or --reach online (only whoever is in it now).')
}

const to = opt('--to')
if (!to) fail('Say who it goes to: --to everyone, or --to a@x.com,b@y.com')

/* When it stops ------------------------------------------------------------ */

const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000 }
const expires = opt('--expires') ?? (reach === 'online' ? '1h' : 'never')
let expiresAt = null
if (expires !== 'never') {
  const m = expires.match(/^(\d+)([mhd])$/)
  if (!m || Number(m[1]) < 1) fail('--expires is a number and a unit: 30m, 2h, 3d, or never.')
  expiresAt = new Date(Date.now() + Number(m[1]) * UNIT_MS[m[2]]).toISOString()
}

/* Who ---------------------------------------------------------------------- */

await loadUsers()
const ours = new Set(
  [val(e2e, 'E2E_EMAIL'), val(test, 'TEST_EMAIL'), val(test, 'E2E_EMAIL')].filter(Boolean).map((s) => s.toLowerCase()),
)
const confirmed = (u) => Boolean(u.email_confirmed_at || u.confirmed_at)

let recipients = []
let audience
let chosenNote
if (to === 'everyone') {
  audience = 'everyone'
  const skipped = { unconfirmed: 0, ours: 0 }
  for (const u of users) {
    const email = (u.email || '').toLowerCase()
    if (!email) continue
    if (!confirmed(u)) { skipped.unconfirmed++; continue }
    if (ours.has(email)) { skipped.ours++; continue }
    recipients.push(u.id)
  }
  chosenNote = `everyone: ${recipients.length} accounts (left out: ${skipped.unconfirmed} unconfirmed, ${skipped.ours} ours)`
} else {
  audience = 'selected'
  const named = [...new Set(to.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))]
  const byEmail = new Map(users.map((u) => [(u.email || '').toLowerCase(), u]))
  // All or nothing. A notice that quietly went to three of the four people
  // named is worse than one that did not go.
  const unknown = named.filter((e) => !byEmail.has(e))
  if (unknown.length) fail(`No account with: ${unknown.join(', ')}`)
  const cannot = named.filter((e) => !confirmed(byEmail.get(e)))
  if (cannot.length) fail(`Not confirmed, so cannot sign in to see it: ${cannot.join(', ')}`)
  recipients = named.map((e) => byEmail.get(e).id)
  chosenNote = `${recipients.length} named`
}
if (!recipients.length) fail('Nobody to send to.')

/* Dry run, then send ------------------------------------------------------- */

const call = (overrides) =>
  db('rpc/send_notice', {
    method: 'POST',
    body: JSON.stringify({
      p_title: title,
      p_body: body,
      p_recipients: recipients,
      p_reach: reach,
      p_audience: audience,
      p_link: link,
      p_link_label: linkLabel,
      p_expires_at: expiresAt,
      p_dry_run: true,
      ...overrides,
    }),
  })

console.log(`\n  ${title}\n`)
for (const line of body.split('\n')) console.log(`  ${line}`)
if (link) console.log(`\n  [ ${linkLabel ?? 'Take a look'} ]  opens ${link}`)
console.log(`\nTo ${chosenNote}.`)
console.log(
  reach === 'online'
    ? 'Reach: online. Only whoever is in the app right now; anyone away never sees it.'
    : 'Reach: all. Whoever is away sees it when they next open the app.',
)
console.log(expiresAt ? `Stops being shown ${when(expiresAt)}.` : 'Keeps until it is seen.')

if (!has('--send')) {
  // Asked as an online notice whatever the reach, because "who is in the app
  // now" is worth knowing either way: for `all` it is who sees it within the
  // half minute, and the rest see it whenever they next open the app.
  const online = (await call({ p_reach: 'online' })).map((r) => r.recipient)
  if (reach === 'online') {
    console.log(`\nRight now it would reach ${online.length} of ${recipients.length}:`)
    for (const id of online) console.log(`  ${who(id)}`)
    if (!online.length) console.log('  nobody is in the app, so a send now would send nothing')
  } else {
    console.log(`\nIt would reach all ${recipients.length}. In the app right now, ${online.length}:`)
    for (const id of online) console.log(`  ${who(id)}`)
    const away = recipients.filter((id) => !online.includes(id))
    if (away.length) console.log(`When they next open it, ${away.length}:`)
    for (const id of away) console.log(`  ${who(id)}`)
  }
  console.log('\nDry run. Nothing sent. Add --send to send.')
  process.exit(0)
}

const sent = await call({ p_dry_run: false })
if (!sent.length) {
  console.log('\nNobody chosen is in the app right now. Nothing was sent.')
  process.exit(0)
}
console.log(`\nSent to ${sent.length}, as ${sent[0].notice.slice(0, 8)}:`)
for (const r of sent) console.log(`  ${who(r.recipient)}`)
console.log('\nAn open app shows it within half a minute, or once a brew in progress is finished.')
console.log(`To see who has opened it: npm run notify -- --list.  To take it back: npm run notify -- --recall ${sent[0].notice.slice(0, 8)} --send`)
