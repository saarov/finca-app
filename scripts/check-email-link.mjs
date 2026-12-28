/**
 * The emailed links, opened the way they now are: at fincacafe.casa's own
 * /auth/confirm, with the token hash in the address, spent by the app.
 *
 *   node scripts/check-email-link.mjs [base]      default http://localhost:5173
 *
 * No email is sent. The admin API's generate_link makes the same token hash a
 * template would carry, for the e2e account, and hands it back here; nothing
 * else about the account changes. The new password screen is reached and left
 * without setting one.
 *
 * What it checks:
 *   - a magic link signs in, lands on the app, and takes the token off the
 *     address, without the sign-in screen showing in between
 *   - the same link opened again says it has been used, on the sign-in screen
 *   - a recovery link opens the new password screen
 *   - a link whose token is nonsense says so and does not open that screen
 *
 * What it cannot: that Supabase renders {{ .TokenHash }} into the template as
 * expected. That is one real email after `npm run email:push`.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { serviceHeaders } from './service-headers.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const root = '/path/to/finca'
const e2e = await readFile(`${root}/.e2e.local`, 'utf8')
const env = await readFile(`${root}/.env.local`, 'utf8')
const get = (raw, k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
const email = get(e2e, 'E2E_EMAIL')
const serviceRole = get(e2e, 'SUPABASE_SERVICE_ROLE')
const supabaseUrl = get(env, 'VITE_SUPABASE_URL')

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

async function tokenHash(type) {
  const res = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      ...serviceHeaders(serviceRole),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ type, email }),
  })
  const body = await res.json()
  const hash = body.hashed_token ?? body.properties?.hashed_token
  if (!res.ok || !hash) throw new Error(`generate_link ${type}: ${res.status} ${JSON.stringify(body)}`)
  return hash
}

const browser = await chromium.launch()

/**
 * A fresh phone each time: nobody signed in, the two first-launch sheets
 * already seen. A watcher notes whether the sign-in form ever appeared, since
 * a flash of it before the link lands would pass a check made only at the end.
 */
async function open(path) {
  const context = await browser.newContext({
    ...devices['iPhone 15 Pro'],
    viewport: { width: 393, height: 852 },
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript(() => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    window.__sawSignIn = false
    new MutationObserver(() => {
      for (const b of document.querySelectorAll('button')) {
        if (b.textContent?.trim() === 'Sign in') window.__sawSignIn = true
      }
    }).observe(document, { subtree: true, childList: true })
  })
  await page.goto(base + path)
  return { context, page }
}

const signInButton = (page) => page.getByRole('button', { name: 'Sign in', exact: true })

console.log('Magic link')
const magic = `/auth/confirm?token_hash=${await tokenHash('magiclink')}&type=magiclink`
{
  const { context, page } = await open(magic)
  await page.locator('nav').first().waitFor({ timeout: 15000 })
  check(new URL(page.url()).pathname === '/' && !page.url().includes('token_hash'), 'lands on / with the token gone from the address')
  check(!(await page.evaluate(() => window.__sawSignIn)), 'the sign-in screen never showed on the way')
  const stored = await page.evaluate(() =>
    Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token')),
  )
  check(stored, 'a session is kept')
  await page.reload()
  await page.locator('nav').first().waitFor({ timeout: 15000 })
  check(!(await signInButton(page).isVisible()), 'a reload stays signed in and does not try the token again')
  await context.close()
}

console.log('The same link again')
{
  const { context, page } = await open(magic)
  await signInButton(page).waitFor({ timeout: 15000 })
  const said = await page.getByText('That link has expired or has already been used').isVisible()
  check(said, 'the sign-in screen says the link was used')
  check(!page.url().includes('token_hash'), 'and the token is off the address')
  await context.close()
}

console.log('Recovery link')
{
  const { context, page } = await open(
    `/auth/confirm?token_hash=${await tokenHash('recovery')}&type=recovery`,
  )
  const field = page.getByText('New password', { exact: true })
  await field.waitFor({ timeout: 15000 })
  check(await page.getByText(/Set a new password/).isVisible(), 'opens the new password screen')
  await context.close()
}

console.log('A nonsense token')
{
  const { context, page } = await open('/auth/confirm?token_hash=0000deadbeef&type=recovery')
  await signInButton(page).waitFor({ timeout: 15000 })
  check(await page.getByText('That link has expired or has already been used').isVisible(), 'says so on the sign-in screen')
  check(!(await page.getByText('New password', { exact: true }).isVisible()), 'and does not open the new password screen')
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
