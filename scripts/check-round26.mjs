/**
 * Round 26: the dial-in assistant reads the method it is opened from, the
 * question on the save screen sets the note, and a finished bag leaves the
 * picker without leaving the log.
 *
 * Standalone like the rest: own env, own browser. Shots land in .shots/round26
 * so the sheet can be looked at rather than only asserted about.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const ROOT = '/path/to/finca'
const env = await readFile(`${ROOT}/.e2e.local`, 'utf8')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const get = (k) => val(env, k)
const BASE = process.argv[2] || 'http://localhost:5173'
const SHOTS = `${ROOT}/.shots/round26`
await mkdir(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.addInitScript(() => localStorage.setItem('finca:installHintSeen', '1'))
await page.goto(BASE, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=TARGET TIME')
}

/* -------------------------------------------------------------------------- */
console.log('the reference, on the brew screen:')

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

const dialInButton = page.getByRole('button', { name: 'Dial-in', exact: true })
check(await dialInButton.isVisible(), 'a Dial-in button sits by the grind field')

await dialInButton.click()
await page.waitForTimeout(700)
const sheet = page.locator('div[role="dialog"]').last()
check(await sheet.getByText('Dial-in assistant').isVisible(), 'it opens the assistant')
await shot(page, 'reference-pourover')

const pourText = await sheet.innerText()
check(/drained well before the target/i.test(pourText), 'pour-over talks about drawdown')
check(/medium-fine/i.test(pourText), 'the spectrum marks where pour-over sits')

// The grind field should not have taken focus: a button inside a label must
// not trigger the label's activation behaviour.
const focused = await page.evaluate(() => document.activeElement?.tagName)
check(focused !== 'INPUT', `tapping it did not focus the grind field (${focused})`)

await page.keyboard.press('Escape')
await page.waitForTimeout(600)
check(
  (await page.getByLabel('Grind', { exact: true }).count()) === 1,
  'the grind field is still named by its own label',
)
await dialInButton.click()
await page.waitForTimeout(600)

await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// Same button, different method, different words.
await page.getByRole('button', { name: /French press/i }).first().click()
await page.waitForTimeout(900)
await dialInButton.click()
await page.waitForTimeout(700)
const pressText = await sheet.innerText()
await shot(page, 'reference-frenchpress')
check(/immersion/i.test(pressText), 'french press explains that time is not evidence')
check(!/drained well before the target/i.test(pressText), 'and drops the drawdown wording')
check(/longer steep/i.test(pressText), 'it offers the steep as the other lever')

await page.keyboard.press('Escape')
await page.waitForTimeout(600)
await page.getByRole('button', { name: /Pour-over/i }).first().click()
await page.waitForTimeout(900)

/* -------------------------------------------------------------------------- */
console.log('\nfinishing a bag:')

await page.goto(`${BASE}/beans`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1400)
// The grid leads with the tile that adds a coffee; it is a /beans/ link too,
// and it has no bags on it.
const coffeeLink = page.locator('a[href^="/beans/"]:not([href="/beans/new"])').first()
const haveCoffee = await coffeeLink.count()

let coffeeName = null
let finishedDate = null

if (!haveCoffee) {
  console.log('  (no coffees on this account — skipping the bag checks)')
} else {
  await coffeeLink.click()
  await page.waitForTimeout(1400)
  coffeeName = (await page.locator('h1').first().innerText()).trim()

  const finish = page.getByRole('button', { name: 'Mark finished', exact: true }).first()
  check(await finish.isVisible(), `a bag of ${coffeeName} can be marked finished`)

  // The row this button belongs to, so the date can be recognised later.
  finishedDate = (
    await finish.evaluate((b) => b.closest('div').querySelector('span span').textContent)
  ).trim()

  await finish.click()
  await page.waitForTimeout(2400)
  check(
    await page.getByRole('button', { name: 'Reopen', exact: true }).first().isVisible(),
    'it says Finished and offers to reopen it',
  )
  await shot(page, 'bag-finished')
}

/* -------------------------------------------------------------------------- */
console.log('\nthe question, on the save screen:')

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(900)

const ask = page.getByRole('button', { name: 'Dial-in assistant' })
check(await ask.isVisible(), 'the assistant is offered next to the advice chips')
await ask.click()
await page.waitForTimeout(700)
check(await sheet.getByText('How did it taste?').isVisible(), 'it asks about the cup, not the grinder')
await shot(page, 'ask-taste')

await sheet.getByText(/^Sour, watery/i).click()
await page.waitForTimeout(600)
const verdict = await sheet.innerText()
check(/So, next time/.test(verdict), 'it shows the verdict before applying it')
check(/ran past the grounds/i.test(verdict), 'and explains why finer follows from sour')
await shot(page, 'ask-verdict')

// Escape closes the assistant and leaves the sheet it was opened from.
await page.keyboard.press('Escape')
await page.waitForTimeout(700)
check(
  await page.getByText('Log this brew').isVisible(),
  'escaping the assistant does not take the save sheet with it',
)
await ask.click()
await page.waitForTimeout(700)
await sheet.getByText(/^Sour, watery/i).click()
await page.waitForTimeout(600)
await sheet.getByRole('button', { name: /^Note: finer$/i }).click()
await page.waitForTimeout(700)
const chip = page.getByRole('button', { name: 'Grind finer' })
check(
  (await chip.getAttribute('aria-pressed')) === 'true' ||
    (await chip.evaluate((e) => getComputedStyle(e).borderColor)) !== 'rgba(0, 0, 0, 0)',
  'the Grind finer chip is now chosen',
)
await shot(page, 'chip-set')

/* -------------------------------------------------------------------------- */
if (coffeeName) {
  console.log('\nthe finished bag, in the two pickers:')

  const saveSheet = page.locator('div[role="dialog"]').first()
  await saveSheet.getByText(coffeeName).first().click()
  await page.waitForTimeout(900)
  const offered = await saveSheet.innerText()
  check(
    !offered.includes(finishedDate),
    `the finished bag (${finishedDate}) is not offered when logging a brew`,
  )
  await shot(page, 'picker-save')

  await saveSheet.getByRole('button', { name: 'Save brew' }).click()
  await page.waitForTimeout(2800)

  // The edit screen must still show it, or a brew logged against a bag you
  // have since emptied would lose the bag it was made from.
  await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  await page.locator('a[href^="/history/"]').first().click()
  await page.waitForTimeout(1200)
  await page.getByRole('link', { name: 'Edit' }).click()
  await page.waitForTimeout(1400)
  await page.getByText(coffeeName).first().click()
  await page.waitForTimeout(900)
  const editable = await page.locator('main').innerText()
  check(
    editable.includes(finishedDate),
    `the finished bag (${finishedDate}) is still there when editing an old brew`,
  )
  await shot(page, 'picker-edit')

  // Put it back, so the account is as it was found.
  await page.goto(`${BASE}/beans`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  await page.getByText(coffeeName).first().click()
  await page.waitForTimeout(1400)
  const reopen = page.getByRole('button', { name: 'Reopen', exact: true }).first()
  if (await reopen.isVisible().catch(() => false)) {
    await reopen.click()
    await page.waitForTimeout(1800)
    console.log('  (bag reopened — account left as found)')
  }
} else {
  await page.locator('div[role="dialog"]').first().getByRole('button', { name: 'Save brew' }).click()
  await page.waitForTimeout(2800)
}

await removeNewestBrews(page, BASE, 1)
await browser.close()
console.log(`\n${failures === 0 ? 'all good' : `${failures} failed`}  ·  shots in .shots/round26`)
process.exit(failures === 0 ? 0 : 1)
