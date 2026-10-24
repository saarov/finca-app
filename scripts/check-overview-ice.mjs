/**
 * The ice card in "Go over the steps", on an iced pour-over.
 *
 * The suggester is answered here with a Japanese-iced recipe (15 g at 1:16,
 * 30% ice: 72 g of ice, 168 g poured), and the sheet is read for the card:
 * there, ahead of the steps, with the ice's weight and what the poured water
 * adds up to. Then the same recipe hot, where there is no card. Nothing is
 * saved. `--shots <dir>` saves the sheet, light and dark.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shotsAt = process.argv.indexOf('--shots')
const shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null
if (shots) await mkdir(shots, { recursive: true })
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const recipe = (iced) => ({
  name: iced ? 'Iced Guji V60' : 'Clean Guji V60',
  summary: 'A bright, clean cup.',
  dose_g: 15,
  ratio: 16,
  target_s: 170,
  temp_c: 96,
  grind: 'Medium-fine',
  grind_note: '',
  iced,
  ice_pct: iced ? 30 : null,
  pours: iced
    ? [{ at_s: 0, water_g: 35 }, { at_s: 45, water_g: 100 }, { at_s: 85, water_g: 168 }]
    : [{ at_s: 0, water_g: 45 }, { at_s: 45, water_g: 140 }, { at_s: 85, water_g: 240 }],
  drawdown_at_s: 115,
  reasons: null,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
})

const browser = await chromium.launch()
for (const theme of ['light', 'dark']) {
  console.log(`\n${theme[0].toUpperCase()}${theme.slice(1)}`)
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
    if (!sessionStorage.getItem('cleared')) {
      localStorage.removeItem('brew:session')
      sessionStorage.setItem('cleared', '1')
    }
  }, theme)
  let iced = true
  await page.route('**/functions/v1/suggest-brew', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ suggestion: recipe(iced), grinder_scale: null }),
    }),
  )

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  const suggestAndOpen = async () => {
    await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
    const suggest = page.getByRole('dialog')
    await page.waitForTimeout(700)
    await suggest.locator('textarea').fill('A washed Guji, light roast.')
    await suggest.getByRole('button', { name: /Suggest a recipe/ }).click()
    await suggest.getByRole('button', { name: 'Use this recipe' }).click()
    await suggest.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
    await page.waitForTimeout(3500)
    await page.getByRole('button', { name: /Go over the steps/ }).click()
    const sheet = page.getByRole('dialog', { name: 'Brew overview' })
    await sheet.waitFor({ timeout: 4000 })
    await page.waitForTimeout(700)
    return sheet
  }

  let sheet = await suggestAndOpen()
  const card = sheet.getByRole('note', { name: 'Ice' })
  check(await card.isVisible(), 'an iced brew has an ice card')
  const text = (await card.innerText()).replace(/\s+/g, ' ')
  check(/Ice in the carafe/.test(text) && /72 g/.test(text), `with the ice's weight (${text})`)
  check(/168 g you pour, for 240 g in all/.test(text), 'and what the poured water adds up to with it')
  const order = await sheet.evaluate((el) => {
    const c = el.querySelector('[aria-label="Ice"]').getBoundingClientRect()
    const steps = el.querySelector('ol').getBoundingClientRect()
    const figures = el.querySelector('dl').getBoundingClientRect()
    return c.top > figures.bottom && c.bottom < steps.top
  })
  check(order, 'between the figures and the steps, since it comes before any of them')
  check(!/of ice in the carafe before you start/.test(await sheet.innerText()), 'and no longer repeated in the small print')
  if (shots) await page.screenshot({ path: `${shots}/ice-${theme}.png` })
  await sheet.getByRole('button', { name: 'Back', exact: true }).click()
  await sheet.waitFor({ state: 'hidden', timeout: 4000 })

  if (theme === 'light') {
    iced = false
    sheet = await suggestAndOpen()
    check((await sheet.getByRole('note', { name: 'Ice' }).count()) === 0, 'the same recipe hot has no ice card')
    await sheet.getByRole('button', { name: 'Back', exact: true }).click()
  }
  await context.close()
}
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
