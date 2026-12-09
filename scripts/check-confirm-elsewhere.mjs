/**
 * An account made in the Home Screen app, confirmed in Safari.
 *
 * On an iPhone the confirmation link opens in Safari, which keeps its own
 * storage, so confirming there signs in Safari and leaves the app on its
 * "Check your email" screen. Three pieces deal with that, and this checks each:
 *
 *  1. Sign-up in the app records where it happened (`signed_up_in` in the
 *     account's metadata); in a browser tab it records nothing.
 *  2. A browser signed in to an account made in the app shows "You're
 *     confirmed — go back to Finca" instead of becoming the app in a tab, on
 *     the link and on every load after it (the update reload, or an older
 *     build having spent the link), until the app signs in, which deletes the
 *     note, or somebody taps to stay. An account made in a browser opens the
 *     app as before.
 *  3. The app's "Check your email" screen tries the password again each time
 *     it comes back to the front, silently while the address is unconfirmed,
 *     and is in the moment it is.
 *
 * Nothing is created. The sign-up, the verify and the metadata write are
 * answered here; the sign-ins that succeed are the e2e account's own, real.
 * "Home Screen" is `navigator.standalone`, the iOS signal, set before the page
 * loads; a return to the front is a `visibilitychange` sent to the page.
 *
 * What it cannot say: what Safari and a real Home Screen app do with each
 * other's storage, or whether iOS fires the event on return (it does in
 * WebKit; the iPhone is the proof).
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const root = '/path/to/finca'
const e2e = await readFile(`${root}/.e2e.local`, 'utf8')
const env = await readFile(`${root}/.env.local`, 'utf8')
const get = (raw, k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
const EMAIL = get(e2e, 'E2E_EMAIL')
const PASSWORD = get(e2e, 'E2E_PASSWORD')
const SUPABASE_URL = get(env, 'VITE_SUPABASE_URL')
const ANON = get(env, 'VITE_SUPABASE_ANON_KEY')
const shots = `${root}/.shots/confirm-elsewhere`
await mkdir(shots, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }

async function open({ standalone }) {
  const context = await browser.newContext({
    ...devices['iPhone 15 Pro'],
    viewport: { width: 393, height: 852 },
  })
  await context.addInitScript((standalone) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    if (standalone) Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true })
  }, standalone)
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  return { context, page }
}

const inApp = (page) => page.getByRole('link', { name: 'History' }).first()
const comeBack = (page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

/* ---------------------------------------------------------------- 1 and 3 */
console.log('Sign up in the Home Screen app, confirm elsewhere, come back')
{
  const { context, page } = await open({ standalone: true })
  let signup = null
  let confirmed = false
  let tries = 0
  await page.route('**/auth/v1/signup*', async (route) => {
    signup = route.request().postDataJSON()
    await route.fulfill({
      status: 200,
      headers: cors,
      body: JSON.stringify({
        id: randomUUID(),
        aud: 'authenticated',
        role: 'authenticated',
        email: EMAIL,
        identities: [{ id: randomUUID(), provider: 'email' }],
        user_metadata: signup.data ?? {},
        app_metadata: {},
        created_at: new Date().toISOString(),
      }),
    })
  })
  await page.route('**/auth/v1/token?grant_type=password*', async (route) => {
    tries++
    if (confirmed) return route.continue()
    await route.fulfill({
      status: 400,
      headers: cors,
      body: JSON.stringify({ code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' }),
    })
  })

  await page.goto(base)
  await page.getByRole('tab', { name: 'Create account' }).click()
  await page.getByLabel('Email').fill(EMAIL)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByText('Check your email').waitFor()
  check(signup?.data?.signed_up_in === 'home-screen', `sign-up recorded where: ${JSON.stringify(signup?.data)}`)
  check(
    await page.getByText('then come back here and Finca will sign you in').isVisible(),
    'the screen says to come back here',
  )
  await page.screenshot({ path: `${shots}/1-check-email.png` })

  const stored = await page.evaluate(
    (pw) => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(pw),
    PASSWORD,
  )
  check(!stored, 'the password is in neither localStorage nor sessionStorage')

  await comeBack(page)
  await page.waitForTimeout(800)
  check(tries === 1, `back before confirming: one try (${tries})`)
  check(await page.getByText('Check your email').isVisible(), 'and still on Check your email, nothing said')
  check(!(await page.getByText(/not confirmed/i).isVisible()), 'no error shown')

  confirmed = true
  await comeBack(page)
  const opened = await inApp(page).waitFor({ timeout: 10000 }).then(() => true, () => false)
  check(opened, `back after confirming: the app opens (${tries} tries)`)
  await page.screenshot({ path: `${shots}/2-signed-in.png` })
  await context.close()
}

console.log('Sign up in a browser tab')
{
  const { context, page } = await open({ standalone: false })
  let signup = null
  await page.route('**/auth/v1/signup*', async (route) => {
    signup = route.request().postDataJSON()
    await route.fulfill({
      status: 200,
      headers: cors,
      body: JSON.stringify({ id: randomUUID(), email: EMAIL, identities: [{ id: 'x' }], user_metadata: {} }),
    })
  })
  await page.goto(base)
  await page.getByRole('tab', { name: 'Create account' }).click()
  await page.getByLabel('Email').fill(EMAIL)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.getByText('Check your email').waitFor()
  check(signup && !('data' in signup && signup.data?.signed_up_in), `nothing recorded: ${JSON.stringify(signup?.data ?? null)}`)
  await context.close()
}

/* ---------------------------------------------------------------------- 2 */
const real = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'content-type': 'application/json' },
  body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
}).then((r) => r.json())
if (!real.access_token) throw new Error('e2e sign-in failed')

/**
 * The account as the server holds it: `note` is what the link's verify
 * answers with, `serverNote` what a later read of the account finds (the app
 * may have deleted it since). Every write of the metadata is recorded.
 */
async function openLink({ standalone, type, note, serverNote = note, label }) {
  console.log(label)
  const { context, page } = await open({ standalone })
  const writes = []
  const meta = (n) => (n ? { signed_up_in: n } : {})
  const session = (n) => JSON.stringify({ ...real, user: { ...real.user, user_metadata: meta(n) } })
  await page.route('**/auth/v1/verify*', (route) =>
    route.fulfill({ status: 200, headers: cors, body: session(note) }),
  )
  await page.route('**/auth/v1/token?grant_type=refresh_token*', (route) =>
    route.fulfill({ status: 200, headers: cors, body: session(serverNote) }),
  )
  await page.route('**/auth/v1/user*', async (route) => {
    if (route.request().method() === 'PUT') {
      writes.push(route.request().postDataJSON())
      serverNote = null
    }
    await route.fulfill({
      status: 200,
      headers: cors,
      body: JSON.stringify({ ...real.user, user_metadata: meta(serverNote) }),
    })
  })
  await page.goto(`${base}/auth/confirm?token_hash=${randomUUID()}&type=${type}`)
  return { context, page, writes }
}

const goBack = (page) => page.getByText('You’re confirmed')
const appears = (locator) => locator.waitFor({ timeout: 10000 }).then(() => true, () => false)
const wiped = (writes) => writes.some((w) => w?.data && w.data.signed_up_in === null)

{
  const { context, page, writes } = await openLink({
    standalone: false,
    type: 'signup',
    note: 'home-screen',
    label: 'Link in Safari, account made on the Home Screen',
  })
  check(await appears(goBack(page)), 'says you are confirmed')
  check(await page.getByText('Finca on your Home Screen').isVisible(), 'and to go back to Finca on your Home Screen')
  check(!(await inApp(page).isVisible()), 'without opening the app in the tab')
  check(new URL(page.url()).search === '', 'the token is off the address')
  await page.waitForTimeout(500)
  check(!wiped(writes), 'the note is kept while nobody has gone back')
  await page.screenshot({ path: `${shots}/3-confirmed-elsewhere.png` })

  // What the update does a few seconds into a launch, and what happens when
  // an older build spent the link: a load with the session and no link.
  await page.reload()
  check(await appears(goBack(page)), 'a reload with no link in the address still says go back')

  await page.getByRole('button', { name: 'Use Finca in this browser instead' }).click()
  check(await appears(inApp(page)), 'Use Finca here opens the app')
  await page.waitForTimeout(300)
  check(wiped(writes), 'and deletes the note')
  await context.close()
}

{
  const { context, page } = await openLink({
    standalone: false,
    type: 'signup',
    note: 'ios-app',
    label: 'Link in Safari, account made in the iOS app',
  })
  await appears(goBack(page))
  check(await page.getByText('the Finca app', { exact: true }).isVisible(), 'says to go back to the Finca app')
  await context.close()
}

{
  const { context, page, writes } = await openLink({
    standalone: false,
    type: 'signup',
    note: 'home-screen',
    serverNote: null,
    label: 'Safari still holding the note, the app already signed in',
  })
  check(await appears(inApp(page)), 'the app opens once the server says the note is gone')
  check(!(await goBack(page).isVisible()), 'and the go-back page is not left up')
  check(!wiped(writes), 'nothing written')
  await context.close()
}

for (const c of [
  { standalone: false, type: 'signup', note: null, label: 'Link in Safari, account made in Safari' },
  { standalone: false, type: 'magiclink', note: null, label: 'Magic link in Safari, ordinary account' },
  { standalone: true, type: 'signup', note: 'home-screen', label: 'Signed in on the Home Screen (or the link opened there)' },
]) {
  const { context, page, writes } = await openLink(c)
  check(await appears(inApp(page)), 'opens the app')
  check(!(await goBack(page).isVisible()), 'with no go-back page')
  if (c.note) {
    await page.waitForTimeout(500)
    check(wiped(writes), 'and deletes the note')
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
