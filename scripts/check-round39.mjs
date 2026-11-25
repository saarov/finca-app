/**
 * Round 39: more than one grinder, and a nudge for whoever has none.
 *
 * On the e2e account, which starts with no grinder:
 *   - the Brew tab asks once which grinder you use, and leads to Settings;
 *   - two grinders added there split the methods between them, one method to
 *     one grinder;
 *   - the Brew tab names the method's grinder, and can use the other for one
 *     brew;
 *   - a saved brew records the grinder, and its page names it;
 *   - the suggester is sent that grinder (the call is intercepted: nothing is
 *     spent, and the function's side is checked separately).
 *
 * Tidies up after itself: the brew through the app's own multi-select (see
 * support.mjs), the grinders through the REST API as the same user, so the
 * next run starts from none again.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const read = async (file) => {
  const raw = await readFile(`/path/to/finca/${file}`, 'utf8')
  return (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
}
const e2e = await read('.e2e.local')
const app = await read('.env.local')
const BASE = 'http://localhost:5173'
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

// REST as the e2e user, for the tidy-up at both ends.
const URL = app('VITE_SUPABASE_URL')
const ANON = app('VITE_SUPABASE_ANON_KEY')
const auth = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: e2e('E2E_EMAIL'), password: e2e('E2E_PASSWORD') }),
}).then((r) => r.json())
const rest = (path, init = {}) =>
  fetch(`${URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ANON, Authorization: `Bearer ${auth.access_token}`, 'Content-Type': 'application/json', ...init.headers },
  })
const clearGrinders = async () => {
  await rest(`grinders?user_id=eq.${auth.user.id}`, { method: 'DELETE' })
  await rest(`profiles?user_id=eq.${auth.user.id}`, { method: 'PATCH', body: JSON.stringify({ default_grinder: null }) })
}
await clearGrinders()

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.setItem('finca:installHintSeen', '1'))
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(e2e('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(e2e('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}
await page.evaluate(() => {
  localStorage.removeItem('brew:session')
  localStorage.removeItem('finca:grinderHintSeen')
})
await page.goto(BASE, { waitUntil: 'networkidle' })

console.log('with no grinder:')
const hint = page.getByText('Which grinder do you use?')
await hint.waitFor({ timeout: 5000 }).catch(() => {})
check(await hint.isVisible(), 'the Brew tab asks which grinder you use')
await page.getByRole('button', { name: 'Add a grinder' }).click()
await page.waitForURL(/\/settings/)
await page.waitForTimeout(700)
check(page.url().endsWith('#grinders'), 'and "Add a grinder" goes to the grinders in Settings')
const nameField = page.getByPlaceholder(/Niche Zero, Comandante/)
check(await nameField.isVisible(), 'with the new-grinder form already open')

console.log('\nadding two:')
await nameField.fill('Comandante C40')
await page.getByRole('button', { name: 'Add', exact: true }).click()
await page.waitForTimeout(1500)
check(await page.getByText('Pour-over, Espresso, AeroPress, French press').isVisible(), 'the first takes every method')

await page.getByRole('button', { name: 'Add another grinder' }).click()
check(
  (await page.locator('[aria-pressed="true"]', { hasText: /Pour-over|Espresso/ }).count()) === 0,
  'the second starts with nothing, as every method is taken',
)
await page.getByPlaceholder(/Niche Zero, Comandante/).fill('Niche Zero')
await page.getByRole('button', { name: 'Espresso', exact: true }).last().click()
await page.getByRole('button', { name: 'Add', exact: true }).click()
await page.waitForTimeout(1800)
check(await page.getByText('Pour-over, AeroPress, French press').isVisible(), 'giving it espresso takes espresso off the first')
check((await page.getByText('Espresso', { exact: true }).count()) >= 1, 'and the second is for espresso')
check(
  (await page.getByText('Looked up with your next suggested recipe').count()) === 2,
  'both say they will be looked up with the next suggestion',
)

console.log('\non the Brew tab:')
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(800)
check(await page.getByText('Ground on the Comandante C40').isVisible(), 'pour-over is ground on the C40')
check(!(await page.getByText('Which grinder do you use?').isVisible()), 'and the reminder does not come back')
await page.getByText('Espresso', { exact: true }).click()
await page.waitForTimeout(800)
check(await page.getByText('Ground on the Niche Zero').isVisible(), 'espresso on the Niche')
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(600)
await page.getByText('Ground on the Comandante C40').click()
await page.waitForTimeout(600)
check(await page.getByText('For this brew only.').isVisible(), 'tapping it offers the others, for this brew only')
await page.getByRole('button', { name: /Niche Zero/ }).click()
await page.waitForTimeout(600)
check(await page.getByText('Ground on the Niche Zero').isVisible(), 'and choosing one puts this pour-over on it')
const chosen = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup.grinderId)
check(Boolean(chosen), 'the session remembers it')

console.log('\nsaving it:')
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(1500)
await page.getByRole('button', { name: 'Stop', exact: true }).click()
await page.waitForTimeout(900)
check(await page.getByText('Niche Zero').first().isVisible(), 'the grind field names the grinder')
await page.getByRole('textbox', { name: /Grind setting/ }).fill('12')
await page.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2500)
const brews = await rest(`brews?select=id,grinder_id&order=created_at.desc&limit=1`).then((r) => r.json())
check(brews[0]?.grinder_id === chosen, 'the brew is saved on the Niche')
await page.goto(`${BASE}/history/${brews[0]?.id}`, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
check(await page.getByText('12 · Niche Zero').isVisible(), 'its page names the grinder beside the grind')

console.log('\nthe suggester:')
let sent = null
await page.route('**/functions/v1/suggest-brew', async (route) => {
  sent = route.request().postDataJSON()
  await route.fulfill({ status: 422, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'unusable', reason: 'too_little' }) })
})
await page.goto(BASE, { waitUntil: 'networkidle' })
await page.getByText('Espresso', { exact: true }).click()
await page.waitForTimeout(600)
// On espresso the suggester is a link in the recipe card's header, not a tile.
await page.getByRole('button', { name: /Suggest a recipe|^Suggest$/ }).first().click()
await page.waitForTimeout(900)
check(!(await page.getByText('No grinder set').isVisible()), 'no "no grinder" line, with one set')
await page.locator('textarea').fill('A washed Ethiopian, light roast')
await page.getByRole('button', { name: 'Suggest a recipe', exact: true }).last().click()
await page.waitForTimeout(1500)
check(sent?.context?.grinder === 'Niche Zero', `espresso sends the Niche (${sent?.context?.grinder})`)
check(typeof sent?.context?.grinder_id === 'string', 'with its id, for the function to read')

await removeNewestBrews(page, BASE, 1)
await page.evaluate(() => localStorage.removeItem('brew:session'))
await browser.close()
await clearGrinders()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
