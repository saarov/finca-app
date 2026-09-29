/** Read-only smoke test against the live deployment. Signs in, reads, writes nothing. */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
const BASE = process.argv[2] || 'https://fincacafe.casa'
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

// A freshly pointed domain can still be cached as its old parking IP by
// whatever resolver this machine uses, which fails the run for a reason that
// has nothing to do with the deployment. `--resolve host:ip` sends the
// browser straight to the edge instead; without it, normal DNS applies.
const resolve = process.argv.find((a) => a.startsWith('--resolve='))
const browser = await chromium.launch({
  args: resolve ? [`--host-resolver-rules=MAP ${resolve.slice(10).replace(':', ' ')}`] : [],
})
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
page.on('requestfailed', (r) => console.log('  request failed: ' + r.url().slice(0, 90)))

// The install hint is a sheet that slides up 700ms after the sign-in screen
// mounts, and it covers the form. A run that reached the password field just
// as it arrived had the click on Sign in swallowed by the sheet, and failed
// for a reason that had nothing to do with the deployment. Marked as seen it
// stays away — which is what a returning visitor looks like in any case.
// The key is InstallHint.tsx's SEEN_KEY. The Brew tab's "which grinder do you
// use?" sheet (GrinderHint.tsx) does the same thing after sign-in on an
// account with no grinder, which the e2e account is, so it is marked too.
await page.addInitScript(() => {
  try {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
  } catch {
    /* Private mode. The sheet will show, and the run is a coin toss again. */
  }
})

await page.goto(BASE, { waitUntil: 'networkidle' })
check(!(await page.getByText(/not configured|setup/i).count()), 'no setup screen, so env vars baked in')

await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
await page.getByRole('button', { name: 'Sign in', exact: true }).click()
await page.waitForSelector('text=Target time', { timeout: 25000 })
check(true, 'signed in against the live Supabase')

await page.goto(BASE + '/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
const rows = await page.locator('a[href^="/history/"]').count()
check(rows > 0, `history loaded your brews (${rows} rows)`)

await page.goto(BASE + '/beans', { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
const cards = await page.locator('a[href^="/beans/"]').count()
check(cards > 0, `beans loaded (${cards} coffees)`)

// Photos are not asserted: whether an <img> appears depends on the account
// having one, so a count of zero would report a missing photo as a broken
// deployment. Storage failures show up as a 4xx below instead.
const storageErrors = []
page.on('response', (r) => {
  if (/\/storage\/v1\//.test(r.url()) && r.status() >= 400) storageErrors.push(r.status() + ' ' + r.url().split('?')[0])
})
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
check(storageErrors.length === 0, `no storage errors${storageErrors.length ? ': ' + storageErrors[0] : ''}`)

const sw = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)
check(sw > 0, 'service worker registered')
await page.screenshot({ path: '/path/to/finca/shots/prod.png' })

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nlive deployment is good')
process.exit(failures ? 1 : 0)
