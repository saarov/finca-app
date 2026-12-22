/**
 * The brew overview: a pour-over's steps gone over before Start, with
 * Claude's reasons on a recipe it suggested.
 *
 * The suggester is never called. Requests to `suggest-brew` are answered
 * here with a recipe and its reasons, shaped the way the function sends them
 * after it has dropped the ones that rest on nothing (that half is
 * scripts/check-overview-fn.mjs). One reason here names a basis this build
 * does not know, to see that the sheet will not show what it cannot credit.
 *
 * What is checked is what somebody reads off the sheet: the steps in order,
 * each with its time, what it adds and what the scale should say; the
 * reasons under the steps they belong to and the sources credited for them;
 * that the notes are put away when the recipe is changed and come back when
 * it is changed back; that a plan built by hand is the same sheet with no
 * notes; and that Start at its foot starts the brew.
 *
 * Nothing is saved: the one brew it starts is logged, and the save is
 * answered here rather than by the database.
 * `--shots <dir>` saves the sheet, light and dark.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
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

const RECIPE = {
  name: 'Clean Guji V60',
  summary: 'A light, clean cup that keeps the peach and jasmine apart.',
  dose_g: 15,
  ratio: 16,
  target_s: 170,
  temp_c: 96,
  grind: 'Medium-fine',
  grind_note: 'No grinder is set in Settings, so this is a general grind: medium-fine, like table salt.',
  iced: false,
  ice_pct: null,
  pours: [
    { at_s: 0, water_g: 45, how: 'Swirl hard, then rest.', why: 'A long bloom lets the gas out of a fresh light roast, so the rest extracts evenly.', basis: 'bloom' },
    { at_s: 45, water_g: 140, how: '', why: 'A bigger share early leans the cup towards its acidity.', basis: 'split' },
    { at_s: 85, water_g: 240, how: 'Pour low and steady, then a gentle spin, then stand back and let it go for as long as it wants', why: 'This one is here because the moon is waxing.', basis: 'astrology' },
  ],
  drawdown_at_s: 115,
  drawdown_how: 'Stir once each way, swirl as it drains',
  reasons: {
    ratio: { why: 'More water to the gram keeps it light, sweet and tea-like.', basis: 'strength' },
    temp: { why: 'Hot, because a light roast needs it to give up its sweetness.', basis: 'temperature' },
    drawdown: { why: 'A level bed here means the water went through evenly.', basis: 'drawdown' },
  },
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}

const browser = await chromium.launch()

for (const theme of ['light', 'dark']) {
  console.log(`\n${theme[0].toUpperCase()}${theme.slice(1)}`)
  // The installed app's height; see check-cups.mjs.
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
    // A session left by an earlier run would be restored over the defaults.
    if (!sessionStorage.getItem('cleared')) {
      localStorage.removeItem('brew:session')
      sessionStorage.setItem('cleared', '1')
    }
  }, theme)

  const sent = []
  await page.route('**/functions/v1/suggest-brew', async (route) => {
    sent.push(route.request().postDataJSON())
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ suggestion: RECIPE, grinder_scale: null }),
    })
  })

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  const link = page.getByRole('button', { name: /Go over the steps/ })
  const sheet = page.getByRole('dialog', { name: 'Brew overview' })
  const rows = sheet.locator('ol > li')
  const row = (label) => rows.filter({ has: page.getByText(label, { exact: true }) })
  const open = async () => {
    await link.click()
    await sheet.waitFor({ timeout: 4000 })
    await page.waitForTimeout(700)
  }
  const close = async () => {
    await sheet.getByRole('button', { name: 'Back', exact: true }).click()
    await sheet.waitFor({ state: 'hidden', timeout: 4000 })
  }

  check((await link.count()) === 0, 'with only a target time there is no plan to go over, and no link')

  // A recipe from Claude, with its reasons.
  await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
  const suggest = page.getByRole('dialog')
  await page.waitForTimeout(700)
  await suggest.locator('textarea').fill('A washed Guji, light roast, peach and jasmine.')
  await suggest.getByRole('button', { name: /Suggest a recipe/ }).click()
  await suggest.getByRole('button', { name: 'Use this recipe' }).click()
  await suggest.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
  check(sent.at(-1).explain === true, 'a pour-over suggestion asks for the reasons')

  check(await link.isVisible(), 'with a plan on the tab, the way in is under Start')
  const tile = await link.evaluate((el) => {
    const start = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Start').getBoundingClientRect()
    const box = el.getBoundingClientRect()
    const icon = el.querySelector('svg').parentElement.getBoundingClientRect()
    return { under: box.top >= start.bottom, wide: Math.abs(box.width - start.width) < 1, tall: Math.round(box.height), icon: `${Math.round(icon.width)}×${Math.round(icon.height)}`, onScreen: box.bottom <= innerHeight - 69 }
  })
  check(tile.under && tile.wide && tile.tall >= 56, `a tile as wide as Start and ${tile.tall} px tall, not a line of text`)
  check(tile.icon === '36×36', `with its icon in a circle the size of the suggester's (${tile.icon})`)
  check(tile.onScreen, 'in view without scrolling, clear of the tab bar')
  check(/With notes on each step/.test(await link.innerText()), 'on a recipe from Claude it says the notes are inside')
  if (shots) {
    // The toast from "Use this recipe" sits over the tile for a few seconds.
    await page.waitForTimeout(3500)
    await page.screenshot({ path: `${shots}/tab-${theme}.png` })
  }
  await open()
  const text = await sheet.innerText()
  check(/Clean Guji V60/.test(text) && /keeps the peach and jasmine apart/.test(text), 'it opens on what Claude called the recipe and said of it')
  const figures = (await sheet.locator('dl').innerText()).replace(/\s+/g, ' ')
  check(/COFFEE 15 g WATER 240 g TEMP 96 °C TIME 2:50/i.test(figures), `the four figures across the top (${figures})`)

  check((await rows.count()) === 4, 'four steps: a bloom, two pours and the drawdown')
  const read = async (label) => (await row(label).innerText()).replace(/\s+/g, ' ')
  check(/^0:00 Bloom to 45 g Pour 45 g\. Swirl hard, then rest\. Next pour from 0:45\./.test(await read('Bloom')), `the bloom: when, how much, what the hands do, and when the next comes (${(await read('Bloom')).slice(0, 70)})`)
  check(/^0:45 First pour to 140 g Add 95 g\. Next pour from 1:25\./.test(await read('First pour')), 'a pour says what it adds, with what the scale will read beside its name')
  check(/^1:25 Second pour to 240 g Add 100 g\. It drains from 1:55\./.test(await read('Second pour')), 'the last pour says when the draining starts, and an instruction too long for the line is left out')
  check(/^1:55 Drawdown Stir once each way, swirl as it drains\. Done at about 2:50\./.test(await read('Drawdown')), 'the drawdown says what the hands do and when it is done')

  const bar = await row('First pour').locator('span.bg-water').last().evaluate((el) => {
    const track = el.parentElement.getBoundingClientRect().width
    return { was: el.previousElementSibling.getBoundingClientRect().width / track, adds: el.getBoundingClientRect().width / track }
  })
  check(Math.abs(bar.was - 45 / 240) < 0.01 && Math.abs(bar.adds - 95 / 240) < 0.01, `its bar shows the water already in and what this pour adds (${bar.was.toFixed(2)} + ${bar.adds.toFixed(2)})`)

  check(/lets the gas out/.test(await read('Bloom')) && /leans the cup towards its acidity/.test(await read('First pour')), 'each reason sits under the step it is about')
  check(/A level bed here/.test(await read('Drawdown')), 'the drawdown has its own')
  check(!/moon is waxing/.test(text), 'a reason resting on something this build cannot credit is not shown')
  check(/1:16 More water to the gram/.test(text.replace(/\s+/g, ' ')) && /96 °C Hot, because/.test(text.replace(/\s+/g, ' ')), 'the ratio and the temperature are explained by their figures')
  check(
    /Claude’s notes draw on UC Davis Coffee Center research, James Hoffmann, Barista Hustle, Tetsu Kasuya’s 4:6 method, Perfect Daily Grind, World Brewers Cup recipes, Wonderstate Coffee, Scott Rao and Standout Coffee\./.test(text),
    `and the sources behind the notes are credited, each once: ${text.match(/Claude’s notes draw on [^.]*\./)?.[0]}`,
  )
  if (shots) {
    await page.screenshot({ path: `${shots}/overview-${theme}.png` })
    await rows.last().scrollIntoViewIfNeeded()
    await sheet.getByText(/Claude’s notes draw on/).scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${shots}/overview-foot-${theme}.png` })
  }

  if (theme === 'light') {
    // Change the recipe: the notes were written for 1:16.
    await close()
    const ratio = page.getByLabel('Ratio')
    await ratio.fill('15')
    await ratio.blur()
    await open()
    let now = await sheet.innerText()
    check(!/lets the gas out/.test(now) && !/Claude’s notes draw on/.test(now) && !/Clean Guji V60/.test(now), 'with the ratio changed, the notes are put away')
    check(/You’ve changed this recipe since Claude suggested it/.test(now), 'and the sheet says why')
    check(/3 pours · 225 g · 2:50/.test(await link.innerText()), `the tile stops promising notes and says what the plan is (${(await link.innerText()).replace(/\s+/g, ' ')})`)
    check(/to 42 g/.test(now) && (await rows.count()) === 4, 'the steps themselves follow the new recipe')
    await close()
    await ratio.fill('16')
    await ratio.blur()
    await open()
    now = await sheet.innerText()
    check(/lets the gas out/.test(now) && !/You’ve changed this recipe/.test(now), 'put the ratio back and the notes come back')

    // Start from the foot of the sheet.
    await sheet.getByRole('button', { name: 'Start', exact: true }).click()
    await sheet.waitFor({ state: 'hidden', timeout: 4000 })
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
    await cancel.waitFor({ timeout: 4000 }).then(
      () => check(true, 'Start at its foot closes the sheet and starts the count-in'),
      () => check(false, 'Start at its foot closes the sheet and starts the count-in'),
    )
    check((await link.count()) === 0, 'the way in is gone once the brew is under way')
    // Past the count-in, the bloom's instruction is on the timer, beside its
    // countdown. Then the brew is thrown away, so nothing is saved.
    await cancel.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {})
    const readout = page.getByText('Swirl hard, then rest', { exact: true })
    await readout.waitFor({ timeout: 4000 }).catch(() => {})
    const line = (await readout.count()) ? await readout.locator('..').innerText() : ''
    check(/^Swirl hard, then rest · First pour in \d+s$/.test(line), `the running bloom says what to do and counts down to the next pour (${line})`)
    await page.screenshot({ path: `.shots/overview-running-${theme}.png` })
    // What the Live Activity is sent at this moment, worked out by the app's
    // own module from the running session (check-ios-native.mjs fakes the
    // bridge and checks the sending; this is what is in it).
    const activity = await page.evaluate(async () => {
      const { describeBrew } = await import('/src/lib/brewActivity.tsx')
      const { setup, timer } = JSON.parse(localStorage.getItem('brew:session'))
      return describeBrew(setup, timer, null, Date.now())
    })
    check(
      activity.stage?.how === 'Swirl hard, then rest' && activity.next?.label === 'First pour' && !('how' in activity.next),
      `the Live Activity is sent the bloom's instruction, and none for a pour without one (${JSON.stringify(activity.stage)})`,
    )

    // Logged, the suggested recipe stays on the tab with its notes, as a
    // saved recipe does: the save used to reset the dose and temperature and
    // drop the notes while the pours stayed. The save is answered here, so
    // nothing reaches the database.
    const posted = []
    await page.route('**/rest/v1/brews*', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      const brew = route.request().postDataJSON()
      posted.push(brew)
      await route.fulfill({
        status: 201,
        contentType: 'application/vnd.pgrst.object+json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ ...brew, created_at: new Date().toISOString() }),
      })
    })
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    await page.getByRole('button', { name: 'Save brew' }).click()
    await page.waitForTimeout(2500)
    await page.unroute('**/rest/v1/brews*')
    await page.goto(base, { waitUntil: 'networkidle' })
    await page.waitForSelector('text=Target time')
    await open()
    now = await sheet.innerText()
    check(posted.length === 1 && /lets the gas out/.test(now) && /TEMP 96 °C/i.test(now.replace(/\s+/g, ' ')), 'once it is logged, the recipe and its notes are still there to brew again')
    await close()

    // A plan built by hand: the same sheet, no notes.
    await page.getByRole('button', { name: 'French press', exact: true }).click()
    await page.waitForTimeout(300)
    check((await link.count()) === 0, 'French press has no overview')
    await page.getByRole('button', { name: 'Pour-over', exact: true }).click()
    await page.waitForTimeout(300)
    await page.getByRole('switch', { name: 'Staged pours' }).click()
    await page.waitForTimeout(500)
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(300)
      await page.screenshot({ path: `${shots}/tab-by-hand-${theme}.png` })
    }
    await open()
    now = await sheet.innerText()
    check((await rows.count()) >= 3 && /Bloom/.test(now) && /Drawdown/.test(now), `a plan set up by hand is gone over the same way (${await rows.count()} steps)`)
    check(!/Claude/.test(now) && (await sheet.locator('h3').count()) === 0, 'with no notes, and no mention of Claude')
    check(/TEMP –/i.test((await sheet.locator('dl').innerText()).replace(/\s+/g, ' ')), 'a temperature that is not set is a dash, not a guess')
    if (shots) await page.screenshot({ path: `${shots}/overview-by-hand-${theme}.png` })
    await close()
    await page.getByRole('switch', { name: 'Staged pours' }).click()
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
