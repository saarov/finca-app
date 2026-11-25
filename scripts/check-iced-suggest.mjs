/**
 * The Iced button in the suggester, by what the sheet sends and says.
 *
 * `suggest-brew` is answered here (its own side is check-cups-fn.mjs). The
 * switch is off on a hot tab and on an iced one; on, the request carries
 * `iced: true`, and off it carries no key at all; it sits under the cups on
 * a line of its own, and choosing a cup leaves it alone; the result says "iced" only when the recipe is;
 * and other methods have no button. Nothing is saved.
 * `--shots <dir>` saves the chips, light and dark.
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
  const sent = []
  // Claude honours the button unless told not to, to see the sheet only
  // claims "iced" for a recipe that is.
  let honour = true
  await page.route('**/functions/v1/suggest-brew', async (route) => {
    const body = route.request().postDataJSON()
    sent.push(body)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ suggestion: recipe(body.iced === true && honour), grinder_scale: null }),
    })
  })

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  const sheet = page.getByRole('dialog')
  const iced = sheet.getByRole('switch', { name: 'Iced' })
  const openSheet = async () => {
    // A tile on most methods; on espresso, a link in the recipe card's header.
    await page.getByRole('button', { name: /Suggest a recipe|^Suggest$/ }).first().click()
    await page.waitForTimeout(700)
  }
  const ask = async () => {
    await sheet.locator('textarea').fill('A washed Guji, light roast.')
    await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
    await sheet.getByRole('button', { name: 'Use this recipe' }).waitFor({ timeout: 8000 })
    return (await sheet.locator('.label').first().innerText()).replace(/\s+/g, ' ')
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
  }

  await openSheet()
  check(await iced.isVisible(), 'a pour-over has an Iced button')
  check((await iced.getAttribute('aria-checked')) === 'false', 'off, on a hot tab')
  check(/Up to Claude/.test(await sheet.innerText()), 'and the line beside the heading is as it was')
  await iced.click()
  check((await iced.getAttribute('aria-checked')) === 'true', 'a tap turns it on')
  await sheet.getByRole('button', { name: 'Body', exact: true }).click()
  check(
    (await iced.getAttribute('aria-checked')) === 'true' &&
      (await sheet.getByRole('button', { name: 'Body', exact: true }).getAttribute('aria-pressed')) === 'true',
    'and choosing a cup leaves it on: it is not a fourth cup',
  )
  check(/Heavy and full/.test(await sheet.innerText()), 'the cup says what it means, as before')
  const below = await sheet.evaluate((el) => {
    const chips = [...el.querySelectorAll('[role="group"] button[aria-pressed]')].map((b) => b.getBoundingClientRect())
    const sw = el.querySelector('[role="switch"][aria-label="Iced"]').getBoundingClientRect()
    return chips.length === 3 && new Set(chips.map((c) => Math.round(c.top))).size === 1 && sw.top > chips[0].bottom
  })
  check(below, 'the three cups on one row, and Iced on its own line under them')
  if (shots) {
    await sheet.getByRole('group', { name: 'Which cup?' }).scrollIntoViewIfNeeded()
    await page.waitForTimeout(600) // let the chip and the switch finish colouring
    await page.screenshot({ path: `${shots}/chips-${theme}.png` })
  }
  let label = await ask()
  check(sent.at(-1).iced === true && sent.at(-1).cup === 'body', 'the request carries iced: true, beside the cup')
  check(/· iced/i.test(label), `the recipe that comes back says it is iced (${label})`)
  if (shots) await page.screenshot({ path: `${shots}/result-${theme}.png` })
  await sheet.getByRole('button', { name: 'Use this recipe' }).click()
  await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(500)

  if (theme === 'light') {
    await openSheet()
    check((await iced.getAttribute('aria-checked')) === 'true', 'with the tab now iced, the button starts on')
    await iced.click()
    label = await ask()
    check(!('iced' in sent.at(-1)), 'off, the request carries no iced key at all')
    check(!/iced/i.test(label), 'and the recipe is not called iced')
    await close()

    // Asked, and not honoured: the sheet goes by the recipe, not the button.
    honour = false
    await openSheet()
    if ((await iced.getAttribute('aria-checked')) !== 'true') await iced.click()
    label = await ask()
    check(sent.at(-1).iced === true && !/iced/i.test(label), 'a recipe that came back hot is not called iced')
    await close()

    for (const method of ['Espresso', 'AeroPress', 'French press']) {
      await page.getByRole('button', { name: method, exact: true }).click()
      await page.waitForTimeout(300)
      await openSheet()
      check((await iced.count()) === 0, `${method} has no Iced button`)
      await close()
    }
    await page.getByRole('button', { name: 'Pour-over', exact: true }).click()
  }
  await context.close()
}
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
