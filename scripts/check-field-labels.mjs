/**
 * A field's label names its stepper's number, and tapping it no longer
 * presses −.
 *
 * `Field` used to wrap every control in a <label>. A label with no `for`
 * belongs to the first labelable element inside it, which in a stepper is the
 * − button: tapping "Dose", or the blank space beside the figure, took a step
 * off the recipe, and the number box had no accessible name. Text fields keep
 * the wrapping label, so one of those is checked too.
 *
 * Writes nothing to the server; the recipe changes only live in the session.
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
await page.evaluate(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  // The e2e account has no grinder, so the Brew tab would ask for one.
  localStorage.setItem('finca:grinderHintSeen', '1')
})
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

const dose = () => page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup.doseG)
const focusedName = () =>
  page.evaluate(() => {
    const el = document.activeElement
    return el?.labels?.[0]?.textContent?.trim() ?? el?.getAttribute('aria-label') ?? el?.tagName
  })

console.log('the Brew recipe:')
for (const name of ['Dose', 'Ratio', 'Water temp']) {
  check((await page.getByRole('textbox', { name, exact: true }).count()) === 1, `"${name}" names its number box`)
}

const before = await dose()
await page.locator('label', { hasText: /^Dose$/ }).click()
await page.waitForTimeout(300)
check((await dose()) === before, `tapping the Dose label leaves the dose alone (${before} → ${await dose()})`)
check((await focusedName()) === 'Dose', 'and puts the cursor in the dose')

await page.locator('body').click({ position: { x: 5, y: 5 } })
const box = page.getByRole('textbox', { name: 'Dose', exact: true }).locator('xpath=..')
const b = await box.boundingBox()
// The padding above the figure: in a half-width column that is most of the blank.
await box.tap({ position: { x: b.width / 2, y: 3 } })
await page.waitForTimeout(300)
check((await dose()) === before, 'tapping the blank space beside the figure leaves it alone too')
check((await focusedName()) === 'Dose', 'and also puts the cursor in the dose')

const doseField = page.locator('div.min-w-0', { has: page.getByRole('textbox', { name: 'Dose', exact: true }) }).first()
await doseField.getByRole('button', { name: 'Decrease' }).click()
await page.waitForTimeout(300)
check((await dose()) < before, `− still takes a step off (${before} → ${await dose()})`)

console.log('\na text field, which keeps the wrapping label:')
await page.goto('http://localhost:5173/settings', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /Add (your|another) grinder/ }).click()
check((await page.getByRole('textbox', { name: 'Grinder', exact: true }).count()) === 1, 'Settings › Grinders › a new grinder\'s name is named')
await page.getByText('Grinder', { exact: true }).click()
check((await page.evaluate(() => document.activeElement?.tagName)) === 'INPUT', 'and tapping its label still focuses it')

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
