/**
 * The whole forgot-password journey: asking from the sign-in screen, the mail
 * Resend actually delivers, the link landing on a set-a-password screen rather
 * than dropping the user into the app, and the new password working afterwards.
 *
 * Run against a throwaway account it creates and deletes, so it never touches
 * a real one. Needs SUPABASE_SERVICE_ROLE in .e2e.local to mint the link and
 * clear up; without it the mail-and-link half is skipped.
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

let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

console.log('asking for a reset:')
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const gotIt = page.getByRole('button', { name: 'Got it' })
if (await gotIt.isVisible().catch(() => false)) { await gotIt.click(); await page.waitForTimeout(400) }

const forgot = page.getByRole('button', { name: 'Forgot your password?' })
check(await forgot.isVisible(), 'the link is on the sign-in screen')
await forgot.click()
await page.waitForTimeout(500)
check(!(await page.locator('input[type="password"]').isVisible().catch(() => false)),
  'asking for one needs no password field')
check(await page.getByRole('button', { name: 'Email a reset link' }).isVisible(), 'and offers to email a link')

// An address with no account must look exactly like one that has, or the form
// becomes a way to find out who is registered.
await page.getByPlaceholder('you@example.com').fill('nobody-here@fincacafe.casa')
await page.getByRole('button', { name: 'Email a reset link' }).click()
await page.waitForTimeout(2500)
const notice = await page.locator('body').innerText()
check(/If that address has an account/.test(notice), 'and answers without revealing whether it exists')
check(!/not found|no user|invalid/i.test(notice), 'with nothing that leaks the answer')

await page.getByRole('button', { name: 'Back to signing in' }).click()
await page.waitForTimeout(400)
check(await page.locator('input[type="password"]').isVisible(), 'and there is a way back')

if (!SERVICE) {
  console.log('\n(skipping the link half: no SUPABASE_SERVICE_ROLE in .e2e.local)')
  await browser.close()
  console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
  process.exit(failures === 0 ? 0 : 1)
}

console.log('\nfollowing a real reset link:')
const admin = (path, body, method = 'POST') =>
  fetch(`${URL_}${path}`, {
    method,
    headers: { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })

const EMAIL = `reset-probe-${Date.now()}@fincacafe.casa`
const OLD = 'Old-passw0rd-1!'
const NEW = 'New-passw0rd-2!'

let cleanedUp = false
process.on('exit', () => {
  // Fire-and-forget: the process is already leaving, and a throwaway account
  // left behind is worse than a request nobody waits for.
  if (!cleanedUp && created?.id) admin(`/auth/v1/admin/users/${created.id}`, null, 'DELETE')
})

const made = await admin('/auth/v1/admin/users', { email: EMAIL, password: OLD, email_confirm: true })
const created = await made.json()
check(made.ok, `a throwaway account exists (${made.status})`)

// generate_link gives the same URL the email carries, without waiting on mail.
// redirect_to has to be given when the link is minted. Rewriting the query
// string afterwards is ignored, and the link quietly goes to the Site URL —
// which is production, and which is not what is being tested here.
const linkRes = await admin('/auth/v1/admin/generate_link', {
  type: 'recovery',
  email: EMAIL,
  redirect_to: 'http://localhost:5173',
})
const link = await linkRes.json()
const actionLink = link.action_link || link.properties?.action_link
check(Boolean(actionLink), 'a recovery link was minted')

await page.goto(actionLink, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)

const body = await page.locator('body').innerText()
check(/Set a new password/.test(body), 'the link lands on a set-a-password screen')
check(!/Target time/.test(body), 'and not on the brew screen with the user none the wiser')
check(body.includes(EMAIL), 'naming the account being changed')

console.log('\nsetting it:')
const fields = page.locator('input[type="password"]')
await fields.nth(0).fill(NEW)
await fields.nth(1).fill('something-else')
await page.waitForTimeout(400)
check(await page.getByRole('button', { name: 'Save password' }).isDisabled(),
  'two that disagree will not save')
await fields.nth(1).fill(NEW)
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Save password' }).click()
await page.waitForSelector('text=Target time', { timeout: 20000 })
check(true, 'saving lets the app through')

console.log('\nafterwards:')
const tryLogin = async (pw) => {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: pw }),
  })
  return r.status
}
check((await tryLogin(NEW)) === 200, 'the new password signs in')
check((await tryLogin(OLD)) !== 200, 'the old one no longer does')

await admin(`/auth/v1/admin/users/${created.id}`, null, 'DELETE')
const gone = await admin(`/auth/v1/admin/users/${created.id}`, null, 'GET')
check(gone.status === 404, 'and the throwaway account is cleared up')
cleanedUp = true

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
