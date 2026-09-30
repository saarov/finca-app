/**
 * Round 40, as written in refinements.md (the earlier commit titled "Round 40"
 * was the grind keyboard, which is `check-round40.mjs`):
 *
 *   - the rating on the save sheet is ten cells: a tap sets it, tapping the
 *     score again clears it, a finger slid along the row sets where it ends,
 *     and the arrow keys still step it;
 *   - the score and its word sit in the heading row;
 *   - the coffee picker (in its own sheet, since the taste-first save sheet)
 *     shows five coffees, and "Show N more" adds five at a time until none
 *     are left.
 *
 * On the e2e account. Seven throwaway coffees are added through the REST API
 * as that user so there is a shelf long enough to page, and removed again at
 * the end whatever happens. Nothing is saved: the sheet is only looked at.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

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

const PREFIX = 'R40 check coffee'
await rest(`coffees?user_id=eq.${uid}&name=like.${encodeURIComponent(PREFIX)}*`, { method: 'DELETE' })
await rest('coffees', {
  method: 'POST',
  body: JSON.stringify(Array.from({ length: 7 }, (_, i) => ({ user_id: uid, name: `${PREFIX} ${i + 1}` }))),
})
const shelf = await rest(`coffees?user_id=eq.${uid}&select=id`).then((r) => r.json())

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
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

  console.log('rating')
  const slider = page.getByRole('slider', { name: 'Overall rating' })
  await slider.scrollIntoViewIfNeeded()
  const valueText = () => slider.getAttribute('aria-valuetext')
  check((await valueText()) === 'Not rated', 'starts unrated')
  check(await page.getByText('Tap to rate').isVisible(), 'the heading says "Tap to rate"')

  const box = await slider.boundingBox()
  // The centre of cell n, measured on the row the same way the app does.
  const cellX = (n) => box.x + ((n - 0.5) / 10) * box.width
  const y = box.y + box.height / 2

  await page.mouse.click(cellX(7), y)
  check((await valueText()) === '7 of 10, Very good', `a tap on the 7th cell rates 7 (${await valueText()})`)
  check(await page.getByText('Very good', { exact: true }).isVisible(), 'the word shows in the heading')

  await page.mouse.click(cellX(7), y)
  check((await valueText()) === 'Not rated', 'tapping the score again clears it')

  await page.mouse.move(cellX(2), y)
  await page.mouse.down()
  for (let n = 3; n <= 9; n++) await page.mouse.move(cellX(n), y, { steps: 3 })
  await page.mouse.up()
  check((await valueText()) === '9 of 10, Excellent', `a slide from 2 to 9 ends on 9 (${await valueText()})`)

  // Starting a slide on the current score and moving off it is a drag, not a
  // tap: it must not clear on release.
  await page.mouse.move(cellX(9), y)
  await page.mouse.down()
  await page.mouse.move(cellX(5), y, { steps: 5 })
  await page.mouse.up()
  check((await valueText()) === '5 of 10, Good', `a slide that starts on the score moves it rather than clearing (${await valueText()})`)

  await slider.focus()
  await page.keyboard.press('ArrowRight')
  check((await valueText()) === '6 of 10, Good', 'ArrowRight steps up one')
  await page.keyboard.press('Backspace')
  check((await valueText()) === 'Not rated', 'Backspace clears')

  console.log('coffee picker')
  // Since the taste-first save sheet, the shelf is a sheet of its own, opened
  // from the coffee line of the receipt.
  await page.getByRole('button', { name: /Choose the coffee$/ }).click()
  await page.waitForSelector('text=From your beans')
  // Scoped to the coffee sheet, the last dialog open: the receipt's own
  // coffee line has the same shape.
  const coffeeRows = page.getByRole('dialog').last().locator('button:has(span.truncate.text-body)')
  const more = page.getByRole('button', { name: /^Show \d+ more$/ })
  check((await coffeeRows.count()) === Math.min(5, shelf.length), `shows ${Math.min(5, shelf.length)} of ${shelf.length} coffees`)
  let presses = 0
  while (await more.isVisible().catch(() => false)) {
    const label = await more.textContent()
    const before = await coffeeRows.count()
    const expected = Math.min(5, shelf.length - before)
    check(label === `Show ${expected} more`, `the button says "${label}"`)
    await more.click()
    presses++
    check((await coffeeRows.count()) === before + expected, `after ${presses} press(es): ${before + expected} shown`)
    if (presses > 10) break
  }
  check((await coffeeRows.count()) === shelf.length, 'every coffee is reachable, and the button goes away')
} finally {
  await browser.close()
  await rest(`coffees?user_id=eq.${uid}&name=like.${encodeURIComponent(PREFIX)}*`, { method: 'DELETE' })
}

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
