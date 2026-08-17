/**
 * Round 19: enabling ice follows the panel down, and nothing else does.
 *
 * Runs against the dev server on purpose. React double-invokes effects in
 * development to expose exactly the assumption this bug was built on — a
 * "have I run before?" ref, which the first invocation spends and the second
 * then misreads as a real open. A production build hid it completely.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
const BASE = process.argv[2] || 'http://localhost:5173'
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto(BASE, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}
const scrollY = () => page.evaluate(() => window.scrollY)
const top = async () => { await page.evaluate(() => window.scrollTo({ top: 0 })); await page.waitForTimeout(400) }

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)

console.log('flipping the switch:')
check((await scrollY()) === 0, 'starting at the top')
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(1600)
const afterFlip = await scrollY()
check(afterFlip > 0, `the page follows the panel down (${afterFlip}px)`)
const hidden = await page.evaluate(() => {
  const row = [...document.querySelectorAll('span')].find((e) => e.textContent.trim() === 'Water to pour')
  const nav = document.querySelector('nav')
  const floor = window.innerHeight - (nav?.getBoundingClientRect().height ?? 0)
  return Math.round(row.closest('div').getBoundingClientRect().bottom - floor)
})
check(hidden <= 0, `and the whole panel is in view (${hidden}px past the bar)`)

console.log('\ncoming back to the tab with ice already on:')
for (const round of [1, 2, 3]) {
  await top()
  await page.getByRole('link', { name: 'History' }).click()
  await page.waitForTimeout(900)
  await page.getByRole('link', { name: 'Brew' }).click()
  await page.waitForTimeout(1600)
  const y = await scrollY()
  check(y === 0, `round-trip ${round} leaves the page where it was (${y}px)`)
}

console.log('\nand after a reload with ice on:')
await top()
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(1800)
check((await scrollY()) === 0, `a reload does not move it either (${await scrollY()}px)`)

console.log('\nturning ice off and on again:')
await top()
// Clicked in the page rather than through Playwright, which scrolls a target
// into view before clicking it — that movement is the harness, not the app,
// and it would mask exactly what this assertion is looking for.
await page.evaluate(() => {
  document.querySelector('[aria-label="Brew onto ice"]').click()
})
await page.waitForTimeout(1400)
check((await scrollY()) === 0, 'switching off never scrolls the page')
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(1800)
check((await scrollY()) > 0, 'switching on again still follows it down')
const stillHidden = await page.evaluate(() => {
  const row = [...document.querySelectorAll('span')].find((e) => e.textContent.trim() === 'Water to pour')
  const nav = document.querySelector('nav')
  const floor = window.innerHeight - (nav?.getBoundingClientRect().height ?? 0)
  return Math.round(row.closest('div').getBoundingClientRect().bottom - floor)
})
check(stillHidden <= 0, `and lands with the panel fully in view (${stillHidden}px)`)

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
