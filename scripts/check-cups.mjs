/**
 * Choosing the cup for a pour-over before it is suggested: clarity,
 * sweetness, body, or none.
 *
 * The suggester is never called. Every request to `suggest-brew` is answered
 * here, so nothing is spent from the daily allowance, and what the app sent
 * is kept to look at, which is the half worth checking: the cup that was on
 * when Suggest was tapped is the cup that goes, none goes when none was
 * chosen, and none ever goes with another method.
 *
 * The answer says which cup the recipe was designed for, the way the real
 * function does, or leaves it out, the way the function from before cups
 * does. The sheet must only claim "for sweetness" in the first case.
 *
 * What the function does with a cup is scripts/check-cups-fn.mjs. Neither
 * says what Claude makes of it.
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
const RECIPE = {
  name: 'Sweet Guji V60',
  summary: 'A rounder cup: a little less water and a slower finish bring the peach forward.',
  dose_g: 15,
  ratio: 16,
  target_s: 180,
  temp_c: 93,
  grind: 'Medium-fine',
  grind_note: 'No grinder is set in Settings, so this is a general grind: medium-fine, like table salt.',
  iced: false,
  ice_pct: null,
  pours: [
    { at_s: 0, water_g: 45 },
    { at_s: 45, water_g: 140 },
    { at_s: 90, water_g: 240 },
  ],
  drawdown_at_s: 125,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}

/** What a function that designed for the cup would call it, so the pictures read true. */
const FOR_CUP = {
  clarity: { name: 'Clean Guji V60', summary: 'Coarser and quicker, with more water, so the jasmine reads clearly.', ratio: 17, temp_c: 95 },
  sweetness: { name: 'Sweet Guji V60' },
  body: { name: 'Round Guji V60', summary: 'Finer, with less water and two big pours, for a heavier, syrupy cup.', ratio: 15, temp_c: 91 },
}

const browser = await chromium.launch()

for (const theme of ['light', 'dark']) {
  console.log(`\n${theme[0].toUpperCase()}${theme.slice(1)}`)
  // The installed app's height, not Safari's with its toolbars: that is where
  // this is used, and where the whole first step fits without scrolling.
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
  }, theme)

  // Every request the app made, and how the function answers: `echo` says
  // which cup it designed for, as the real one does; `holdNext()` keeps the
  // next answer back until it is released, to look at the sheet while it is
  // busy. The gate is made before the tap, since the app reads the journal
  // first and the request arrives here some time after.
  const sent = []
  let echo = true
  let gate = null
  const holdNext = () => {
    let release
    gate = new Promise((resolve) => (release = resolve))
    return release
  }
  await page.route('**/functions/v1/suggest-brew', async (route) => {
    const body = route.request().postDataJSON()
    sent.push(body)
    if (gate) {
      await gate
      gate = null
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        suggestion: echo && body.cup ? { ...RECIPE, ...FOR_CUP[body.cup], cup: body.cup } : RECIPE,
        grinder_scale: null,
      }),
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
  const on = async () => {
    const pressed = []
    for (const name of ['Clarity', 'Sweetness', 'Body']) {
      if ((await chip(name).getAttribute('aria-pressed')) === 'true') pressed.push(name)
    }
    return pressed.join()
  }
  // The sheet slides up; anything measured or photographed before it lands
  // is measured mid-slide.
  const open = async () => {
    await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
    await page.waitForTimeout(700)
  }
  const send = async () => {
    await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
    await sheet.getByRole('button', { name: 'Use this recipe' }).waitFor({ timeout: 8000 })
    await page.waitForTimeout(400)
  }
  const back = () => sheet.getByRole('button', { name: 'Back', exact: true }).click()
  const forLine = () => sheet.locator('span.label').first().innerText()

  await open()
  await sheet.locator('textarea').fill('A washed Guji, light roast, peach and jasmine.')
  check(
    (await chooser.getByRole('button').allInnerTexts()).join() === 'Clarity,Sweetness,Body',
    'the first step asks which cup: Clarity, Sweetness, Body',
  )
  check((await on()) === '' && /Up to Claude/.test(await chooser.innerText()), 'with none chosen, and saying that leaves it to Claude')
  const seen = await chooser.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const scroller = el.closest('.overflow-y-auto').getBoundingClientRect()
    return box.top >= scroller.top && box.bottom <= scroller.bottom
  })
  check(seen, 'in view without scrolling the sheet, at the installed app\'s height')
  if (shots) await page.screenshot({ path: `${shots}/ask-${theme}.png` })

  await send()
  check(sent.length === 1 && sent[0].cup === null && sent[0].method === 'pourover', 'suggesting like that sends no cup')
  check(!/for /i.test(await forLine()), `and the recipe is not said to be for one ("${await forLine()}")`)

  await back()
  await chooser.scrollIntoViewIfNeeded()
  const before = await chooser.boundingBox()
  await chip('Sweetness').click()
  check((await on()) === 'Sweetness' && /Round and sweet/.test(await chooser.innerText()), 'tapping Sweetness chooses it and says what it means')
  await chip('Body').click()
  check((await on()) === 'Body' && /Heavy and full/.test(await chooser.innerText()), 'tapping Body moves the choice: one at a time')
  await chip('Body').click()
  check((await on()) === '' && /Up to Claude/.test(await chooser.innerText()), 'tapping it again takes it back')
  await chip('Clarity').click()
  const after = await chooser.boundingBox()
  check(
    Math.abs(after.y - before.y) < 1 && Math.abs(after.height - before.height) < 1,
    `the chips hold still through all of it (${Math.round(before.y)} → ${Math.round(after.y)}, ${Math.round(after.height)} px tall)`,
  )
  const fits = await chooser.evaluate((el) => {
    const chips = [...el.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
    return { rows: new Set(chips.map((r) => Math.round(r.top))).size, height: Math.round(chips[0].height) }
  })
  check(fits.rows === 1 && fits.height >= 44, `three chips on one row, each a full ${fits.height} px to tap`)
  // The chip's colour is a transition; photographed at once it is caught halfway.
  await page.waitForTimeout(400)
  if (shots) await page.screenshot({ path: `${shots}/chosen-${theme}.png` })

  // Busy: the request is held, so the sheet can be looked at while it waits.
  const release = holdNext()
  await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
  await sheet.getByRole('status').waitFor({ timeout: 5000 })
  await chip('Body').dispatchEvent('click')
  check((await on()) === 'Clarity', 'while it is working the choice cannot be changed under it')
  release()
  await sheet.getByRole('button', { name: 'Use this recipe' }).waitFor({ timeout: 8000 })
  await page.waitForTimeout(400)
  check(sent.at(-1).cup === 'clarity', 'the cup that was on is the cup that was sent')
  check(/for clarity/i.test(await forLine()), `and the recipe says it is for it ("${await forLine()}")`)
  if (shots) await page.screenshot({ path: `${shots}/recipe-${theme}.png` })

  if (theme === 'light') {
    await back()
    check((await on()) === 'Clarity', 'going back keeps the choice, so another cup is a tap away')
    await chip('Body').click()
    await send()
    check(sent.at(-1).cup === 'body' && /for body/i.test(await forLine()), 'and suggesting again asks for the new one')

    // The function from before cups takes no notice of the choice and does
    // not say it designed for one.
    echo = false
    await back()
    await send()
    check(sent.at(-1).cup === 'body' && !/for /i.test(await forLine()), 'a function that does not say it designed for the cup is not credited with it')
    echo = true

    await sheet.getByRole('button', { name: 'Use this recipe' }).click()
    await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
    await open()
    check((await on()) === '' && (await sheet.locator('textarea').inputValue()) === '', 'the sheet opens fresh the next time: no cup, no words')
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})

    // Another method has no cups to ask about, and sends none.
    await page.getByRole('button', { name: 'French press', exact: true }).click()
    await page.waitForTimeout(400)
    await open()
    await sheet.locator('textarea').fill('A natural Brazil, medium roast.')
    check((await chooser.count()) === 0, 'French press is not asked which cup')
    await send()
    check(sent.at(-1).method === 'frenchpress' && sent.at(-1).cup === null, 'and sends none')
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
