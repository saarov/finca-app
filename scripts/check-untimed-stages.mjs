/**
 * Stages can be run by the scale instead of the clock: the Timed switch hides
 * the time bar and the Time column, the brew runs with weights only, and the
 * saved row carries a plan with no times — which is what brings it back in the
 * same mode when repeated.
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
const setup = () => page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup)

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(400)
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(700)

console.log('the switch:')
const timedSwitch = page.getByRole('switch', { name: 'Count the stages against the clock' })
check(await timedSwitch.isVisible(), 'sits with the water bar')
check((await timedSwitch.getAttribute('aria-checked')) === 'true', 'and starts on')
check(await page.getByRole('switch', { name: /Keep the pours/ }).isVisible(), 'Equal pours is still there beside it')

console.log('\nturning it off:')
await timedSwitch.click()
await page.waitForTimeout(700)
check((await setup()).timedStages === false, 'the setting sticks')

const timeBarGone = await page.evaluate(() => {
  const labels = [...document.querySelectorAll('span,div')].filter((e) => e.textContent.trim() === 'Time')
  return labels.every((e) => e.getBoundingClientRect().height === 0)
})
check(timeBarGone, 'the time bar and the Time column are gone')
check(await page.getByText('g total').isVisible(), 'the water bar stays')
check(await page.getByRole('switch', { name: 'Use a target time' }).isVisible(),
  'and an untimed plan no longer forces a target time')

console.log('\nrunning it:')
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(1300)
const running = await page.locator('body').innerText()
const rows = ['Bloom', 'First pour', 'Second pour', 'Drawdown']
check(rows.every((r) => running.includes(r)), 'every stage is listed under the timer')
check(/30 g/.test(running) && /144 g/.test(running), 'each with the weight to pour to')
check(!/\d+s left/.test(running), 'and no countdown to the next one')

console.log('\nwhat gets written down:')
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(600)
await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2500)

await page.goto('http://localhost:5173/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.locator('a[href^="/history/"]').first().click()
await page.waitForURL(/\/history\/[0-9a-f-]{8}/)
await page.waitForTimeout(700)
const detail = await page.locator('body').innerText()
check(detail.includes('Bloom') && detail.includes('to 30 g'), 'the saved brew keeps the plan')
const stageBlock = detail.slice(detail.indexOf('Stages'))
check(!/\d:\d\d/.test(stageBlock.split('\n').slice(0, 12).join('\n')),
  'with no stage times, because it never counted against any')

console.log('\nrepeating it:')
await page.getByRole('button', { name: 'Brew this again' }).click()
await page.waitForTimeout(1200)
const back = await setup()
check(back.useStages === true, 'comes back staged')
check(back.timedStages === false, 'and comes back untimed')

console.log('\nclearing up:')
await removeNewestBrews(page, 'http://localhost:5173', 1)
console.log('  the untimed probe brew is gone')

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
