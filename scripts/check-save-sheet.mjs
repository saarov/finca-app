/**
 * The taste-first save sheet, end to end, on the e2e account.
 *
 *   - it opens on a receipt (time, coffee line, recipe line) with the rating
 *     straight beneath, and nothing has to be scrolled to rate;
 *   - "Adjust" opens the water, temperature and grind fields, and the recipe
 *     line follows what is typed;
 *   - the coffee line opens "Which coffee?", a coffee picked there is named on
 *     the receipt after Done;
 *   - "Fix time" corrects the saved time;
 *   - the note is a text box from the start, with nothing to open;
 *   - Save writes a brew that History shows with its score, and the brew's
 *     page shows the corrected time, the grind, the note and the grind advice.
 *
 * Two throwaway coffees with a bag each are added through the REST API as the
 * e2e user, and removed at the end with the brew (through the app's own
 * multi-select, like every script that saves).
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
const BASE = process.env.BASE_URL ?? 'http://localhost:5173'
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

const PREFIX = 'Save-sheet check'
const cleanCoffees = () => rest(`coffees?user_id=eq.${uid}&name=like.${encodeURIComponent(PREFIX)}*`, { method: 'DELETE' })
await cleanCoffees()
const made = await rest('coffees', {
  method: 'POST',
  body: JSON.stringify([`${PREFIX} Alpha`, `${PREFIX} Beta`].map((name) => ({ user_id: uid, name }))),
}).then((r) => r.json())
const today = new Date().toISOString().slice(0, 10)
await rest('bags', { method: 'POST', body: JSON.stringify(made.map((c) => ({ user_id: uid, coffee_id: c.id, roast_date: today }))) })

const browser = await chromium.launch()
let saved = false
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
try {
  page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:startDelay', '0')
    localStorage.removeItem('brew:session')
  })
  await page.reload({ waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(e2e('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(e2e('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time', { timeout: 15000 })

  await page.getByRole('button', { name: /^Start/ }).first().click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: /^Stop/ }).first().click()
  await page.waitForSelector('text=Log this brew', { timeout: 10000 })
  await page.waitForTimeout(800)

  console.log('receipt')
  check(await page.getByRole('button', { name: /Fix the time/ }).isVisible(), 'the time line offers "Fix time"')
  check(await page.getByRole('button', { name: /Adjust/ }).isVisible(), 'the recipe line offers "Adjust"')
  const slider = page.getByRole('slider', { name: 'Overall rating' })
  check(await slider.isVisible(), 'the rating is on screen without scrolling')
  check(await page.getByRole('heading', { name: 'How was it?' }).isVisible(), 'asked as "How was it?"')

  console.log('adjust')
  await page.getByRole('button', { name: /Adjust/ }).click()
  const grindField = page.getByLabel('Grind setting')
  await grindField.fill('17')
  await page.getByRole('button', { name: /Done/ }).first().click()
  await page.waitForTimeout(400)
  check(await page.getByText('grind 17').isVisible(), 'the recipe line reads "grind 17"')

  console.log('coffee')
  await page.getByRole('button', { name: /Choose the coffee$/ }).click()
  await page.waitForSelector('text=From your beans')
  await page.getByRole('button', { name: new RegExp(`${PREFIX} Beta`) }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).last().click()
  await page.waitForTimeout(600)
  check(await page.getByText(`${PREFIX} Beta`).isVisible(), 'the receipt names the coffee picked')

  console.log('time')
  await page.getByRole('button', { name: /Fix the time/ }).click()
  await page.getByLabel('Actual brew time').fill('2:30').catch(() => {})
  await page.getByLabel('Actual brew time').blur().catch(() => {})
  await page.waitForTimeout(400)
  check(await page.getByRole('button', { name: /Time corrected/ }).isVisible(), 'the pill says the time is corrected')

  console.log('taste')
  // The time panel above has just opened and pushed the rating down, so
  // bring it into view and let the fold finish before measuring it.
  await slider.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  const box = await slider.boundingBox()
  await page.mouse.click(box.x + 0.85 * box.width, box.y + box.height / 2)
  check((await slider.getAttribute('aria-valuetext')) === '9 of 10, Excellent', 'rated 9')
  await page.getByRole('button', { name: 'Grind finer' }).click()
  await page.getByRole('button', { name: 'Cherry', exact: true }).click()
  check(await page.getByLabel('Anything else').count() === 1, 'the note is there without opening anything')
  await page.getByLabel('Anything else').fill('Save-sheet check note')

  await page.getByRole('button', { name: 'Save brew' }).click()
  await page.waitForSelector('text=Brew saved', { timeout: 15000 })
  saved = true
  check(true, 'saved')

  console.log('read back')
  await page.goto(BASE + '/history', { waitUntil: 'networkidle' })
  const first = page.locator('a[href^="/history/"]').first()
  check((await first.textContent()).includes('9'), 'History shows the score')
  await first.click()
  await page.waitForTimeout(1500)
  const body = await page.locator('main').textContent()
  check(body.includes('2:30'), 'the corrected time was saved')
  check(body.includes('17'), 'the adjusted grind was saved')
  check(body.includes('Save-sheet check note'), 'the note was saved')
  check(body.includes(`${PREFIX} Beta`), 'the coffee picked was saved')
  check(/Grind finer|go finer/i.test(body), 'the grind advice was saved')
} finally {
  if (saved) await removeNewestBrews(page, BASE, 1)
  await browser.close()
  await cleanCoffees()
}

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
