/**
 * Turns the signup email confirmation on or off.
 *
 *   node scripts/set-email-confirmation.mjs off   sign-ups are live immediately
 *   node scripts/set-email-confirmation.mjs on    sign-ups must click a link
 *   node scripts/set-email-confirmation.mjs       report what it is now
 *
 * Off is the honest setting while the project is still on Supabase's built-in
 * email sender, which allows two messages an hour across the whole project.
 * With confirmation on and no custom SMTP, the third person to sign up in an
 * hour is not made to wait — they are refused outright with a 429.
 *
 * Reading the current value needs nothing: /auth/v1/settings is public and
 * reports mailer_autoconfirm. Changing it goes through the Management API and
 * needs a personal access token in .supabase.local (gitignored):
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_...
 *
 * from https://supabase.com/dashboard/account/tokens. That token can
 * administer every project on the account, so it never goes near the app's
 * env — the anon key in .env.local is a different and far weaker thing.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = async (file) => readFile(path.join(ROOT, file), 'utf8')
const value = (raw, key) => raw.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim()

const arg = process.argv[2]
if (arg !== undefined && arg !== 'on' && arg !== 'off') {
  console.error(`Expected "on", "off", or nothing. Got "${arg}".`)
  process.exit(1)
}

const appEnv = await read('.env.local')
const projectUrl = value(appEnv, 'VITE_SUPABASE_URL')
const anonKey = value(appEnv, 'VITE_SUPABASE_ANON_KEY')
const ref = new URL(projectUrl).hostname.split('.')[0]

/** What the project is actually doing, read from the public settings endpoint. */
const live = async () => {
  const res = await fetch(`${projectUrl}/auth/v1/settings`, { headers: { apikey: anonKey } })
  if (!res.ok) throw new Error(`could not read auth settings: ${res.status}`)
  const { mailer_autoconfirm } = await res.json()
  return mailer_autoconfirm ? 'off' : 'on'
}

const before = await live()
console.log(`project ${ref}: email confirmation is currently ${before}`)

if (arg === undefined) process.exit(0)
if (arg === before) {
  console.log('Already set that way. Nothing sent.')
  process.exit(0)
}

const missing = (why) => {
  console.error(
    `${why} Create .supabase.local containing:\n\n` +
      '  SUPABASE_ACCESS_TOKEN=sbp_...\n\n' +
      'from https://supabase.com/dashboard/account/tokens',
  )
  process.exit(1)
}
const raw = await read('.supabase.local').catch(() => missing('No .supabase.local found.'))
const token = value(raw, 'SUPABASE_ACCESS_TOKEN')
if (!token) missing('.supabase.local has no SUPABASE_ACCESS_TOKEN line.')

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ mailer_autoconfirm: arg === 'off' }),
})

if (!res.ok) {
  console.error(`\nFailed: ${res.status} ${await res.text()}`)
  process.exit(1)
}

// Read it back from the public endpoint rather than trusting the 200: a field
// name the API does not recognise is accepted and silently dropped.
//
// Polled, because /auth/v1/settings serves a cached value for a few seconds.
// Reading it once immediately after a write reports the old setting and calls
// a change that landed perfectly a failure.
let after = await live()
for (let i = 0; i < 10 && after !== arg; i++) {
  await new Promise((r) => setTimeout(r, 3000))
  after = await live()
}
console.log(
  after === arg
    ? `email confirmation is now ${after}`
    : `\nFAIL: asked for ${arg}, still reads ${after}`,
)
process.exit(after === arg ? 0 : 1)
