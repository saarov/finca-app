/**
 * Round 40: the Numbers / Words setting is gone; the grind field's keyboard
 * follows the brew's grinder, and keeps what is typed.
 *
 * On the e2e account, each case set up through the REST API as that user:
 *   - no grinder: the old profile choice still decides (numbers → number pad,
 *     words → ordinary keyboard), so nobody without a grinder sees a change;
 *   - a grinder not looked up yet: number pad;
 *   - one the lookup identified: number pad, with its own example as the hint;
 *   - one the lookup found nothing about: ordinary keyboard;
 *   - "1.6.1" stays "1.6.1", and a comma becomes a point on the number pad;
 *   - Settings no longer offers the switch.
 *
 * Puts the profile's choice back as it found it and removes its grinders.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const read = async (file) => {
  const raw = await readFile(`/path/to/finca/${file}`, 'utf8')
  return (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
}
const e2e = await read('.e2e.local')
const app = await read('.env.local')
const BASE = 'http://localhost:5173'
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const URL = app('VITE_SUPABASE_URL')
const ANON = app('VITE_SUPABASE_ANON_KEY')
const auth = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: e2e('E2E_EMAIL'), password: e2e('E2E_PASSWORD') }),
}).then((r) => r.json())
const uid = auth.user.id
const rest = (path, init = {}) =>
  fetch(`${URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ANON, Authorization: `Bearer ${auth.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...init.headers },
  })
const setFormat = (grind_format) =>
  rest('profiles?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ user_id: uid, grind_format }) })
const clearGrinders = () => rest(`grinders?user_id=eq.${uid}`, { method: 'DELETE' })
const addGrinder = (scale) =>
  rest('grinders', { method: 'POST', body: JSON.stringify({ user_id: uid, name: 'Test Grinder', methods: ['pourover', 'espresso', 'aeropress', 'frenchpress'], scale }) })

const profile = await rest(`profiles?user_id=eq.${uid}&select=grind_format`).then((r) => r.json())
const originalFormat = profile[0]?.grind_format ?? 'numbers'
await clearGrinders()

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.evaluate(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
})
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(e2e('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(e2e('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}

/** The Brew tab's grind field, on pour-over, freshly loaded. */
const grindField = async () => {
  await page.evaluate(() => localStorage.removeItem('brew:session'))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.getByText('Pour-over', { exact: true }).click()
  await page.waitForTimeout(900)
  const field = page.getByRole('textbox', { name: 'Grind', exact: true })
  return { mode: await field.getAttribute('inputmode'), placeholder: await field.getAttribute('placeholder'), field }
}

console.log('no grinder:')
await setFormat('numbers')
let g = await grindField()
check(g.mode === 'decimal', `the old Numbers choice still brings up the number pad (${g.mode})`)
await setFormat('words')
g = await grindField()
check(g.mode === 'text', `the old Words choice still brings up the keyboard (${g.mode})`)
// The hint is the last setting used for the method, or the method's words;
// on the ordinary keyboard it is left as it is, not swapped for an example.
check(!g.placeholder.startsWith('e.g.'), `the hint is left as it is (${g.placeholder})`)

console.log('\na grinder not looked up yet:')
await addGrinder(null)
g = await grindField()
check(g.mode === 'decimal', `number pad, whatever the old choice said (${g.mode})`)
check(g.placeholder === 'e.g. 22', `a generic example as the hint (${g.placeholder})`)
await g.field.fill('1.6.1')
await page.waitForTimeout(300)
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup.grind)
check(kept === '1.6.1', `"1.6.1" is kept as typed (${kept})`)
await g.field.fill('1,5')
await page.waitForTimeout(300)
const comma = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup.grind)
check(comma === '1.5', `a comma becomes a point (${comma})`)

console.log('\none the lookup identified:')
await clearGrinders()
await addGrinder({ grinder: 'Test Grinder', found: true, mechanism: 'rotation_dial', how: 'x', example: '1.2.0', ranges: {}, checked: new Date().toISOString().slice(0, 10) })
g = await grindField()
check(g.mode === 'decimal', `number pad (${g.mode})`)
check(g.placeholder === 'e.g. 1.2.0', `its own example as the hint (${g.placeholder})`)

console.log('\none the lookup found nothing about:')
await clearGrinders()
await setFormat('numbers')
await addGrinder({ grinder: 'Test Grinder', found: false, mechanism: 'unknown', how: '', example: null, ranges: {}, checked: new Date().toISOString().slice(0, 10) })
g = await grindField()
check(g.mode === 'text', `the keyboard, even with the old choice on Numbers (${g.mode})`)

console.log('\nSettings:')
await page.goto(`${BASE}/settings`, { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
check(!(await page.getByText('Grind settings', { exact: true }).isVisible().catch(() => false)), 'no "Grind settings" heading')
check((await page.getByRole('button', { name: 'Words', exact: true }).count()) === 0, 'and no Numbers / Words chips')
check(await page.getByText('Grinders', { exact: true }).isVisible(), 'the grinders are still there')

await page.evaluate(() => localStorage.removeItem('brew:session'))
await browser.close()
await clearGrinders()
await setFormat(originalFormat)
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
