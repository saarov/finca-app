/**
 * Deleting an account really does remove everything, photo files included.
 *
 * Runs against a throwaway account it creates and, if the delete works,
 * removes itself. Every assertion is made with the service role against the
 * database rather than by reading the screen — the screen cannot tell you
 * whether a file is still sitting in a bucket.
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
const sql = async (query) => {
  const r = await fetch(`${URL_}/rest/v1/rpc/exec_probe`, { method: 'POST' }).catch(() => null)
  return r
}

const EMAIL = `erase-probe-${Date.now()}@fincacafe.casa`
const PASSWORD = 'Erase-passw0rd-1!'
const made = await admin('/auth/v1/admin/users', { email: EMAIL, password: PASSWORD, email_confirm: true })
const user = await made.json()
check(made.ok, `a throwaway account exists (${made.status})`)

// Give it something to lose: a coffee, a bag, a brew, and a photo file.
const asUser = async (path, body, method = 'POST', token) =>
  fetch(`${URL_}${path}`, {
    method,
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  })
const signIn = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
})
const { access_token } = await signIn.json()

const coffee = await (await asUser('/rest/v1/coffees', { user_id: user.id, name: 'Probe Coffee' }, 'POST', access_token)).json()
await asUser('/rest/v1/bags', { user_id: user.id, coffee_id: coffee[0].id }, 'POST', access_token)
await asUser('/rest/v1/brews', { user_id: user.id, method: 'pourover', brewed_at: new Date().toISOString() }, 'POST', access_token)

const photoPath = `${user.id}/probe.jpg`
const png = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')
const up = await fetch(`${URL_}/storage/v1/object/bag-photos/${photoPath}`, {
  method: 'POST',
  headers: { apikey: ANON, Authorization: `Bearer ${access_token}`, 'Content-Type': 'image/jpeg' },
  body: png,
})
check(up.ok, `and a photo in storage (${up.status})`)

const countsBefore = await (await admin(`/rest/v1/coffees?user_id=eq.${user.id}&select=id`, null, 'GET')).json()
check(countsBefore.length === 1, `with a coffee against it (${countsBefore.length})`)

console.log('\ndeleting it from Settings:')
const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const gotIt = page.getByRole('button', { name: 'Got it' })
if (await gotIt.isVisible().catch(() => false)) { await gotIt.click(); await page.waitForTimeout(400) }
await page.getByPlaceholder('you@example.com').fill(EMAIL)
await page.locator('input[type="password"]').fill(PASSWORD)
await page.getByRole('button', { name: 'Sign in', exact: true }).click()
await page.waitForSelector('text=Target time', { timeout: 25000 })

await page.goto(BASE + '/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await page.getByRole('button', { name: 'Delete my account and everything in it' }).click()
await page.waitForTimeout(600)
const go = page.getByRole('button', { name: 'Delete everything' })
check(await go.isDisabled(), 'the button is dead until DELETE is typed')
await page.getByLabel('Type DELETE to confirm').fill('delete please')
await page.waitForTimeout(300)
check(await go.isDisabled(), 'and stays dead for anything else')
await page.getByLabel('Type DELETE to confirm').fill('DELETE')
await page.waitForTimeout(300)
check(!(await go.isDisabled()), 'and wakes up for the right word')
await go.click()
await page.waitForTimeout(4000)
check(await page.getByPlaceholder('you@example.com').isVisible().catch(() => false),
  'and lands back on the sign-in screen')

console.log('\nwhat is left behind:')
const stillThere = await admin(`/auth/v1/admin/users/${user.id}`, null, 'GET')
check(stillThere.status === 404, `the account is gone (${stillThere.status})`)
for (const table of ['coffees', 'bags', 'brews', 'profiles']) {
  const rows = await (await admin(`/rest/v1/${table}?user_id=eq.${user.id}&select=user_id`, null, 'GET')).json()
  check(Array.isArray(rows) && rows.length === 0, `no ${table} remain (${rows.length ?? '?'})`)
}
const files = await fetch(`${URL_}/storage/v1/object/list/bag-photos`, {
  method: 'POST',
  headers: { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' },
  body: JSON.stringify({ prefix: user.id, limit: 100 }),
})
const left = await files.json()
check(Array.isArray(left) && left.length === 0, `and no photo files remain (${Array.isArray(left) ? left.length : JSON.stringify(left).slice(0, 60)})`)

const back = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
})
check(back.status !== 200, `and the old credentials no longer sign in (${back.status})`)

if (failures > 0) await admin(`/auth/v1/admin/users/${user.id}`, null, 'DELETE')
await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
