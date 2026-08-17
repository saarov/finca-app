/**
 * Round 18: pour-over leads and opens by default, the lead-in starts at three
 * seconds without overriding anyone who chose none, and the iced note names
 * the water excluding ice.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}
const setup = () => page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup)

console.log('a fresh session:')
await page.evaluate(() => { localStorage.removeItem('brew:session'); localStorage.removeItem('brew:startDelay') })
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
check((await setup()).method === 'pourover', `opens on pour-over (${(await setup()).method})`)

const tabs = await page.evaluate(() =>
  [...document.querySelectorAll('button')]
    .map((b) => b.textContent.trim())
    .filter((t) => ['Espresso', 'Pour-over', 'AeroPress', 'French press'].includes(t)))
check(tabs[0] === 'Pour-over' && tabs[1] === 'Espresso', `pour-over first, espresso second (${tabs.join(', ')})`)

console.log('\nthe start delay:')
await page.goto('http://localhost:5173/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const chosen = await page.evaluate(() =>
  [...document.querySelectorAll('[aria-pressed="true"]')].map((e) => e.textContent.trim()))
check(chosen.some((t) => /^3/.test(t)), `three seconds is preselected (${chosen.join(', ')})`)

// Someone who deliberately turned it off must keep it off.
await page.evaluate(() => localStorage.setItem('brew:startDelay', '0'))
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const afterZero = await page.evaluate(() =>
  [...document.querySelectorAll('[aria-pressed="true"]')].map((e) => e.textContent.trim()))
check(afterZero.some((t) => /^(0|None|Off)/i.test(t)), `an explicit none is left alone (${afterZero.join(', ')})`)
await page.evaluate(() => localStorage.removeItem('brew:startDelay'))

console.log('\nthe delay actually runs:')
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(500)
const body = await page.locator('body').innerText()
check(/Get the kettle ready/.test(body), 'pressing Start counts down first')
check(await page.getByRole('button', { name: 'Cancel' }).isVisible(), 'and can be called off')
await page.getByRole('button', { name: 'Cancel' }).click()
await page.waitForTimeout(400)

console.log('\nthe iced note:')
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(900)
const text = await page.locator('body').innerText()
check(/Water weight excluding ice is 168 g, and not 240 g\./.test(text.replace(/\s+/g, ' ')),
  'names the water excluding ice, and the recipe total')
check(!/Every weight is now/.test(text), 'and the old wording is gone')
const bold = await page.evaluate(() => {
  const el = [...document.querySelectorAll('span')].find((e) => e.textContent.trim() === 'excluding')
  return el ? getComputedStyle(el).fontWeight : null
})
check(Number(bold) >= 600, `with "excluding" in bold (weight ${bold})`)

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
