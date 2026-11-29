/**
 * Work mode, without the Work tables.
 *
 * The database is answered here: `works_here` says yes, and `work_coffees`
 * answers with the first lineup exactly as scripts/work-seed.mjs would write
 * it (scripts/work/lineup.mjs), so this runs before the schema block is
 * applied and writes nothing. What it checks is the phone's half:
 *
 * - Settings shows the Work switch to someone who works there, and not to
 *   someone who does not.
 * - With it on, the tab bar is the Brew tab alone, the method row and the
 *   suggester are gone, and the coffees are listed.
 * - Choosing a coffee puts its Clarity recipe on the tab, through the
 *   suggester's own reading: the figures, the plan of pours, the EK43
 *   setting; and each cup puts its own on.
 * - The overview opens with the recipe's notes and credits.
 * - Stop only stops, and Done clears the clock with no log sheet.
 *
 * Every recipe is also run through that reading, in the page: each must come
 * out as a timed plan with the pours it was written with and its notes, or
 * the app would have quietly dropped it to a plain target time.
 *
 * `--shots <dir>` saves the tab, light and dark.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { COFFEES, CUPS, suggestionFor } from './work/lineup.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shotsAt = process.argv.indexOf('--shots')
const shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null
if (shots) await mkdir(shots, { recursive: true })
const raw = await readFile(new URL('../.e2e.local', import.meta.url), 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const now = new Date().toISOString()
const LINEUP = COFFEES.map((c, position) => {
  const id = `00000000-0000-4000-8000-${String(c.shop_id).padStart(12, '0')}`
  return {
    id,
    shop_id: c.shop_id,
    name: c.name,
    origin: c.origin,
    process: c.process,
    roast: c.roast,
    flavours: c.flavours,
    link: c.link,
    in_stock: true,
    listed: true,
    position,
    created_at: now,
    updated_at: now,
    work_recipes: CUPS.map((cup, i) => ({
      id: `${id.slice(0, -1)}${i}`,
      coffee_id: id,
      cup,
      suggestion: suggestionFor(c, cup),
      created_at: now,
      updated_at: now,
    })),
  }
})

const browser = await chromium.launch()

async function open(theme, worksHere) {
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
    localStorage.setItem('brew:startDelay', '0')
  }, theme)
  const json = (body) => ({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  })
  await page.route('**/rest/v1/rpc/works_here', (route) => route.fulfill(json(worksHere)))
  await page.route('**/rest/v1/work_coffees*', (route) => route.fulfill(json(LINEUP)))

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Start' }).waitFor()
  return { page, context }
}

// Someone who does not work there sees nothing of it.
{
  console.log('\nNot at the café')
  const { page, context } = await open('light', false)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByText('Appearance').waitFor()
  await page.waitForTimeout(600)
  check((await page.getByRole('switch', { name: 'Work mode' }).count()) === 0, 'no Work switch in Settings')
  await context.close()
}

for (const theme of ['light', 'dark']) {
  console.log(`\nAt the café, ${theme}`)
  const { page, context } = await open(theme, true)

  await page.getByRole('link', { name: 'Settings' }).click()
  const toggle = page.getByRole('switch', { name: 'Work mode' })
  await toggle.waitFor()
  check(true, 'Settings shows the Work switch')
  await toggle.click()
  await page.getByRole('link', { name: 'Brew' }).click()

  const nav = page.locator('nav').last()
  check((await nav.getByRole('link').count()) === 2, 'the tab bar is the Brew tab and, for the workshop, Cupping')
  check((await page.getByRole('button', { name: 'Espresso' }).count()) === 0, 'no method row')
  check((await page.getByText('Suggest a recipe').count()) === 0, 'no suggester tile')

  const carousel = page.getByRole('region', { name: 'Coffees' })
  await carousel.waitFor()
  check((await carousel.locator('[data-slide]').count()) === COFFEES.length, `${COFFEES.length} coffees in the row`)
  const onTab = () => page.evaluate(() => JSON.parse(localStorage.getItem('brew:session') ?? '{}').setup?.workRecipeId)
  const recipeOf = (id) =>
    LINEUP.flatMap((c, i) => c.work_recipes.map((r) => ({ index: i, cup: r.cup, id: r.id }))).find((r) => r.id === id)
  await page.waitForTimeout(300)
  check((await onTab()) === LINEUP[0].work_recipes[0].id, 'the first coffee, the card in front, is put on')
  const swipe = async (steps) => {
    await carousel.locator('[data-slide]').first().evaluate((slide, n) => {
      slide.parentElement.scrollBy({ left: n * (slide.offsetWidth + 12), behavior: 'instant' })
    }, steps)
    await page.waitForTimeout(500)
  }
  await swipe(1)
  check(recipeOf(await onTab())?.index === 1, 'a swipe puts the next coffee on')
  check(
    await carousel.evaluate((el) => [...el.querySelectorAll('[data-slide]')].every((s, i) => s.inert === (i !== 1))),
    'only the card in front can be used',
  )
  if (shots && theme === 'light') {
    await page.screenshot({ path: `${shots}/work-row-${theme}.png` })
    // Halfway through a swipe, held there with snapping off, to see two cards.
    await carousel.locator('[data-slide]').first().evaluate((slide) => {
      const row = slide.parentElement
      row.style.scrollSnapType = 'none'
      row.scrollBy({ left: slide.offsetWidth * 0.4, behavior: 'instant' })
    })
    await page.screenshot({ path: `${shots}/work-swiping-${theme}.png` })
    await carousel.locator('[data-slide]').first().evaluate((slide) => {
      const row = slide.parentElement
      row.scrollBy({ left: -slide.offsetWidth * 0.4, behavior: 'instant' })
      row.style.scrollSnapType = ''
    })
    await page.waitForTimeout(500)
  }

  if (theme === 'light') {
    // Every recipe through the app's own reading of it, the dev server's
    // module, so a plan the clamps would drop is caught here and not at the bar.
    const read = await page.evaluate(async (lineup) => {
      const { setupForWorkRecipe } = await import('/src/lib/work.ts')
      return lineup.flatMap((coffee) =>
        coffee.work_recipes.map((recipe) => {
          const setup = setupForWorkRecipe(recipe)
          return {
            what: `${coffee.name} ${recipe.cup}`,
            pours: recipe.suggestion.pours.length,
            staged: setup.useStages && setup.timedStages,
            stages: setup.stages.length,
            notes: setup.guide ? Object.keys(setup.guide.steps).length : 0,
            ratio: !!setup.guide?.ratio && !!setup.guide?.temp,
          }
        }),
      )
    }, LINEUP)
    const bad = read.filter((r) => !r.staged || r.stages !== r.pours + 1 || r.notes < 2 || !r.ratio)
    check(bad.length === 0, `all ${read.length} recipes read as timed plans with their notes${bad.length ? `: ${bad.map((b) => b.what).join(', ')}` : ''}`)
  }

  await carousel.getByRole('group', { name: 'Choose a coffee' }).getByRole('button', { name: /Yirgacheffe Chelchel/ }).click()
  await page.waitForTimeout(900)
  const card = carousel.getByRole('group', { name: /^Yirgacheffe Chelchel/ })
  await card.waitFor()
  check(
    LINEUP[recipeOf(await onTab())?.index]?.name.includes('Yirgacheffe Chelchel'),
    'its dot scrolls to a coffee and puts it on',
  )
  const text = await card.innerText()
  check(/Yirgacheffe Chelchel/.test(text), 'the card names the coffee')
  check(/Clean V60/.test(text), 'Clarity is on first')
  check(/15 g · 248 g water · 97 °C · EK43 9\.5 · 3:15/.test(text), `the figures: ${text.split('\n').pop()}`)
  if (shots) await page.screenshot({ path: `${shots}/work-card-${theme}.png` })

  // The recipes are one row, and choosing another slides the pill across.
  const row = card.getByRole('group', { name: 'Recipe' })
  const oneLine = () =>
    row.evaluate((el) => {
      const tops = [...el.querySelectorAll('button')].map((b) => b.offsetTop)
      return tops.length === 6 && tops.every((t) => t === tops[0]) && el.scrollWidth <= el.clientWidth
    })
  check(await oneLine(), 'all six recipes on one line at 393 wide')
  await page.setViewportSize({ width: 320, height: 700 })
  await page.waitForTimeout(100)
  check(await oneLine(), `and at 320 wide: ${await row.evaluate((el) => `${el.scrollWidth}/${el.clientWidth} ` + [...el.querySelectorAll('button')].map((b) => b.offsetWidth).join(','))}`)
  await page.setViewportSize({ width: 393, height: 852 })
  await page.waitForTimeout(100)
  const pillX = () =>
    row.evaluate((el) => new DOMMatrix(getComputedStyle(el.querySelector('span[aria-hidden]')).transform).m41)
  const from = await pillX()
  await card.getByRole('button', { name: 'Body' }).click()
  await page.waitForTimeout(90)
  const during = await pillX()
  const fading = await card.evaluate((el) => {
    const words = el.querySelector('.route-in')
    return words ? Number(getComputedStyle(words).opacity) : null
  })
  await page.waitForTimeout(500)
  const to = await pillX()
  check(from < during && during < to, `the pill slides: ${Math.round(from)} → ${Math.round(during)} → ${Math.round(to)}`)
  check(fading !== null && fading < 1, `the recipe's words fade in (opacity ${fading} partway)`)
  const body = await card.innerText()
  check(/Five-pour one-cup/.test(body) && /225 g water · 96 °C · EK43 9 · 3:00/.test(body), 'Body puts its own recipe on')
  await card.getByRole('button', { name: 'Iced' }).click()
  const iced = await card.innerText()
  check(/Iced V60/.test(iced) && /15 g · 168 g water · 72 g ice · 97 °C · EK43 9 · 2:45/.test(iced), `Iced puts its own recipe on: ${iced.split('\n').pop()}`)
  check((await page.getByRole('switch', { name: 'Brew onto ice' }).count()) === 0, 'no Iced switch in Work mode')
  await card.getByRole('button', { name: '2 cups' }).click()
  const two = await card.innerText()
  check(
    /2-cup V60/.test(two) && /30 g · 501 g water · 97 °C · EK43 10 · 3:30/.test(two),
    `2 cups puts on its own recipe: ${two.match(/\d+ g · [^\n]*/)?.[0]}`,
  )
  const plan = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session') ?? '{}').setup)
  check(plan?.doseG === 30 && plan?.stages?.length === 4, `at 30 g, a bloom, two pours and the drawdown (${plan?.stages?.length} stages)`)
  if (shots) {
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${shots}/work-iced-${theme}.png` })
  }
  await card.getByRole('button', { name: 'Sweetness' }).click()
  check(/4:6, sweet side/.test(await card.innerText()), 'Sweetness puts its own recipe on')
  await card.getByRole('button', { name: 'Double bloom' }).click()
  const double = await card.innerText()
  check(/Standout Coffee/.test(double) && /251 g water · 97 °C · EK43 9\.5 · 3:00/.test(double), `Double bloom puts its own recipe on: ${double.split('\n').pop()}`)
  if (shots) {
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${shots}/work-double-${theme}.png` })
  }
  await card.getByRole('button', { name: 'Sweetness' }).click()

  await card.getByRole('button', { name: /Go over the steps/ }).click()
  const sheet = page.getByRole('dialog')
  await sheet.waitFor()
  const over = await sheet.innerText()
  check(/smaller first pour/i.test(over), 'the overview shows the recipe’s notes')
  check(/Kasuya/.test(over), 'and credits the sources')
  if (shots) await page.screenshot({ path: `${shots}/work-overview-${theme}.png` })
  await page.keyboard.press('Escape')
  await sheet.waitFor({ state: 'hidden' }).catch(() => {})

  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Stop' }).waitFor()
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.waitForTimeout(500)
  check((await page.getByRole('dialog').count()) === 0, 'Stop opens no log sheet')
  check((await page.getByRole('button', { name: 'Discard' }).count()) === 0, 'no Discard beside Done')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Start' }).waitFor()
  check(/4:6, sweet side/.test(await card.innerText()), 'Done clears the clock and keeps the recipe')

  // The cup goes with the swipe: from Sweetness on one coffee to Sweetness on
  // the next, as its card showed before it landed.
  const before = recipeOf(await onTab())
  const step = before.index < LINEUP.length - 1 ? 1 : -1
  await swipe(step)
  const after = recipeOf(await onTab())
  check(after?.index === before.index + step && after?.cup === 'sweetness', `the cup is kept across a swipe (${after?.cup})`)

  // The country chips narrow the row, and a country the coffee on the tab is
  // not from puts its first coffee on, in the same cup.
  const countryRow = page.getByRole('group', { name: 'Country' })
  const origins = [...new Set(COFFEES.map((c) => c.origin))]
  check((await countryRow.getByRole('button').count()) === origins.length + 1, `All and ${origins.length} countries`)
  const away = LINEUP[after.index].origin === 'Colombia' ? 'Ethiopia' : 'Colombia'
  await countryRow.getByRole('button', { name: away }).click()
  await page.waitForTimeout(600)
  const theirs = COFFEES.filter((c) => c.origin === away).length
  check((await carousel.locator('[data-slide]').count()) === theirs, `${away} narrows the row to its ${theirs} coffees`)
  const there = recipeOf(await onTab())
  check(
    LINEUP[there?.index]?.origin === away && there?.cup === 'sweetness',
    `and puts one of them on, in the same cup (${LINEUP[there?.index]?.name}, ${there?.cup})`,
  )
  check(
    (await countryRow.getByRole('button', { name: away }).getAttribute('aria-pressed')) === 'true',
    'the chip says which country is chosen',
  )
  if (shots) {
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${shots}/work-country-${theme}.png` })
  }
  await countryRow.getByRole('button', { name: 'All' }).click()
  await page.waitForTimeout(600)
  check((await carousel.locator('[data-slide]').count()) === COFFEES.length, 'All brings every coffee back')
  check(recipeOf(await onTab())?.id === there?.id, 'and keeps the coffee that was on')

  // Off again, so the e2e account is left as it was found.
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Work mode' }).click()
  await context.close()
}

// The admin's Work section: who works here, switched on and off.
{
  console.log('\nAdmin, who works here')
  const { page, context } = await open('light', true)
  const people = [
    { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com', confirmed: true, joined_at: now, last_seen_at: now, online: true, internal: false, admin: true, cafe: false },
    { id: '22222222-2222-4222-8222-222222222222', email: 'barista@example.com', confirmed: true, joined_at: now, last_seen_at: null, online: false, internal: false, admin: false, cafe: false },
    { id: '33333333-3333-4333-8333-333333333333', email: 'e2e@example.com', confirmed: true, joined_at: now, last_seen_at: null, online: false, internal: true, admin: false, cafe: false },
  ]
  const asked = []
  const reply = (route, body) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
  await page.route('**/rest/v1/rpc/is_admin', (route) => reply(route, true))
  await page.route('**/rest/v1/rpc/admin_people', (route) => reply(route, people))
  await page.route('**/rest/v1/rpc/admin_notices', (route) => reply(route, []))
  await page.route('**/rest/v1/rpc/admin_set_work', (route) => {
    const body = route.request().postDataJSON()
    asked.push(body)
    const person = people.find((p) => p.id === body.p_user)
    if (person) person.cafe = body.p_on
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' })
  })
  await page.route('https://unicoffee.co.il/**', (route) => reply(route, []))

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: /Notices and people/ }).click()
  await page.getByRole('button', { name: 'Work', exact: true }).click()
  await page.getByText('Who works here').waitFor()

  check((await page.getByRole('switch', { name: /e2e@example.com/ }).count()) === 0, 'our own test account is left out')
  const owner = page.getByRole('switch', { name: 'Work mode for owner@example.com' })
  check((await owner.isDisabled()) && (await owner.getAttribute('aria-checked')) === 'true', 'the admin is shown on, and cannot be switched off')
  const barista = page.getByRole('switch', { name: 'Work mode for barista@example.com' })
  check((await barista.getAttribute('aria-checked')) === 'false', 'a barista starts off')
  await barista.click()
  await page.waitForTimeout(600)
  check(asked.length === 1 && asked[0].p_user === people[1].id && asked[0].p_on === true, 'switching on asks for exactly that account')
  check((await barista.getAttribute('aria-checked')) === 'true' && !(await barista.isDisabled()), 'and stays on once the list agrees')
  if (shots) await page.screenshot({ path: `${shots}/work-admin-people.png` })
  await barista.click()
  await page.waitForTimeout(600)
  check(asked.length === 2 && asked[1].p_on === false && (await barista.getAttribute('aria-checked')) === 'false', 'and off again')
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
