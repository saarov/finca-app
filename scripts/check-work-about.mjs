/**
 * "About this coffee" on the Work card, without the columns.
 *
 * Answers the database as check-work.mjs does, with each coffee's texts from
 * scripts/work/about.mjs added, so it runs before the columns exist and
 * writes nothing. Checks:
 *
 * - The card has the row, closed, and the figures still come first.
 * - Opened, the English text is there in titled sections, left to right.
 * - עברית puts the Hebrew on, right to left, with lang="he", and the choice
 *   is kept: the next coffee opens in Hebrew, and so does a reload.
 * - Another coffee starts closed.
 * - A coffee with no text (an older row) has no row at all.
 *
 * `--shots <dir>` saves the open card in both languages, light and dark, and
 * at 320 wide.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { COFFEES, CUPS, suggestionFor } from './work/lineup.mjs'
import { ABOUT } from './work/about.mjs'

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

check(COFFEES.every((c) => ABOUT[c.shop_id]?.en && ABOUT[c.shop_id]?.he), 'every coffee in the lineup has both texts')

const now = new Date().toISOString()
const LINEUP = COFFEES.map((c, position) => {
  const id = `00000000-0000-4000-8000-${String(c.shop_id).padStart(12, '0')}`
  // Kigasali left without text, to stand for a coffee added from the admin
  // screen since, which has none.
  const about = c.name === 'Kigasali' ? null : ABOUT[c.shop_id]
  return {
    id,
    shop_id: c.shop_id,
    name: c.name,
    origin: c.origin,
    process: c.process,
    roast: c.roast,
    flavours: c.flavours,
    link: c.link,
    about_en: about?.en ?? null,
    about_he: about?.he ?? null,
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

async function open(theme) {
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
  }, theme)
  const json = (body) => ({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  })
  await page.route('**/rest/v1/rpc/works_here', (route) => route.fulfill(json(true)))
  await page.route('**/rest/v1/work_coffees*', (route) => route.fulfill(json(LINEUP)))
  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.getByRole('link', { name: 'Settings' }).click()
  const toggle = page.getByRole('switch', { name: 'Work mode' })
  await toggle.waitFor()
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click()
  await page.getByRole('link', { name: 'Brew' }).click()
  return { page, context }
}

async function pick(page, name) {
  const card = page.getByRole('region', { name: 'Work recipe' })
  if (await card.isVisible().catch(() => false)) await card.getByRole('button', { name: 'Change' }).click()
  await page.getByRole('region', { name: 'Coffees' }).getByRole('button', { name: new RegExp(name) }).click()
  await card.waitFor()
  return card
}

for (const theme of ['light', 'dark']) {
  console.log(`\n${theme}`)
  const { page, context } = await open(theme)
  const card = await pick(page, 'Yirgacheffe Chelchel')
  const row = card.getByRole('button', { name: 'About this coffee' })
  check((await row.getAttribute('aria-expanded')) === 'false', 'the card has "About this coffee", closed')
  const before = await card.innerText()
  check(before.indexOf('EK43') < before.indexOf('About this coffee'), 'the figures come before it')

  await row.click()
  check((await row.getAttribute('aria-expanded')) === 'true', 'it opens')
  const text = card.locator('[lang="en"][dir="ltr"]')
  const titles = await text.locator('h3').allInnerTexts()
  check(
    titles.join('|') === 'The place|The growers|The variety|The process|In the cup',
    `English, in sections: ${titles.join(', ')}`,
  )
  check(/Chelchele, a village/.test(await text.innerText()), 'it is the Yirgacheffe text')
  const lang = card.getByRole('group', { name: 'Language' })
  check((await lang.getByRole('button', { name: 'English' }).getAttribute('aria-pressed')) === 'true', 'English is on by default')
  if (shots) await page.screenshot({ path: `${shots}/about-en-${theme}.png`, fullPage: true })

  await lang.getByRole('button', { name: 'עברית' }).click()
  const he = card.locator('[lang="he"][dir="rtl"]')
  await he.waitFor()
  check(/צ׳לצ׳לה, כפר/.test(await he.innerText()), 'עברית puts the Hebrew on, right to left')
  check((await he.locator('h3').first().innerText()) === 'המקום', 'with Hebrew section titles')
  check((await he.evaluate((el) => getComputedStyle(el).direction)) === 'rtl', 'and it is laid out rtl')
  await page.waitForTimeout(500)
  if (shots) await page.screenshot({ path: `${shots}/about-he-${theme}.png`, fullPage: true })

  if (theme === 'light') {
    // Closing slides shut rather than vanishing: caught partway, then gone.
    const fold = card.locator('div.grid').last()
    const full = await fold.evaluate((el) => el.getBoundingClientRect().height)
    await row.click()
    await page.waitForTimeout(120)
    const partway = await fold.evaluate((el) => el.getBoundingClientRect().height)
    await page.waitForTimeout(600)
    const shut = await fold.evaluate((el) => el.getBoundingClientRect().height)
    check(
      full > 200 && partway > 0 && partway < full && shut === 0,
      `closing slides shut: ${Math.round(full)} → ${Math.round(partway)} → ${Math.round(shut)} px`,
    )
    check((await fold.getAttribute('inert')) !== null, 'and the shut text is inert')
    await row.click()
    await page.waitForTimeout(120)
    const opening = await fold.evaluate((el) => el.getBoundingClientRect().height)
    await page.waitForTimeout(600)
    const opened = await fold.evaluate((el) => el.getBoundingClientRect().height)
    check(opening > 0 && opening < opened, `and opening slides open: ${Math.round(opening)} → ${Math.round(opened)} px`)

    // The steps are on the card, once, and open the overview.
    check((await card.getByRole('button', { name: /Go over the steps/ }).count()) === 1, 'Go over the steps is on the card')
    check((await page.getByRole('button', { name: /Go over the steps/ }).count()) === 1, 'and not under Start as well')
    const tileTop = await card.getByRole('button', { name: /Go over the steps/ }).evaluate((el) => el.getBoundingClientRect().bottom)
    check(tileTop < 852, `it is in view without scrolling (bottom at ${Math.round(tileTop)} of 852)`)
    if (shots) await page.screenshot({ path: `${shots}/steps-on-card.png` })
    await card.getByRole('button', { name: /Go over the steps/ }).click()
    const sheet = page.getByRole('dialog')
    await sheet.waitFor()
    check(/Bloom/.test(await sheet.innerText()), 'it opens the steps')
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })

    // Cups: one by default, up to three, scaling the dose and the water.
    const figures = async () => (await card.innerText()).match(/\d+ g · [^\n]*/)?.[0] ?? ''
    const cupsRow = card.getByRole('group', { name: 'Cups' })
    const less = cupsRow.getByRole('button', { name: 'One cup fewer' })
    const more = cupsRow.getByRole('button', { name: 'One cup more' })
    check((await cupsRow.innerText()).includes('1 cup'), 'the card has a Cups stepper at 1 cup')
    check(await less.isDisabled(), 'minus is off at 1')
    await more.click()
    check((await cupsRow.innerText()).includes('2 cups'), 'plus makes it 2 cups')
    check(/^30 g · 495 g water · 97 °C · EK43 9\.5 · 3:15/.test(await figures()), `2 cups doubles it: ${await figures()}`)
    const dose = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session') ?? '{}').setup?.doseG)
    check(dose === 30, `the Brew tab's dose follows: ${dose} g`)
    const sameLine = await card.evaluate((el) => {
      const name = [...el.querySelectorAll('p')].find((p) => /Clean V60/.test(p.textContent))
      const group = el.querySelector('[aria-label="Cups"]')
      const a = name.getBoundingClientRect(),
        b = group.getBoundingClientRect()
      return a.top < b.bottom && b.top < a.bottom
    })
    check(sameLine, 'Cups shares the line of the recipe name')
    await card.getByRole('button', { name: 'Body' }).click()
    check(/^30 g · 450 g water/.test(await figures()), `another recipe keeps 2 cups: ${await figures()}`)
    await card.getByRole('button', { name: 'Iced' }).click()
    check(/^30 g · 336 g water · 144 g ice/.test(await figures()), `and the iced one scales its ice: ${await figures()}`)
    await more.click()
    check(/^45 g · /.test(await figures()) && (await more.isDisabled()), `3 cups, and plus is off: ${await figures()}`)
    await page.waitForTimeout(500)
    if (shots) await card.screenshot({ path: `${shots}/cups-3.png` })
    await less.click()
    await less.click()
    check(/^15 g · 168 g water · 72 g ice/.test(await figures()), `minus back to 1: ${await figures()}`)
    await card.getByRole('button', { name: 'Clarity' }).click()

    await pick(page, 'El Diviso')
    const next = card.getByRole('button', { name: 'About this coffee' })
    check((await next.getAttribute('aria-expanded')) === 'false', 'the next coffee starts closed')
    await next.click()
    check(/El Diviso/.test(await card.locator('[lang="he"]').last().innerText()), 'and opens in Hebrew, its own text')

    await page.reload({ waitUntil: 'networkidle' })
    const again = page.getByRole('region', { name: 'Work recipe' })
    await again.waitFor()
    await again.getByRole('button', { name: 'About this coffee' }).click()
    check((await again.locator('[lang="he"][dir="rtl"]').count()) === 1, 'Hebrew is kept across a reload')

    await page.setViewportSize({ width: 320, height: 700 })
    await page.waitForTimeout(200)
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    check(fits, 'nothing runs off the screen at 320 wide')
    if (shots) await page.screenshot({ path: `${shots}/about-he-320.png`, fullPage: true })
    if (shots) await card.screenshot({ path: `${shots}/card-320.png` })
    await page.setViewportSize({ width: 393, height: 852 })

    await pick(page, 'Kigasali')
    check((await card.getByRole('button', { name: 'About this coffee' }).count()) === 0, 'a coffee with no text has no row')
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall good')
process.exit(failures ? 1 : 0)
