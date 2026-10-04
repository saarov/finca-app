/**
 * The pour graph, in every state it can be in, without brewing anything.
 *
 * The graph is drawn from two things the app already keeps in storage so a
 * reload does not lose a brew: the session (`brew:session`) and the scale's
 * curve (`scale:curve`), which is restored as long as it belongs to the run
 * the session describes. So this writes both, with the timer paused at the
 * moment worth looking at, and loads the page. Nothing above storage is
 * faked: the session restores, the provider hands the curve to the graph,
 * and the graph is the real one. No scale, real or pretend, is needed, and
 * nothing waits three minutes for a pour.
 *
 * The saved brew's chart is checked the same way and for the same reason
 * without saving one. The newest brew in History is opened and its row is
 * given a plan and a curve on the way back from the server, so the page
 * draws them and the account is left exactly as it was. It needs a brew to
 * be there (`npm run seed`).
 *
 * Screenshots go to `.shots/pour-graph/`, or wherever OUT says. They are
 * Chromium's: layout and colour, not how Safari sets the type.
 *
 *   node scripts/check-pour-graph.mjs [http://localhost:5173]
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const out = process.env.OUT ?? '/path/to/finca/.shots/pour-graph'
await mkdir(out, { recursive: true })
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

/* The plans ---------------------------------------------------------------- */

const stage = (id, label, atS, waterPct) => ({ id, label, atS, waterPct })
// The pour-over the app starts with: a bloom, two pours, a drawdown.
const USUAL = [
  stage('bloom', 'Bloom', 0, 0.125),
  stage('pour1', 'First pour', 60, 0.6),
  stage('pour2', 'Second pour', 100, 1),
  stage('drawdown', 'Drawdown', 140, null),
]
// Five pours a few seconds apart, two of them to nearly the same weight:
// the plan that used to pile its labels on top of each other.
const CROWDED = [
  stage('bloom', 'Bloom', 0, 0.125),
  stage('pour1', 'First pour', 30, 0.3),
  stage('pour2', 'Second pour', 35, 0.34),
  stage('pour3', 'Third pour', 40, 0.6),
  stage('pour4', 'Fourth pour', 45, 0.8),
  stage('pour5', 'Fifth pour', 50, 1),
  stage('drawdown', 'Drawdown', 120, null),
]

/**
 * What a scale would have recorded pouring a plan by hand: each pour ramps
 * over a few seconds, a little late and a little uneven, in half-second steps.
 */
function pourCurve(stages, totalG, untilS, { overshoot = 1, dropout = null } = {}) {
  const g = []
  let level = 0
  for (let i = 0; i * 0.5 <= untilS; i++) {
    const s = i * 0.5
    let target = 0
    for (const st of stages) {
      if (st.waterPct === null || st.atS > s) continue
      const full = st.waterPct * totalG * overshoot
      const rampS = Math.max(4, (full - target) / 9)
      const into = Math.min(1, Math.max(0, (s - st.atS - 1.5) / rampS))
      target = target + (full - target) * into
    }
    // A real scale sits still between pours and is only uneven during one.
    const pouring = target - level > 0.05
    level = Math.max(level, target)
    const wobble = pouring ? Math.sin(i * 1.7) * 0.6 : 0
    g.push(dropout && s >= dropout[0] && s < dropout[1] ? null : Math.round((level + wobble) * 10) / 10)
  }
  return g
}

function session({ stages, targetS = 180, elapsedS, curve = null }) {
  const startedAt = Date.now() - 600_000
  return {
    'brew:session': {
      setup: {
        method: 'pourover',
        doseG: 15,
        ratio: 16,
        targetS,
        useTarget: true,
        tempC: null,
        grind: '',
        useStages: true,
        timedStages: true,
        linkPours: false,
        iced: false,
        icePct: 30,
        stages,
        recipeId: null,
      },
      // Paused, so the moment holds still for the picture.
      timer: { status: 'paused', startedAt, pausedTotal: 0, pausedAt: startedAt + elapsedS * 1000 },
      savedAt: Date.now(),
    },
    'scale:curve': curve ? { startedAt, g: curve } : null,
  }
}

const SCENES = [
  { name: 'plan', note: 'timer only, 1:20 in', make: () => session({ stages: USUAL, elapsedS: 80 }), marks: 3 },
  {
    name: 'scale',
    note: 'scale connected, mid second pour',
    make: () => session({ stages: USUAL, elapsedS: 80, curve: pourCurve(USUAL, 240, 80) }),
    marks: 3,
    poured: true,
  },
  {
    name: 'crowded',
    note: 'five pours seconds apart',
    make: () => session({ stages: CROWDED, targetS: 150, elapsedS: 43, curve: pourCurve(CROWDED, 240, 43) }),
    marks: 6,
    poured: true,
  },
  { name: 'over', note: 'past the target, no scale', make: () => session({ stages: USUAL, elapsedS: 205 }), marks: 3 },
  {
    name: 'overpour',
    note: 'poured a fifth too much, with a dropout',
    make: () =>
      session({
        stages: USUAL,
        elapsedS: 150,
        curve: pourCurve(USUAL, 240, 150, { overshoot: 1.2, dropout: [70, 76] }),
      }),
    marks: 3,
    poured: true,
  },
  { name: 'start', note: 'the first second', make: () => session({ stages: USUAL, elapsedS: 1 }), marks: 3 },
]

/* The run ------------------------------------------------------------------ */

const browser = await chromium.launch()

async function open(viewport, theme) {
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], ...(viewport ? { viewport } : {}) })
  const page = await context.newPage()
  page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await page.addInitScript((theme) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', theme)
    localStorage.setItem('brew:planView', 'graph')
  }, theme)
  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')
  return page
}

async function scene(page, s, tag) {
  const stored = s.make()
  await page.evaluate((stored) => {
    for (const [key, value] of Object.entries(stored)) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(value))
    }
  }, stored)
  await page.goto(base, { waitUntil: 'networkidle' })
  const graph = page.locator('svg[aria-label^="Pour plan:"]')
  await graph.waitFor({ timeout: 10000 })
  // The outline draws itself in; the picture is of the graph, not of that.
  await page.waitForTimeout(700)
  const marks = await graph.locator('text.jug-mark').count()
  check(marks === s.marks, `${tag} ${s.name}: every pour's weight is down the side (${marks} of ${s.marks})`)
  if (s.poured !== undefined) {
    const copper = await graph.locator('path[stroke="var(--accent)"]').count()
    check(copper === 1, `${tag} ${s.name}: the scale's line is drawn`)
  }
  const box = await graph.boundingBox()
  const marksInside = await graph.locator('text.jug-mark').evaluateAll((els, right) => {
    const boxes = els.map((el) => el.getBoundingClientRect())
    const overlap = boxes.some((a, i) => boxes.some((b, j) => j > i && a.bottom > b.top + 1 && b.bottom > a.top + 1))
    return { overlap, off: boxes.some((b) => b.right > right + 1) }
  }, box.x + box.width)
  check(!marksInside.overlap, `${tag} ${s.name}: and no two of them touch`)
  check(!marksInside.off, `${tag} ${s.name}: and none runs off the edge`)
  await page.screenshot({
    path: `${out}/${tag}-${s.name}.png`,
    clip: { x: 0, y: Math.max(0, box.y - 190), width: page.viewportSize().width, height: box.height + 230 },
  })
}

for (const [tag, viewport, theme, names] of [
  ['light', null, 'light', null],
  ['dark', null, 'dark', ['plan', 'scale', 'crowded', 'over']],
  ['narrow', { width: 320, height: 640 }, 'light', ['scale', 'crowded']],
]) {
  console.log(`\n${tag}`)
  const page = await open(viewport, theme)
  for (const s of SCENES) if (!names || names.includes(s.name)) await scene(page, s, tag)
  await page.evaluate(() => {
    localStorage.removeItem('brew:session')
    localStorage.removeItem('scale:curve')
  })
  await page.context().close()
}

/* The saved brew ----------------------------------------------------------- */

for (const theme of ['light', 'dark']) {
  console.log(`\nhistory, ${theme}`)
  const page = await open(null, theme)
  for (const [name, patch] of [
    [
      'planned',
      {
        stages: USUAL,
        target_time_s: 180,
        yield_g: 240,
        weight_curve: { v: 1, stepS: 0.5, g: pourCurve(USUAL, 240, 171, { overshoot: 1.04 }) },
      },
    ],
    [
      'unplanned',
      { stages: [], target_time_s: null, yield_g: 252, weight_curve: { v: 1, stepS: 0.5, g: pourCurve(USUAL, 252, 160) } },
    ],
  ]) {
    await page.unroute('**/rest/v1/brews*').catch(() => {})
    await page.route('**/rest/v1/brews*', async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const response = await route.fetch()
      const body = await response.json().catch(() => null)
      if (!body) return route.fulfill({ response })
      const patched = Array.isArray(body) ? body.map((row) => ({ ...row, ...patch })) : { ...body, ...patch }
      return route.fulfill({ response, json: patched })
    })
    await page.goto(`${base}/history`, { waitUntil: 'networkidle' })
    const first = page.locator('a[href^="/history/"]').first()
    if (!(await first.isVisible().catch(() => false))) {
      console.log('  (no brew in History to open; run `npm run seed`)')
      break
    }
    await first.click()
    const chart = page.locator('svg[aria-label^="Weight over the brew:"]')
    await chart.waitFor({ timeout: 10000 })
    await page.waitForTimeout(400)
    check(await page.getByText('On the scale').isVisible(), `${name}: the figures under the pour are there`)
    const marks = await chart.locator('text.jug-mark').count()
    check(
      marks === (name === 'planned' ? 3 : 1),
      `${name}: ${name === 'planned' ? "the plan's weights stand beside the pour" : 'with no plan, the one mark is what was poured'} (${marks})`,
    )
    const planLine = await chart.locator('path[stroke="var(--water)"]').count()
    check(planLine === (name === 'planned' ? 1 : 0), `${name}: the plan's outline is ${name === 'planned' ? 'behind it' : 'not invented'}`)
    await chart.scrollIntoViewIfNeeded()
    const box = await chart.boundingBox()
    await page.screenshot({
      path: `${out}/history-${theme}-${name}.png`,
      clip: { x: 0, y: Math.max(0, box.y - 70), width: page.viewportSize().width, height: box.height + 150 },
    })
  }
  await page.context().close()
}

await browser.close()
console.log(`\nPictures in ${out}`)
console.log(failures ? `${failures} failed` : 'All good')
process.exit(failures ? 1 : 0)
