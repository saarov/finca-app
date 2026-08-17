/**
 * A saved pour-over reads as whole seconds; the running timer keeps its tenth.
 *
 * Espresso keeps its decimal everywhere, saved or not: on a shot a tenth of a
 * second is a real difference between two cups, which is not true of a
 * three-minute pour-over.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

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

console.log('the running timer:')
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(4200)
const face = (await page.locator('.font-display.tnum').first().textContent()).trim()
check(/\.\d$/.test(face), `pour-over keeps its tenth while running (${face})`)

console.log('\nlogging it:')
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(700)
const sheet = page.locator('div[role="dialog"]')
const summary = (await sheet.locator('.font-display.tnum').first().textContent()).trim()
check(/\.\d$/.test(summary), `and on the log sheet, which is still the timer's reading (${summary})`)
await sheet.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2800)

console.log('\nonce it is a record:')
await page.goto(BASE + '/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const row = page.locator('a[href^="/history/"]').first()
// Read the element, not the row's text. A pour-over row also carries the
// ratio, which renders as "1:16" — matching m:ss against the whole row
// finds that instead of the time and proves nothing.
const rowTime = (await row.locator('span.tnum').nth(1).innerText()).trim()
check(/^\d+:\d\d$/.test(rowTime), `the history row shows whole seconds (${rowTime})`)
check(!/\./.test(rowTime), 'with no decimal point at all')

await row.click()
await page.waitForURL(/\/history\/[0-9a-f-]{8}/)
await page.waitForTimeout(800)
const detail = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
// The elapsed time is the big figure at the top of the page, not a labelled
// row — there is no "Time" label to hang off.
const detailTime = (await page.locator('.font-display.tnum').first().innerText()).trim()
check(/^\d+:\d\d$/.test(detailTime), `the brew page shows whole seconds (${detailTime})`)
check(!/\d+:\d\d\.\d/.test(detail), 'and nothing on the page shows a tenth')

console.log('\nespresso is left alone:')
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.getByText('Espresso', { exact: true }).click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(4200)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(700)
await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2800)
await page.goto(BASE + '/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const shot = (await page.locator('a[href^="/history/"]').first().locator('span.tnum').nth(1).innerText()).trim()
check(/^\d+(\.\d)?$/.test(shot) && shot.includes('.'), `a saved shot still reads to a tenth (${shot})`)

// Two brews were saved to have something to read back; neither is a cup.
console.log('\nclearing up:')
await removeNewestBrews(page, BASE, 2)
console.log('  the two probe brews are gone')

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
