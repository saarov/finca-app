/**
 * The choice of cups on a suggested pour-over: clarity, sweetness or body.
 *
 * The suggester is never called. Every request to `suggest-brew` is answered
 * here with the recipe the test wants, so nothing is spent from the daily
 * allowance and the sheet can be shown answers the real function would be
 * unlikely to give twice: a cup named two times, a plan that does not add up,
 * a summary three lines longer than its neighbours'.
 *
 * What it checks is the app's half: that the choice is offered when the
 * answer holds one and not otherwise, that tapping a cup changes the recipe
 * without moving the chips, and that the cup on show is the one "Use this
 * recipe" sets. The function's half, which decides whether to offer a choice
 * at all, is scripts/check-cups-fn.mjs. Neither says what Claude answers.
 *
 * Nothing is saved, so there is nothing to tidy up. `--shots <dir>` saves
 * the sheet, light and dark.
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

/** A recipe as the function sends one, after it has settled the grind. */
const recipe = (over = {}) => ({
  name: 'Sweet Guji V60',
  summary: 'A rounder cup: a little less water and a slower finish bring the peach forward.',
  dose_g: 15,
  ratio: 16,
  target_s: 180,
  temp_c: 93,
  grind: 'Medium-fine',
  grind_note: 'No grinder is set in Settings, so this is a general grind: medium-fine, like table salt.',
  pours: [
    { at_s: 0, water_g: 45 },
    { at_s: 45, water_g: 140 },
    { at_s: 90, water_g: 240 },
  ],
  drawdown_at_s: 125,
  ...over,
})
const CLARITY = {
  cup: 'clarity',
  ...recipe({
    name: 'Clean Guji V60',
    summary: 'Coarser and quicker, with more water, so the jasmine reads clearly.',
    ratio: 17,
    target_s: 165,
    temp_c: 95,
    grind: 'Medium',
    pours: [
      { at_s: 0, water_g: 45 },
      { at_s: 40, water_g: 150 },
      { at_s: 80, water_g: 255 },
    ],
    drawdown_at_s: 110,
  }),
}
const BODY = {
  cup: 'body',
  ...recipe({
    name: 'Round Guji V60',
    // Longer than the others on purpose: the sheet must not grow and shrink
    // with whichever cup is on show.
    summary:
      'Finer, with less water and two big pours that stir the bed, for a heavier, syrupy cup. You lose some of the florals and get more of the fruit as jam. Worth it on a cold morning, less so if the jasmine is why you bought the bag.',
    ratio: 15,
    target_s: 195,
    temp_c: 91,
    grind: 'Fine',
    pours: [
      { at_s: 0, water_g: 45 },
      { at_s: 50, water_g: 225 },
    ],
    drawdown_at_s: 120,
  }),
}
const main = (over = {}) => ({
  ...recipe(),
  iced: false,
  ice_pct: null,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
  cup: 'sweetness',
  other_cups: [CLARITY, BODY],
  ...over,
})

const browser = await chromium.launch()

for (const theme of ['light', 'dark']) {
  console.log(`\n${theme[0].toUpperCase()}${theme.slice(1)}`)
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'] })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
  }, theme)

  // What the function is made to answer next, and how often it was asked.
  let answer = main()
  let asked = 0
  await page.route('**/functions/v1/suggest-brew', async (route) => {
    asked++
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ suggestion: answer, grinder_scale: null }),
    })
  })

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  const sheet = page.getByRole('dialog')
  const chooser = sheet.getByRole('group', { name: 'Which cup?' })
  const chip = (name) => chooser.getByRole('button', { name, exact: true })
  const heading = sheet.locator('h3:visible')
  const facts = () => sheet.locator('p.tnum:visible').innerText()

  /** Open the sheet, describe a coffee, and get `next` back as the answer. */
  const suggest = async (next, words = 'A washed Guji, light roast, peach and jasmine.') => {
    answer = next
    if (!(await sheet.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
    } else if (await sheet.getByRole('button', { name: 'Back', exact: true }).isVisible().catch(() => false)) {
      await sheet.getByRole('button', { name: 'Back', exact: true }).click()
    }
    await sheet.locator('textarea').fill(words)
    await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
    await sheet.getByRole('button', { name: 'Use this recipe' }).waitFor({ timeout: 8000 })
    await page.waitForTimeout(500)
  }

  await suggest(main())
  check(asked === 1, 'one request, answered here and not by Claude')
  check(
    (await chooser.getByRole('button').allInnerTexts()).join() === 'Clarity,Sweetness,Body',
    'three cups are offered, in their own order whichever came first',
  )
  check(
    (await chip('Sweetness').getAttribute('aria-pressed')) === 'true' &&
      (await chip('Clarity').getAttribute('aria-pressed')) === 'false',
    'the one Claude would brew is the one selected',
  )
  check(/Sweetness suits it best/.test(await chooser.innerText()), 'and it is named as the pick')
  check((await heading.innerText()) === 'Sweet Guji V60' && /1:16\b/.test(await facts()), `its recipe is the one on show (${await facts()})`)
  check((await sheet.locator('h3').count()) === 3 && (await heading.count()) === 1, 'the other two are laid out under it, unseen')

  const before = { chips: await chooser.boundingBox(), sheet: await sheet.boundingBox(), use: await sheet.getByRole('button', { name: 'Use this recipe' }).boundingBox() }
  if (shots) await page.screenshot({ path: `${shots}/cups-${theme}.png` })

  await chip('Body').click()
  await page.waitForTimeout(450)
  check((await heading.innerText()) === 'Round Guji V60', 'tapping Body brings its recipe up')
  check(/1:15\b/.test(await facts()) && /91 °C/.test(await facts()) && /3 stages/.test(await facts()), `with its own figures, two pours and the drawdown (${await facts()})`)
  check(/Fine/.test(await sheet.locator('div:visible > span.tnum').innerText()), 'and its own grind')
  check(/Sweetness suits it best/.test(await chooser.innerText()), 'the pick is still named after tapping away from it')
  const after = { chips: await chooser.boundingBox(), sheet: await sheet.boundingBox(), use: await sheet.getByRole('button', { name: 'Use this recipe' }).boundingBox() }
  check(
    Math.abs(after.chips.y - before.chips.y) < 1 && Math.abs(after.sheet.height - before.sheet.height) < 1 && Math.abs(after.use.y - before.use.y) < 1,
    `the chips and the sheet stay where they were, though this summary is the long one (chips at ${Math.round(before.chips.y)} → ${Math.round(after.chips.y)})`,
  )
  if (shots) await page.screenshot({ path: `${shots}/cups-body-${theme}.png` })

  await chip('Clarity').click()
  await page.waitForTimeout(450)
  check((await heading.innerText()) === 'Clean Guji V60' && /1:17\b/.test(await facts()), 'Clarity the same')
  await sheet.getByRole('button', { name: 'Use this recipe' }).click()
  await page.getByText('“Clean Guji V60” is set').waitFor({ timeout: 4000 }).then(
    () => check(true, 'using it says which recipe was set'),
    () => check(false, 'using it says which recipe was set'),
  )
  await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
  const tab = await page.locator('main').innerText()
  check(/1:17\b/.test(tab) && /95\s*°C/.test(tab), 'and the Brew tab holds the cup that was on show, not the first one')

  if (theme === 'light') {
    await suggest(main({ iced: true, ice_pct: 35 }), 'A washed Guji. Make it iced.')
    await chip('Body').click()
    await page.waitForTimeout(450)
    check(/iced 35%/.test(await facts()), `ice is decided once and holds for every cup (${await facts()})`)

    await suggest(main({ other_cups: [CLARITY, { ...BODY, pours: [{ at_s: 0, water_g: 200 }, { at_s: 20, water_g: 190 }] }] }))
    await chip('Body').click()
    await page.waitForTimeout(450)
    check(!/stages/.test(await facts()) && /1:15\b/.test(await facts()), `a cup whose pours do not add up keeps its figures and loses the plan (${await facts()})`)
    await chip('Clarity').click()
    await page.waitForTimeout(450)
    check(/4 stages/.test(await facts()), 'and the others keep theirs')

    await suggest(main({ other_cups: [{ ...CLARITY, cup: 'sweetness' }, { ...BODY, cup: 'strength' }, BODY, { ...CLARITY, cup: 'body' }, null] }))
    check(
      (await chooser.getByRole('button').allInnerTexts()).join() === 'Sweetness,Body',
      'a cup named twice, the main one given again and a cup that is not one are left out',
    )
    await chip('Body').click()
    await page.waitForTimeout(450)
    check((await heading.innerText()) === 'Round Guji V60', 'and a cup named twice is the first of the two')

    await suggest(main({ other_cups: [{ ...CLARITY, cup: 'sweetness' }] }))
    check((await chooser.count()) === 0 && (await heading.innerText()) === 'Sweet Guji V60', 'one cup is not a choice: the recipe alone')

    const { cup: _cup, other_cups: _others, ...single } = main()
    await suggest(single, 'Something sweet and heavy.')
    check(
      (await chooser.count()) === 0 && (await sheet.locator('h3').count()) === 1 && (await heading.innerText()) === 'Sweet Guji V60',
      'an answer with no cups, as when a cup was asked for or the function is the old one, is the one recipe',
    )
    if (shots) await page.screenshot({ path: `${shots}/one-recipe-${theme}.png` })
    await sheet.getByRole('button', { name: 'Use this recipe' }).click()
    await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})

    // Another method: the function never sends cups for one, and the app
    // would not show them if it did.
    await page.getByRole('button', { name: 'French press', exact: true }).click()
    await page.waitForTimeout(400)
    await suggest(main({ ratio: 15, target_s: 240, pours: null, drawdown_at_s: null, stage_starts: [0, 30, 210] }))
    check((await chooser.count()) === 0 && (await sheet.locator('h3').count()) === 1, 'no cups on a French press, even from an answer that names them')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Pour over', exact: true }).click().catch(() => {})
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
