/**
 * The brew time can be corrected before the row is written: the card follows
 * the correction, the way back returns the timer's own reading exactly, and
 * the saved brew carries the corrected number rather than the one the timer
 * stopped on.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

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

console.log('correcting a time that ran long:')
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(600)

const sheet = page.locator('div[role="dialog"]')
// The sheet title is font-display too; the summary figure is the tabular one.
const bigTime = sheet.locator('.font-display.tnum').first()
const timed = (await bigTime.textContent()).trim()
check(/^[\d:.]+$/.test(timed), `the card shows the timer's reading (${timed})`)

const trigger = sheet.getByRole('button', { name: 'Forgot to stop the timer?' })
check(await trigger.isVisible(), 'the offer is there and reads as a question')

const field = sheet.getByLabel('Minutes and seconds')
check(!(await field.isVisible()), 'the field is folded away until asked for')

await trigger.click()
await page.waitForTimeout(500)
check(await field.isVisible(), 'tapping it opens the field')
check((await field.inputValue()) !== '0:00', `it opens on the timer's own value (${await field.inputValue()})`)

await field.click()
await field.fill('3:20')
await field.press('Enter')
await page.waitForTimeout(300)
check((await bigTime.textContent()).trim() === '3:20.0', `the card follows the correction (${(await bigTime.textContent()).trim()})`)

// The steppers belong to this field, not to the yield one further down.
const fix = sheet.locator('label', { hasText: 'Actual brew time' })
await fix.getByRole('button', { name: 'Increase' }).click()
await page.waitForTimeout(200)
check((await bigTime.textContent()).trim() === '3:25.0', 'the + steps by five seconds')

const back = sheet.getByRole('button', { name: /Back to .* from the timer/ })
check(await back.isVisible(), 'a way back to the reading is offered')
const backLabel = (await back.textContent()).trim()
check(backLabel.includes(timed), `the way back names the original (${backLabel})`)

await back.click()
await page.waitForTimeout(300)
check((await bigTime.textContent()).trim() === timed, 'and going back restores the reading exactly')

console.log('\nwhat the folded-away offer says:')
await field.fill('2:10')
await field.press('Enter')
await page.waitForTimeout(300)
const corrected = sheet.getByRole('button', { name: /Time corrected/ })
check(await corrected.isVisible(), 'the trigger admits the number is no longer the timer’s')
await corrected.click()
await page.waitForTimeout(600)
check(!(await field.isVisible()), 'and pressing it again folds the field away')

console.log('\nwhat gets written down:')
await sheet.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2500)

await page.goto('http://localhost:5173/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const firstRow = page.locator('a[href^="/history/"]').first()
await firstRow.click()
await page.waitForURL(/\/history\/[0-9a-f-]{8}/)
await page.waitForTimeout(600)
const detail = await page.locator('body').innerText()
check(detail.includes('2:10'), 'the saved brew carries the corrected time')
check(!detail.includes(timed), `and not the ${timed} the timer stopped on`)

console.log('\nclearing up:')
await removeNewestBrews(page, 'http://localhost:5173', 1)
console.log('  the corrected-time probe brew is gone')

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
