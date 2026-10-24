/**
 * What the suggester's sheet says when Claude found the coffee online.
 *
 * `suggest-brew` is answered here, with a find and without (its own side,
 * where the link is checked against the searches, is in check-cups-fn.mjs).
 * The sheet shows a card naming the site, saying what was found, and linking
 * to the page; without a link it says "Found online" and offers none; with
 * no find there is no card. Nothing is saved.
 * `--shots <dir>` saves the card, light and dark.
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

const PAGE = 'https://www.nahat.example/coffee/ethiopia-guji'
const RECIPE = {
  name: 'Clean Guji V60',
  summary: 'A bright, clean cup; a touch hotter for a dense, high-grown bean.',
  dose_g: 15,
  ratio: 16,
  target_s: 170,
  temp_c: 96,
  grind: 'Medium-fine',
  grind_note: '',
  iced: false,
  ice_pct: null,
  pours: [{ at_s: 0, water_g: 45 }, { at_s: 45, water_g: 140 }, { at_s: 85, water_g: 240 }],
  drawdown_at_s: 115,
  reasons: null,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}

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
  let online = { summary: 'The roaster says it is a washed Heirloom from 2,200 m, so I ran it a touch hotter.', source: PAGE }
  await page.route('**/functions/v1/suggest-brew', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ suggestion: online ? { ...RECIPE, online } : RECIPE, grinder_scale: null }),
    }),
  )

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  const sheet = page.getByRole('dialog')
  const card = sheet.getByRole('note', { name: 'Found online' })
  const ask = async () => {
    await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
    await page.waitForTimeout(700)
    await sheet.locator('textarea').fill('Nahat Ethiopia Guji, washed.')
    await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
    await sheet.getByRole('button', { name: 'Use this recipe' }).waitFor({ timeout: 8000 })
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
  }

  await ask()
  check(await card.isVisible(), 'a find gets a card')
  const text = (await card.innerText()).replace(/\s+/g, ' ')
  check(/^Found on nahat\.example/.test(text), `named by the site, without the www (${text.slice(0, 40)})`)
  check(/washed Heirloom from 2,200 m/.test(text), 'saying what was found and how it shaped the recipe')
  const link = card.getByRole('link', { name: 'Read the page' })
  check(
    (await link.getAttribute('href')) === PAGE && (await link.getAttribute('target')) === '_blank',
    'with a link to the page, opening on its own',
  )
  const order = await sheet.evaluate((el) => {
    const c = el.querySelector('[aria-label="Found online"]').getBoundingClientRect()
    const recipe = [...el.querySelectorAll('.label')].find((l) => l.textContent === 'The recipe').getBoundingClientRect()
    return c.bottom < recipe.top
  })
  check(order, 'ahead of the recipe it explains')
  if (shots) {
    await card.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${shots}/found-${theme}.png` })
  }
  await close()

  if (theme === 'light') {
    online = { summary: 'The roaster says it is a washed Heirloom.', source: '' }
    await ask()
    check(
      /^Found online/.test(await card.innerText()) && (await card.getByRole('link').count()) === 0,
      'with no link it says "Found online" and offers none',
    )
    await close()
    online = { summary: 'Something.', source: 'javascript:alert(1)' }
    await ask()
    check((await card.getByRole('link').count()) === 0, 'a link that is not a web page is not made a link')
    await close()
    online = null
    await ask()
    check((await card.count()) === 0, 'and with nothing found there is no card')
    await close()
  }
  await context.close()
}
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
