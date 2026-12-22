/**
 * Repeating an iced brew brings back the ratio that was set, not the one that
 * was poured.
 *
 *   node scripts/check-iced-repeat.mjs [baseUrl]
 *
 * `yield_g` records the water that went over the grounds, so for an iced brew
 * it is short by whatever was waiting in the carafe. Reading it back as the
 * recipe turned a 1:16 at 30% ice into 1:11.2 — a ratio nobody chose. The
 * same mistake was fixed once already on the display side; this is the repeat
 * path.
 *
 * A brew is created directly, repeated through the UI, and removed again.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const ROOT = '/path/to/finca'
const account = process.env.ACCOUNT ?? '.test.local'
const env = await readFile(`${ROOT}/${account}`, 'utf8')
const app = await readFile(`${ROOT}/.env.local`, 'utf8')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const URL_ = val(app, 'VITE_SUPABASE_URL')
const ANON = val(app, 'VITE_SUPABASE_ANON_KEY')
const BASE = process.argv[2] || 'http://localhost:5173'

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const auth = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: val(env, 'E2E_EMAIL'), password: val(env, 'E2E_PASSWORD') }),
}).then((r) => r.json())
if (!auth.access_token) throw new Error('could not sign in')

const rest = (path, init = {}) =>
  fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${auth.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...init.headers,
    },
  })

// 15 g at 1:16 is a 240 g recipe. At 30% ice that is 72 g of ice and 168 g
// poured, so a saved brew carries yield_g 168 and must still read as 1:16.
const DOSE = 15
const RATIO = 16
const ICE_PCT = 30
const POURED = (DOSE * RATIO * (100 - ICE_PCT)) / 100 // 168

const bag = (await (await rest('bags?select=id&limit=1')).json())[0]
if (!bag) throw new Error(`no bags in ${val(env, 'E2E_EMAIL')} — run npm run seed:test first`)

const [brew] = await (
  await rest('brews', {
    method: 'POST',
    body: JSON.stringify({
      user_id: auth.user.id,
      bag_id: bag.id,
      method: 'pourover',
      dose_g: DOSE,
      yield_g: POURED,
      is_iced: true,
      ice_pct: ICE_PCT,
      target_time_s: 180,
      stages: [],
      tasting_notes: [],
      brewed_at: new Date().toISOString(),
    }),
  })
).json()
console.log(`an iced brew: ${DOSE} g, ${POURED} g poured, ${ICE_PCT}% ice — set as 1:${RATIO}\n`)

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
// Both sheets slide up unasked and cover whatever is tapped next.
await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
})
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

try {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(val(env, 'E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(val(env, 'E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForSelector('text=Target time', { timeout: 20000 })
  }

  await page.goto(`${BASE}/history/${brew.id}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  const detail = await page.locator('body').innerText()
  check(/1:16/.test(detail), 'the saved brew reads as 1:16 on its own page')

  await page.getByRole('button', { name: 'Brew this again' }).click()
  await page.waitForTimeout(1500)

  const brewScreen = await page.locator('body').innerText()
  check(/1:16/.test(brewScreen), 'and comes back as 1:16 after Brew this again')
  check(!/1:11/.test(brewScreen), 'not 1:11.2, the ratio the ice would have implied')
  check(/240 g/.test(brewScreen), 'with the full 240 g recipe, ice included')
  check(/Iced|ice/i.test(brewScreen), 'and still set to iced')

  if (failures) {
    console.log('\n--- what the brew screen said ---')
    console.log(brewScreen.split('\n').filter(Boolean).slice(0, 14).join('\n'))
  }
} finally {
  await browser.close()
  await rest(`brews?id=eq.${brew.id}`, { method: 'DELETE' })
}

console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
