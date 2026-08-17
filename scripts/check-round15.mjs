/**
 * Round 15: the Equal pours switch is the colour of the bar it moves, the
 * iced note changes to explain the numbers that just changed, and a second
 * bag of a coffee already on the list can be opened while saving a brew.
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
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(400)

console.log('the equal pours switch:')
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(700)
const equal = page.getByRole('switch', { name: /Keep the pours/ })
await equal.click()
await page.waitForTimeout(400)
const colours = await page.evaluate(() => {
  const water = getComputedStyle(document.documentElement).getPropertyValue('--water').trim()
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  const sw = [...document.querySelectorAll('[role="switch"]')]
    .find((e) => e.getAttribute('aria-label').startsWith('Keep the pours'))
  return { track: getComputedStyle(sw.firstElementChild).backgroundColor, water, accent }
})
const toRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
check(colours.track === toRgb(colours.water), `is water blue, not accent (${colours.track} vs ${toRgb(colours.water)})`)
check(colours.track !== toRgb(colours.accent), 'and is definitely not the terracotta it was')

console.log('\nthe iced note:')
const off = await page.locator('text=Ice waits in the vessel').isVisible()
check(off, 'off, it explains what the switch will do')
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(700)
check(!(await page.locator('text=Ice waits in the vessel').isVisible().catch(() => false)),
  'on, that sentence is gone')
check(await page.locator('text=/Check the water (bar|figures) again/').isVisible(),
  'and a warning points at what just changed')
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(600)

// Counted before the brew, because every run of this file opens another bag:
// an absolute count would only ever have passed against a virgin account.
await page.goto('http://localhost:5173/beans', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.getByText('Brazil Daterra').click()
await page.waitForURL(/\/beans\/[0-9a-f-]{8}/)
await page.waitForTimeout(800)
const bagsBefore = await page.locator('text=/off roast · \\d+ brew/').count()
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.waitForTimeout(500)

console.log('\nopening a second bag while saving:')
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(700)
const sheet = page.locator('div[role="dialog"]')

await sheet.getByText('Brazil Daterra').click()
await page.waitForTimeout(500)
const newBagChip = sheet.getByRole('button', { name: 'New bag' })
check(await newBagChip.isVisible(), 'a one-bag coffee still offers a new one')
check(!(await sheet.getByLabel('Roast date').isVisible().catch(() => false)),
  'the date field is folded away until asked for')

await newBagChip.click()
await page.waitForTimeout(600)
const date = sheet.locator('input[type="date"]')
check(await date.isVisible(), 'pressing it opens a roast date')
const today = new Date().toISOString().slice(0, 10)
check((await date.inputValue()) === today, `dated today by default (${await date.inputValue()})`)

const roast = '2026-08-10'
await date.fill(roast)
await page.waitForTimeout(300)
await sheet.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(3000)

console.log('\nwhat landed:')
await page.goto('http://localhost:5173/beans', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.getByText('Brazil Daterra').click()
await page.waitForURL(/\/beans\/[0-9a-f-]{8}/)
await page.waitForTimeout(800)
const detail = await page.locator('body').innerText()
const bagRows = await page.locator('text=/off roast · \\d+ brew/').count()
check(bagRows === bagsBefore + 1, `the coffee lists one more bag than before (${bagsBefore} -> ${bagRows})`)
check(detail.includes('10 Aug') || detail.includes('Aug 10'), 'including the roast date just entered')

// Put the fixture back. Without this the account gains a bag and a brew on
// every run, and the flow check — which expects this coffee to have one bag —
// starts failing for reasons that have nothing to do with the code.
console.log('\nclearing up after itself:')
await page.goto('http://localhost:5173/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await page.getByRole('button', { name: 'Select' }).click()
await page.waitForTimeout(400)
await page.locator('button[aria-pressed]').first().click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: /^Delete 1 brew$/ }).click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: 'Delete', exact: true }).click()
await page.waitForTimeout(1800)

// A bag can only be removed once nothing points at it, which is why the brew
// had to go first.
await page.goto('http://localhost:5173/beans', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.getByText('Brazil Daterra').click()
await page.waitForURL(/\/beans\/[0-9a-f-]{8}/)
await page.waitForTimeout(800)
const stray = page.locator('div', { hasText: /^Aug 10, 2026/ }).last()
await stray.getByRole('button', { name: 'Remove' }).click()
await page.waitForTimeout(1800)
const bagsAfter = await page.locator('text=/off roast · \\d+ brew/').count()
check(bagsAfter === bagsBefore, `the fixture is back where it started (${bagsAfter} bags)`)

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
