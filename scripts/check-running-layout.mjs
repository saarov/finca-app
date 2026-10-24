/**
 * The Brew tab while a brew runs: everything wanted at the kettle on one
 * screen, with nothing to scroll.
 *
 * A running brew is written to `brew:session` and the page reloaded, as
 * check-pour-graph.mjs does, at the installed app's height (393×852) and at
 * Safari's with its toolbars showing (390×664), for a staged pour-over drawn
 * as a graph, the same as a list, a plain timer and an iced plan. For each it
 * checks that the controls end above the tab bar, running and paused (where
 * only the quiet Discard link may fall under it, in the list), that the
 * method pills have folded away, and that the recipe line says the figures.
 * Then, from the idle tab scrolled down to Start, that pressing Start brings
 * the page back to the top.
 *
 * Chromium, not Safari: the heights are the layout's, and the Safari size is
 * a stand-in for its toolbars. Nothing is saved; the one brew started is
 * cancelled in its count-in. `--shots <dir>` saves every state.
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shotsAt = process.argv.indexOf('--shots')
const shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null
if (shots) await mkdir(shots, { recursive: true })
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const stage = (id, label, atS, waterPct) => ({ id, label, atS, waterPct })
const USUAL = [stage('bloom', 'Bloom', 0, 0.125), stage('pour1', 'First pour', 45, 0.6), stage('pour2', 'Second pour', 90, 1), stage('drawdown', 'Drawdown', 125, null)]
const setup = (over) => ({ method: 'pourover', doseG: 15, ratio: 16, targetS: 180, useTarget: true, tempC: 94, grind: '18', useStages: true, timedStages: true, linkPours: false, iced: false, icePct: 30, stages: USUAL, recipeId: null, ...over })
const SCENES = [
  { name: 'graph', setup: setup({}), view: 'graph', line: '15 g coffee · 240 g water · 94 °C · grind 18' },
  { name: 'list', setup: setup({}), view: 'list', line: '15 g coffee · 240 g water · 94 °C · grind 18' },
  // The plain readout already says the water, so the line does not.
  { name: 'plain', setup: setup({ useStages: false }), line: '15 g coffee · 94 °C · grind 18' },
  { name: 'iced', setup: setup({ iced: true }), view: 'graph', line: '15 g coffee · 168 g water · 72 g ice · 94 °C · grind 18' },
]
const SIZES = [['app', 393, 852], ['safari', 390, 664]]

const browser = await chromium.launch()
for (const [size, width, height] of SIZES) {
  console.log(`\n${size} (${width}×${height})`)
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width, height } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript(() => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
  })
  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  for (const paused of [false, true]) {
    for (const scene of SCENES) {
      const startedAt = Date.now() - 70_000
      await page.evaluate(
        ({ s, startedAt, view, paused }) => {
          const timer = paused
            ? { status: 'paused', startedAt, pausedTotal: 0, pausedAt: startedAt + 70_000 }
            : { status: 'running', startedAt, pausedTotal: 0 }
          localStorage.setItem('brew:session', JSON.stringify({ setup: s, timer, savedAt: Date.now() }))
          if (view) localStorage.setItem('brew:planView', view)
        },
        { s: scene.setup, startedAt, view: scene.view, paused },
      )
      await page.reload({ waitUntil: 'networkidle' })
      await page.waitForTimeout(1800)
      const m = await page.evaluate(() => {
        const bar = document.querySelector('nav').getBoundingClientRect().top
        const named = (re) => [...document.querySelectorAll('button')].filter((b) => re.test(b.textContent.trim()))
        const bottom = (re) => Math.max(0, ...named(re).map((b) => b.getBoundingClientRect().bottom))
        return {
          bar,
          main: bottom(/^(Pause|Stop|Resume|Finish and log)$/),
          discard: bottom(/^Discard$/),
          pills: named(/^Espresso$/).some((b) => b.getBoundingClientRect().height > 0),
          line: [...document.querySelectorAll('p.tnum')].map((p) => p.textContent.replace(/\s+/g, ' ').trim()),
        }
      })
      const label = `${paused ? 'paused' : 'running'}, ${scene.name}`
      check(m.main > 0 && m.main <= m.bar, `${label}: the controls end above the tab bar (${Math.round(m.main)} ≤ ${Math.round(m.bar)})`)
      if (paused && scene.name !== 'list') check(m.discard <= m.bar, `${label}: and so does Discard`)
      if (!paused) {
        check(!m.pills, `${label}: the method pills have folded away`)
        check(m.line.includes(scene.line), `${label}: the recipe line reads "${scene.line}"`)
      }
      if (shots) await page.screenshot({ path: `${shots}/${paused ? 'paused' : 'running'}-${scene.name}-${size}.png` })
    }
  }

  // From idle, scrolled down to Start: pressing it goes back to the top.
  await page.evaluate(() => {
    localStorage.removeItem('brew:session')
    localStorage.setItem('brew:startDelay', '3')
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('text=Target time')
  const start = page.getByRole('button', { name: 'Start', exact: true })
  await start.scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 200))
  const before = await page.evaluate(() => Math.round(window.scrollY))
  await start.click()
  await page.waitForTimeout(1200)
  const after = await page.evaluate(() => Math.round(window.scrollY))
  check(before > 100 && after === 0, `Start scrolls the page to the top (${before} → ${after})`)
  check(await page.getByRole('button', { name: 'Cancel', exact: true }).isVisible(), 'with the count-in and its Cancel in view')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.evaluate(() => localStorage.removeItem('brew:session'))
  await context.close()
}
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
