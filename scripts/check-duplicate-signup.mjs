/**
 * Signing up with an address that already has an account.
 *
 * Supabase answers 200 with a decoy user rather than an error, so that the
 * form cannot be used to discover who is registered. Nothing is created and
 * no password is touched — but the app used to read that as success and tell
 * people to go and look for a confirmation email that was never going to
 * help them.
 *
 * Both halves are checked: that nothing is created or overwritten, and that
 * the screen now says something true.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { serviceHeaders } from './service-headers.mjs'

const env = await readFile('/path/to/finca/.e2e.local', 'utf8')
const app = await readFile('/path/to/finca/.env.local', 'utf8')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const URL_ = val(app, 'VITE_SUPABASE_URL')
const ANON = val(app, 'VITE_SUPABASE_ANON_KEY')
const SERVICE = val(env, 'SUPABASE_SERVICE_ROLE')
const BASE = process.argv[2] || 'http://localhost:5173'

let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }
const admin = (p, b, m = 'POST') =>
  fetch(`${URL_}${p}`, {
    method: m,
    headers: { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' },
    body: b ? JSON.stringify(b) : undefined,
  })
const countUsers = async () =>
  (await (await admin('/auth/v1/admin/users?per_page=200', null, 'GET')).json()).users.length
const canSignIn = async (email, password) =>
  (await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })).status === 200

/**
 * Throwaway addresses have to be somewhere that actually accepts mail.
 *
 * The fresh-signup half below goes through the real form, so Supabase sends a
 * real confirmation. Addressed at fincacafe.casa — a domain with no mailboxes
 * — every run hard bounced, and bounces on your own sending domain cost
 * sender reputation. A plus tag on the test account delivers instead, and
 * gives each run a unique address without needing a new mailbox.
 */
const probe = (tag) => {
  const account = val(env, 'E2E_EMAIL')
  const [local, domain] = account.split('@')
  return `${local.split('+')[0]}+${tag}-${Date.now()}@${domain}`
}

const EMAIL = probe('dup-probe')
const MINE = 'Mine-passw0rd-1!'
const THEIRS = 'Theirs-passw0rd-2!'
const user = await (await admin('/auth/v1/admin/users', { email: EMAIL, password: MINE, email_confirm: true })).json()
check(Boolean(user.id), 'a throwaway account exists')
const before = await countUsers()

console.log('\nsigning up with an address that is already taken:')
const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const hint = page.getByRole('button', { name: 'Got it' })
if (await hint.isVisible().catch(() => false)) { await hint.click(); await page.waitForTimeout(400) }

await page.getByRole('tab', { name: 'Create account' }).click()
await page.waitForTimeout(400)
await page.getByPlaceholder('you@example.com').fill(EMAIL)
await page.locator('input[type="password"]').fill(THEIRS)
await page.getByRole('button', { name: 'Create account', exact: true }).click()
await page.waitForTimeout(3500)

const body = await page.locator('body').innerText()
check(/already has an account/.test(body), 'it says the address is already taken')
check(!/Check your email to confirm the account/.test(body),
  'and no longer sends them looking for a confirmation email')
check(await page.getByRole('button', { name: 'Sign in', exact: true }).isVisible(),
  'and puts them on the sign-in form')
check((await page.getByPlaceholder('you@example.com').inputValue()) === EMAIL,
  'with the address still filled in')
check((await page.locator('input[type="password"]').inputValue()) === '',
  'and the password they guessed cleared')
check(await page.getByRole('button', { name: 'Forgot your password?' }).isVisible(),
  'and the way to recover it in reach')

console.log('\nwhat it did to the account:')
check((await countUsers()) === before, `no second account was made (${before} before, ${await countUsers()} after)`)
check(await canSignIn(EMAIL, MINE), 'the original password still works')
check(!(await canSignIn(EMAIL, THEIRS)), 'and the one the stranger supplied does not')

console.log('\na genuinely new address still works:')
const FRESH = probe('new-probe')
await page.getByRole('tab', { name: 'Create account' }).click()
await page.waitForTimeout(400)
await page.getByPlaceholder('you@example.com').fill(FRESH)
await page.locator('input[type="password"]').fill('Fresh-passw0rd-3!')
await page.getByRole('button', { name: 'Create account', exact: true }).click()
await page.waitForTimeout(3500)
const after = await page.locator('body').innerText()
check(/Check your email to confirm the account/.test(after), 'it asks them to confirm')
check(!/already has an account/.test(after), 'and does not accuse them of being a duplicate')

const made = (await (await admin(`/auth/v1/admin/users?per_page=200`, null, 'GET')).json())
  .users.find((u) => u.email === FRESH)
check(Boolean(made), 'and the account really was created')

for (const id of [user.id, made?.id].filter(Boolean)) await admin(`/auth/v1/admin/users/${id}`, null, 'DELETE')
check((await countUsers()) === before - 1, 'both throwaway accounts cleared up')

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
