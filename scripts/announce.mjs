/**
 * Sends the announcement named by CAMPAIGN, announcements/<name>.{html,txt}, to
 * everyone with a confirmed account, one message each, so nobody sees anyone
 * else's address.
 *
 *   npm run announce                dry run: counts and masked addresses, sends nothing
 *   npm run announce -- --send      sends, a few seconds apart
 *   npm run announce -- --send --only you@example.com    one address, for a last check
 *   … --only you@example.com --again    the same, to an address that has had it already
 *
 * Who is left out, and why:
 *   - accounts whose email is not confirmed, unless the owner has named one in
 *     announcements/include.local, an address to a line (a `.local` file, so
 *     nobody's address is committed)
 *   - the e2e and demo accounts, which are ours
 *   - SKIP_DOMAINS, addresses that look throwaway. Mail to a domain that does
 *     not exist bounces, and bounces count against the sender's reputation,
 *     which is the one thing a young sending domain cannot afford.
 *
 * Nobody is emailed twice: every send is written to the log before the next
 * one starts, so a crash halfway, or a second run, picks up where it stopped.
 * The log is a `.local` file and therefore gitignored. Each announcement has
 * its own, so a new one reaches the people who had the last.
 *
 * It will not send while a picture in the email is missing from the web. The
 * site answers any address it does not know with the app's own page and a 200,
 * so what is checked is that a picture came back, not that something did.
 *
 * Reads the user list with the service-role key from .e2e.local, like the other
 * scripts. That key never leaves this machine; only the Resend key is used to
 * send, and it sends as hello@fincacafe.casa.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { serviceHeaders } from './service-headers.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const CAMPAIGN = 'recipe-library'
const FROM = 'Saar from Finca <hello@fincacafe.casa>'
const REPLY_TO = 'hello@fincacafe.casa'
const SKIP_DOMAINS = new Set(['beiwoh.com', 'novelv.com', 'gamelug.com'])
const GAP_MS = 4000
const LOG = `${ROOT}announcements/sent-${CAMPAIGN}.local`

const args = process.argv.slice(2)
const send = args.includes('--send')
const only = args.includes('--only') ? args[args.indexOf('--only') + 1]?.toLowerCase() : null

// A second look after a change. Only ever for the one address named by --only,
// so it cannot be what mails everybody twice.
const again = args.includes('--again')

const read = async (f) => readFile(ROOT + f, 'utf8').catch(() => '')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()

const e2e = await read('.e2e.local')
const test = await read('.test.local')
const app = await read('.env.local')
const resend = await read('.resend.local')
const URL_ = val(app, 'VITE_SUPABASE_URL')
const SERVICE = val(e2e, 'SUPABASE_SERVICE_ROLE')
const RESEND = val(resend, 'RESEND_API_KEY')
if (!URL_ || !SERVICE || (send && !RESEND)) {
  console.error('Missing a key: need VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE, and RESEND_API_KEY to send.')
  process.exit(1)
}

const ours = new Set(
  [val(e2e, 'E2E_EMAIL'), val(test, 'TEST_EMAIL'), val(test, 'E2E_EMAIL')].filter(Boolean).map((s) => s.toLowerCase()),
)

const users = []
for (let page = 1; ; page++) {
  const r = await fetch(`${URL_}/auth/v1/admin/users?page=${page}&per_page=200`, {
    headers: { ...serviceHeaders(SERVICE) },
  })
  if (!r.ok) { console.error(`Could not list users (${r.status}).`); process.exit(1) }
  const j = await r.json()
  users.push(...j.users)
  if (j.users.length < 200) break
}

const sent = new Set(JSON.parse((await read(`announcements/sent-${CAMPAIGN}.local`)) || '[]').map((e) => e.email))
const mask = (e) => e.replace(/^(.).*(.)@/, '$1***$2@')

const include = new Set((await read('announcements/include.local')).toLowerCase().split(/\s+/).filter(Boolean))

const skipped = { unconfirmed: 0, ours: 0, throwaway: 0, alreadySent: 0 }
let todo = []
for (const u of users) {
  const email = (u.email || '').toLowerCase()
  if (!email) continue
  if (!(u.email_confirmed_at || u.confirmed_at) && !include.has(email)) { skipped.unconfirmed++; continue }
  if (ours.has(email)) { skipped.ours++; continue }
  if (SKIP_DOMAINS.has(email.split('@')[1])) { skipped.throwaway++; continue }
  if (sent.has(email) && !(again && email === only)) { skipped.alreadySent++; continue }
  todo.push(email)
}
if (only) todo = todo.filter((e) => e === only)

console.log(`${users.length} accounts. Skipped:`, skipped)
console.log(`${todo.length} to send:`)
for (const e of todo) console.log('  ' + mask(e))

const html = await read(`announcements/${CAMPAIGN}.html`)
// The .txt starts with Subject/Preview/From lines; the subject is taken from
// there, so it is written once.
const written = await read(`announcements/${CAMPAIGN}.txt`)
const SUBJECT = written.match(/^Subject: (.+)$/m)?.[1]
const text = written.split('\n').slice(4).join('\n')
if (!html || !text || !SUBJECT) {
  console.error(`announcements/${CAMPAIGN}.html or .txt is missing, or has no Subject line.`)
  process.exit(1)
}
console.log(`\nSubject: ${SUBJECT}`)

const missing = []
for (const src of new Set([...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]))) {
  const r = await fetch(src).catch(() => null)
  if (!r?.ok || !r.headers.get('content-type')?.startsWith('image/')) missing.push(src)
  // Only the headers were wanted. A picture left half read holds its connection
  // open, and the script then sat there after its last send instead of ending.
  await r?.body?.cancel()
}
if (missing.length) console.log('Pictures not on the site yet (deploy first):\n  ' + missing.join('\n  '))

if (!send) {
  console.log('\nDry run. Nothing sent. Add --send to send.')
  process.exit(0)
}
if (missing.length) {
  console.error('\nNothing sent.')
  process.exit(1)
}

const log = JSON.parse((await read(`announcements/sent-${CAMPAIGN}.local`)) || '[]')

for (const [i, email] of todo.entries()) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      reply_to: REPLY_TO,
      subject: SUBJECT,
      html,
      text,
      headers: { 'List-Unsubscribe': `<mailto:${REPLY_TO}?subject=Unsubscribe>` },
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    // Stop rather than plough on: a refusal from Resend is more likely to
    // apply to the next address too than to be about this one.
    console.error(`Stopped at ${mask(email)}: ${r.status} ${j.message || ''}`)
    process.exit(1)
  }
  log.push({ email, id: j.id, at: new Date().toISOString() })
  await writeFile(LOG, JSON.stringify(log, null, 2))
  console.log(`  sent ${i + 1}/${todo.length}  ${mask(email)}`)
  if (i < todo.length - 1) await new Promise((res) => setTimeout(res, GAP_MS))
}
console.log('Done.')
