/**
 * Round 33: a pour-over has as many pours as you say it has.
 *
 * Three by default, one at the very least, five at the most. The counter under the
 * stage list adds and removes them, the bars and the weights follow, and a
 * pour added and taken away again leaves the plan as it found it.
 *
 * Everything here is read from what the page actually renders, plus the
 * session in localStorage where the numbers matter to a gram.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const base = process.argv[2] ?? 'http://localhost:5173'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.addInitScript(() => localStorage.setItem('finca:installHintSeen', '1'))
await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}

const setup = () => page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup)
const plus = page.getByRole('button', { name: 'Add a pour' })
const minus = page.getByRole('button', { name: 'Remove the last pour' })
const counter = page.locator('button[aria-label="Add a pour"]').locator('xpath=preceding-sibling::span[1]')
/** The stage rows, as "label / time / adds / total". */
const rows = () =>
  page.evaluate(() => {
    const heading = [...document.querySelectorAll('span')].find(
      (e) => e.textContent === 'Stage' && e.className.includes('label'),
    )
    const grid = heading?.parentElement
    return [...(grid?.parentElement?.querySelectorAll(':scope > div > div > div') ?? [])].map((r) =>
      [...r.children].map((c) => c.textContent.trim()).join(' / '),
    )
  })
/** The one- or two-character codes painted inside the time bar. */
const codes = () =>
  page.evaluate(() => {
    const bar = document.querySelector('div[role="slider"]')?.parentElement
    return [...(bar?.querySelectorAll(':scope > div > div > span') ?? [])].map((s) => s.textContent)
  })

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(base + '/', { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(300)
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(700)

console.log('as it opens:')
check((await counter.textContent()) === '3 pours', 'three pours, which is bloom, first and second')
check(
  (await rows()).map((r) => r.split(' / ')[0]).join(',') === 'Bloom,First pour,Second pour,Drawdown',
  'and the list names them, with the drawdown after',
)
check((await minus.isEnabled()) && (await plus.isEnabled()), 'both ends are live')
const opened = JSON.stringify((await setup()).stages)

console.log('\nadding one:')
await plus.click()
await page.waitForTimeout(500)
check((await counter.textContent()) === '4 pours', 'the count says four')
const four = await rows()
check(four.length === 5 && four[3].startsWith('Third pour'), 'a third pour joins the list before the drawdown')
check(four[4].startsWith('Drawdown'), 'and the drawdown stays last')
check(four[3].endsWith('240 g'), 'the new pour is the one that reaches the full weight')
check((await codes()).join('') === 'B123D', 'the bar carries a code for every stage')
const s4 = (await setup()).stages
check(
  s4.every((s, i) => i === 0 || s.atS === null || s.atS > s4[i - 1].atS),
  'the times are still in order',
)
check(
  s4.filter((s) => s.waterPct !== null).every((s, i, a) => i === 0 || s.waterPct > a[i - 1].waterPct),
  'and so are the weights',
)

console.log('\nadding another:')
await plus.click()
await page.waitForTimeout(500)
check((await counter.textContent()) === '5 pours', 'five pours')
const five = await rows()
check(five.length === 6 && five[4].startsWith('Fourth pour'), 'a fourth pour, and six rows in all')
check(five[4].endsWith('240 g'), 'still finishing on the full weight')
check(!(await plus.isEnabled()), 'and the plan will not take a sixth')
check(await minus.isEnabled(), 'though it will still give one back')

console.log('\ntaking them away again:')
await minus.click()
await page.waitForTimeout(400)
await minus.click()
await page.waitForTimeout(500)
check((await counter.textContent()) === '3 pours', 'back to three')
const back = (await setup()).stages
const started = JSON.parse(opened)
check(
  back.length === started.length &&
    back.every((s, i) => s.id === started[i].id && Math.abs(s.atS - started[i].atS) <= 1),
  'the same stages, at the same times, to within the second they are rounded to',
)
check(
  back.every((s, i) => Math.abs((s.waterPct ?? 0) - (started[i].waterPct ?? 0)) < 1e-9),
  'and the same weights exactly',
)

console.log('\ndown to the floor:')
await minus.click()
await page.waitForTimeout(400)
await minus.click()
await page.waitForTimeout(700)
check((await counter.textContent()) === '1 pour', 'one pour, said in the singular')
check(!(await minus.isEnabled()), 'and that is as far as it goes')
const alone = await rows()
check(alone.length === 2 && alone[0].startsWith('Bloom'), 'the bloom and the drawdown are what is left')
check(alone[0].endsWith('240 g'), 'and the bloom now pours the whole weight')
check(
  !(await page.getByText('g total').isVisible().catch(() => false)),
  'the water bar folds away, having nothing left to divide',
)
check(await page.getByText(/^\d+:\d\d total$/).isVisible(), 'the time bar stays')

console.log('\nthe switch that would otherwise be stranded:')
await plus.click()
await page.waitForTimeout(500)
await page.getByRole('switch', { name: 'Count the stages against the clock' }).click()
await page.waitForTimeout(600)
check((await setup()).timedStages === false, 'untimed at two pours')
await minus.click()
await page.waitForTimeout(700)
check(
  (await setup()).timedStages === true,
  'and timing comes back on the way down to one, where there is no switch to bring it back',
)

console.log('\nthe other methods:')
await page.getByText('AeroPress', { exact: true }).click()
await page.waitForTimeout(500)
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(700)
check(
  !(await plus.isVisible().catch(() => false)),
  'an AeroPress is not offered another pour — a steep is not a second one',
)

console.log('\nbrewing five of them:')
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(400)
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(600)
await plus.click()
await page.waitForTimeout(300)
await plus.click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(1400)
const running = await page.locator('body').innerText()
check(
  ['Bloom', 'First pour', 'Second pour', 'Third pour', 'Fourth pour', 'Drawdown'].every((r) =>
    running.includes(r),
  ),
  'every stage is listed under the timer',
)
check(/240 g/.test(running), 'ending on the full weight')

await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(600)
await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2500)

console.log('\nwhat gets written down:')
await page.goto(base + '/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.locator('a[href^="/history/"]').first().click()
await page.waitForTimeout(1200)
const detail = await page.locator('body').innerText()
check(detail.includes('Third pour') && detail.includes('Fourth pour'), 'the saved brew kept all five pours')
check(detail.includes('to 240 g'), 'and the weight they were poured to')

await removeNewestBrews(page, base, 1)
await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
