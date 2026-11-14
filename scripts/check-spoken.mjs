/**
 * The steps of a brew, said out loud, and the mute.
 *
 * Two parts. The words alone (src/lib/spokenSteps.ts): what a step is said
 * as, and when the warning before a pour is due. Then the app with a
 * stand-in for the browser's voice that writes down what it was asked to
 * say, on a short suggested-style pour-over with no scale: the bloom is
 * announced as the clock starts, the pour is warned of ten seconds ahead,
 * each step is said as it starts and the target when it is reached, and
 * nothing is said twice. Then the same brew muted from the Brew tab says
 * nothing, the switch in Settings shows it off, and turning it back on there
 * is on again on the tab.
 *
 * Nothing is saved: both brews are discarded. What it cannot say is whether
 * a real phone speaks: Safari's rule about a tap first, the silent switch,
 * the voice the phone picks. That needs the phone.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { headsUpDue, stageLine } from '../src/lib/spokenSteps.ts'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

console.log('\nThe words')
const st = (id, label, atS, waterPct, more = {}) => ({ id, label, atS, waterPct, ...more })
const bloom = st('bloom', 'Bloom', 0, 0.1875, { countdown: true, how: 'Swirl hard, then rest' })
const pour1 = st('pour1', 'First pour', 26, 1)
check(stageLine(bloom, 45) === 'Bloom. Pour to 45 grams. Swirl hard, then rest.', `a step with a weight and something for the hands (${stageLine(bloom, 45)})`)
check(stageLine(pour1, 239.6) === 'First pour. Pour to 240 grams.', 'a weight is said whole')
check(stageLine(st('dd', 'Drawdown', 34, null, { how: 'Gentle swirl.' }), null) === 'Drawdown. Gentle swirl.', 'a step that pours nothing says no weight, and a full stop is not doubled')
check(!headsUpDue(bloom, pour1, 15) && headsUpDue(bloom, pour1, 16.2) && headsUpDue(bloom, pour1, 20) && !headsUpDue(bloom, pour1, 22), 'the warning is due from ten seconds before the pour, and not once it is nearly there')
check(!headsUpDue(pour1, st('dd', 'Drawdown', 60, null), 51), 'only in a wait: a pour is not warned out of')
check(!headsUpDue(bloom, st('p', 'First pour', 20, 1), 11), 'and not in a wait too short to interrupt')

console.log('\nIn the app, with a voice that writes down what it is asked to say')
const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['Pixel 7'], viewport: { width: 412, height: 915 } })
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)
await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  if (!sessionStorage.getItem('cleared')) {
    const stage = (id, label, atS, waterPct, more = {}) => ({ id, label, atS, waterPct, ...more })
    localStorage.setItem(
      'brew:session',
      JSON.stringify({
        setup: {
          method: 'pourover', doseG: 15, ratio: 16, targetS: 44, useTarget: true, tempC: 94, grind: '',
          useStages: true, timedStages: true, linkPours: false, iced: false, icePct: 30, recipeId: null,
          stages: [
            stage('bloom', 'Bloom', 0, 0.1875, { countdown: true, how: 'Swirl hard, then rest' }),
            stage('pour1', 'First pour', 26, 1),
            stage('drawdown', 'Drawdown', 34, null, { how: 'Gentle swirl to level the bed' }),
          ],
        },
        timer: { status: 'idle' },
        savedAt: Date.now(),
      }),
    )
    localStorage.setItem('brew:startDelay', '0')
    localStorage.removeItem('brew:voice')
    localStorage.removeItem('scale:device')
    sessionStorage.setItem('cleared', '1')
  }
  // The voice: everything asked of it, in order, with when.
  window.__said = []
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      speak: (u) => window.__said.push({ text: u.text, lang: u.lang, volume: u.volume, at: Date.now() }),
      cancel: () => {},
      getVoices: () => [],
    },
  })
})
const said = async () => (await page.evaluate(() => window.__said)).filter((u) => u.text !== '')
const openers = async () => (await page.evaluate(() => window.__said)).filter((u) => u.text === '' && u.volume === 0).length
const discard = async () => {
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Discard' }).click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Discard' }).last().click()
  await page.waitForTimeout(600)
}

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')
const mute = page.getByRole('button', { name: 'Spoken steps' })
check((await mute.getAttribute('aria-pressed')) === 'true', 'the Brew tab has the speaker, on to begin with')

await page.getByRole('button', { name: 'Start', exact: true }).click()
const startedAt = Date.now()
await page.waitForTimeout(1500)
let heard = await said()
check((await openers()) === 1, 'Start opens the door for the voice inside the tap')
check(heard.length === 1 && heard[0].text === 'Bloom. Pour to 45 grams. Swirl hard, then rest.' && heard[0].lang === 'en-US', `the bloom is said as the clock starts, in English whatever the phone is set to (${heard[0]?.text})`)
await page.waitForTimeout(46500 - (Date.now() - startedAt))
heard = await said()
const at = (u) => ((u.at - startedAt) / 1000).toFixed(1)
const lines = heard.map((u) => u.text)
check(
  JSON.stringify(lines) ===
    JSON.stringify([
      'Bloom. Pour to 45 grams. Swirl hard, then rest.',
      'First pour in ten seconds.',
      'First pour. Pour to 240 grams.',
      'Drawdown. Gentle swirl to level the bed.',
      'That’s the target.',
    ]),
  `then the warning, each step and the target, once each (${heard.map((u) => `${at(u)}s ${u.text}`).join(' | ')})`,
)
check(heard.length === 5 && Math.abs(at(heard[1]) - 16) < 1.2 && Math.abs(at(heard[2]) - 26) < 1.2 && Math.abs(at(heard[3]) - 34) < 1.2 && Math.abs(at(heard[4]) - 44) < 1.2, 'each at its moment: 0:16, 0:26, 0:34 and 0:44')
await discard()

// Muted from the tab.
await mute.click()
check((await mute.getAttribute('aria-pressed')) === 'false', 'a tap on the speaker mutes it')
const before = (await said()).length
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(3000)
check((await said()).length === before, 'and a brew started muted says nothing')
await discard()
await page.getByRole('link', { name: 'Settings' }).click()
const sw = page.getByRole('switch', { name: 'Say each step out loud' })
check((await sw.getAttribute('aria-checked')) === 'false', 'Settings shows it off')
await sw.click()
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('text=Target time')
check((await mute.getAttribute('aria-pressed')) === 'true', 'switched on there, it is on again on the tab')
await mute.click()
await mute.click()
heard = await said()
check(heard[heard.length - 1].text === 'Spoken steps on.', 'and turning it on from the tab says so')

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
