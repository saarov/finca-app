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

// The card in front of the row of coffees: the one that is not inert.
const inFront = (page) => page.locator('[data-slide]:not([inert])')

async function pick(page, name) {
  const card = inFront(page)
  await page.getByRole('group', { name: 'Choose a coffee' }).getByRole('button', { name: new RegExp(name) }).click()
  await page.locator(`[data-slide]:not([inert])[aria-label^="${name}"]`).waitFor()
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
    // Every coffee's card carries one (the ones not in front are inert), so
    // "not under Start" is: none outside the row of cards.
    const outside = await page.evaluate(
      () => [...document.querySelectorAll('button')].filter((b) => /Go over the steps/.test(b.textContent ?? '') && !b.closest('[data-slide]')).length,
    )
    check(outside === 0, 'and not under Start as well')
    const tileTop = await card.getByRole('button', { name: /Go over the steps/ }).evaluate((el) => el.getBoundingClientRect().bottom)
    check(tileTop < 852, `it is in view without scrolling (bottom at ${Math.round(tileTop)} of 852)`)
    if (shots) await page.screenshot({ path: `${shots}/steps-on-card.png` })
    await card.getByRole('button', { name: /Go over the steps/ }).click()
    const sheet = page.getByRole('dialog')
    await sheet.waitFor()
    check(/Bloom/.test(await sheet.innerText()), 'it opens the steps')
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })

    // No cups stepper any more: 2 cups is a recipe of its own.
    check((await card.getByRole('group', { name: 'Cups' }).count()) === 0, 'no Cups stepper on the card')
    await card.getByRole('button', { name: '2 cups' }).click()
    await page.waitForTimeout(500)
    if (shots) await card.screenshot({ path: `${shots}/two-cups.png` })
    await card.getByRole('button', { name: 'Clarity' }).click()

    // An About left open folds as the swipe starts, so the next card comes in
    // at its own height rather than stretched to the open one's.
    const chelchelAbout = page.locator('[data-slide][aria-label^="Yirgacheffe Chelchel"]').getByRole('button', { name: 'About this coffee' })
    if ((await chelchelAbout.getAttribute('aria-expanded')) !== 'true') await chelchelAbout.click()
    await page.waitForTimeout(600)
    await card.evaluate((slide) => {
      const row = slide.parentElement
      row.style.scrollSnapType = 'none'
      row.scrollBy({ left: slide.offsetWidth * 0.4, behavior: 'instant' })
    })
    await page.waitForTimeout(200)
    if (shots) await page.screenshot({ path: `${shots}/about-swiping.png` })
    await card.evaluate((slide) => {
      const row = slide.parentElement
      row.scrollBy({ left: -slide.offsetWidth * 0.4, behavior: 'instant' })
      row.style.scrollSnapType = ''
    })
    await pick(page, 'El Diviso')
    await page.waitForTimeout(600)
    check(
      (await page.locator('[data-slide][aria-label^="Yirgacheffe Chelchel"] button[aria-expanded]').getAttribute('aria-expanded')) === 'false',
      'an open About folds when the card is swiped away',
    )
    const gap = await card.evaluate((slide) => {
      const foot = slide.querySelector('[data-face] > .mt-auto')
      const above = foot?.previousElementSibling
      return foot && above ? Math.round(foot.getBoundingClientRect().top - above.getBoundingClientRect().bottom) : null
    })
    check(gap !== null && gap < 24, `and the next card arrives at its own height (gap above its About: ${gap} px)`)
    if (shots) await page.screenshot({ path: `${shots}/about-after-swipe.png` })
    const next = card.getByRole('button', { name: 'About this coffee' })
    check((await next.getAttribute('aria-expanded')) === 'false', 'the next coffee starts closed')
    await next.click()
    check(/El Diviso/.test(await card.locator('[lang="he"]').last().innerText()), 'and opens in Hebrew, its own text')

    await page.reload({ waitUntil: 'networkidle' })
    const again = inFront(page)
    await again.waitFor()
    await again.getByRole('button', { name: 'About this coffee' }).click()
    check((await again.locator('[lang="he"][dir="rtl"]').count()) === 1, 'Hebrew is kept across a reload')

    await page.setViewportSize({ width: 320, height: 700 })
    await page.waitForTimeout(200)
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    check(fits, 'nothing runs off the screen at 320 wide')
    if (shots) await page.screenshot({ path: `${shots}/about-he-320.png`, fullPage: true })
    if (shots) await card.screenshot({ path: `${shots}/card-320.png` })
    const sixOnLine = await card.getByRole('group', { name: 'Recipe' }).evaluate((el) => {
      const tops = [...el.querySelectorAll('button')].map((b) => b.offsetTop)
      return tops.length === 6 && tops.every((t) => t === tops[0]) && el.scrollWidth <= el.clientWidth
    })
    check(sixOnLine, 'six recipes on one line at 320 wide')
    await page.setViewportSize({ width: 393, height: 852 })

    await pick(page, 'Kigasali')
    check((await card.getByRole('button', { name: 'About this coffee' }).count()) === 0, 'a coffee with no text has no row')
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall good')
process.exit(failures ? 1 : 0)
