/**
 * Walks the coffee/bag split end to end: the picker defaults to a coffee's
 * freshest bag, offers the others only where there is a choice, and a saved
 * brew comes back naming the coffee it was made from.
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

console.log('a coffee bought twice:')
await page.goto('http://localhost:5173/beans', { waitUntil: 'networkidle' })
await page.getByText('Ethiopia Guji').click()
// Waiting on the word "Bags" matched the card subtitle "2 bags" back on the
// grid, so it resolved without ever leaving the page.
await page.waitForURL(/\/beans\/[0-9a-f-]{8}/)
await page.waitForSelector('text=Best so far')
const bagRows = await page.locator('text=/off roast · \\d+ brew/').count()
check(bagRows === 2, `its page lists both bags (found ${bagRows})`)
check(await page.getByText('Best so far').isVisible(), 'best so far spans them')

console.log('\nlogging a brew:')
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(700)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(700)

const sheet = page.locator('div[role="dialog"]')
check(await sheet.getByText('Ethiopia Guji').isVisible(), 'the picker lists coffees, not bags')

// One coffee is preselected on open, and tapping the selected one clears
// it — so start from a known other coffee rather than assuming.
await sheet.getByText('Brazil Daterra').click()
await page.waitForTimeout(300)
// The row used to be hidden for a single bag. It is shown now because there
// is something to do in it besides choose: open the next bag of these beans.
check(await sheet.getByText('Which bag').isVisible(), 'one bag, and the row is still offered')
const onlyChoice = await sheet.locator('text=Which bag').locator('..').locator('button').allInnerTexts()
check(onlyChoice.length === 2 && onlyChoice[onlyChoice.length - 1].includes('New bag'),
  `showing the one bag it has, and the way to open another (${onlyChoice.join(', ')})`)

// Selecting a coffee bought twice should offer the choice.
await sheet.getByText('Ethiopia Guji').click()
await page.waitForTimeout(300)
check(await sheet.getByText('Which bag').isVisible(), 'two bags, so it offers which')
const chips = await sheet.locator('text=Which bag').locator('..').locator('button').allInnerTexts()
const dates = chips.filter((t) => !t.includes('New bag'))
check(dates.length === 2, `both roast dates offered (found ${dates.length})`)
check(chips.length === 3, 'alongside the way to open a third')

await sheet.getByText('Brazil Daterra').click()
await page.waitForTimeout(300)

await sheet.getByRole('button', { name: 'Save brew' }).click()
await page.waitForSelector('text=Log this brew', { state: 'detached', timeout: 15000 })
console.log('  saved')

console.log('\nthe saved brew:')
await page.goto('http://localhost:5173/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(600)
const first = page.locator('a[href^="/history/"]').first()
check((await first.textContent()).includes('Brazil Daterra'), 'history names the coffee')
await first.click()
await page.waitForSelector('text=Coffee')
check(await page.getByText('Brazil Daterra').first().isVisible(), 'brew page names the coffee')
check(await page.getByText('Bag roasted').isVisible(), 'and which bag it came from')

// Tidy up, or every run leaves another identical brew behind and the
// seeded account slowly fills with test residue.
await page.getByRole('button', { name: 'Delete brew' }).click()
await page.getByRole('button', { name: 'Delete', exact: true }).click()
await page.waitForURL(/\/history$/)
check(true, 'test brew removed')

console.log(failures === 0 ? '\nall ok' : `\n${failures} failed`)
await browser.close()
process.exit(failures === 0 ? 0 : 1)
