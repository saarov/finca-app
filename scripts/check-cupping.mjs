/**
 * The cupping table (lib/cupping.ts), on two phones at once and with no
 * Work tables: `works_here` says yes and `work_coffees` answers with the
 * first lineup, as scripts/check-work.mjs does. Nothing is written.
 *
 * - The tab is there in Work mode, and /cupping sends anyone else home.
 * - One phone sets a table of three; the other joins with its code, and both
 *   have the same coffee behind each letter. A wrong code is refused.
 * - The simple sheet and the SCA sheet each score, and keep each other's.
 * - A bowl's dot is yellow while its sheet is part-scored and green once
 *   every attribute on it is, on either sheet.
 * - A reload keeps the table, the scores and the clock.
 * - Only the phone that set the table has the key and the Reveal button;
 *   the joined phone is blind until the host reveals, and then names the
 *   same coffee behind each letter. `cupping_tables` and its two functions
 *   are answered here by a pretend server shared by both phones, which knows
 *   them apart by which phone asked (they are signed in as one account). The
 *   real refusal is the SQL's, and scripts/check-cupping-sql.mjs tests it.
 *
 * `--shots <dir>` saves the screen, light and dark.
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
    id, shop_id: c.shop_id, name: c.name, origin: c.origin, process: c.process, roast: c.roast,
    flavours: c.flavours, link: c.link, in_stock: true, listed: true, position, created_at: now, updated_at: now,
    work_recipes: CUPS.map((cup, i) => ({
      id: `${id.slice(0, -1)}${i}`, coffee_id: id, cup, suggestion: suggestionFor(c, cup), created_at: now, updated_at: now,
    })),
  }
})

const browser = await chromium.launch()

// The pretend server's cupping_tables: code → { host, revealed }.
const tables = new Map()

async function open(theme, work = true, who = 'host') {
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
  }, theme)
  const json = (body) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
  await page.route('**/rest/v1/rpc/works_here', (route) => route.fulfill(json(work)))
  await page.route('**/rest/v1/work_coffees*', (route) => route.fulfill(json(LINEUP)))
  await page.route('**/rest/v1/rpc/open_cupping_table', (route) => {
    const { p_code } = route.request().postDataJSON()
    const row = tables.get(p_code)
    if (!row || row.host === who) tables.set(p_code, { host: who, revealed: false })
    route.fulfill(json(tables.get(p_code).host === who))
  })
  await page.route('**/rest/v1/rpc/reveal_cupping_table', (route) => {
    const { p_code, p_on } = route.request().postDataJSON()
    const row = tables.get(p_code)
    const ok = !!row && row.host === who
    if (ok) row.revealed = p_on
    route.fulfill(json(ok))
  })
  await page.route('**/rest/v1/cupping_tables*', (route) => {
    const code = new URL(route.request().url()).searchParams.get('table_code')?.replace(/^eq\./, '')
    const row = tables.get(code)
    route.fulfill(json(row ? [{ ...row, created_at: new Date().toISOString() }] : []))
  })
  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Start' }).waitFor()
  if (work) {
    // The switch's own storage, for the account now signed in.
    await page.evaluate(() => {
      const owner = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
      const user = owner ? JSON.parse(localStorage.getItem(owner)).user.id : null
      localStorage.setItem('finca:work', JSON.stringify({ user, on: true }))
    })
    await page.reload({ waitUntil: 'networkidle' })
  }
  return { page, context }
}

const keyOf = async (page) => {
  const button = page.getByRole('button', { name: /Show the key/ })
  if (await button.count()) await button.click()
  const items = await page.locator('section', { hasText: 'Anyone joining' }).locator('li').allInnerTexts()
  return items.map((t) => t.replace(/\s+/g, ' ').trim())
}

console.log('\nNot at the café')
{
  const { page, context } = await open('light', false)
  await page.goto(base + '/cupping', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  check(new URL(page.url()).pathname === '/', '/cupping sends someone outside Work mode home')
  await context.close()
}

for (const theme of ['light', 'dark']) {
  console.log(`\nTwo phones, ${theme}`)
  tables.clear()
  const host = await open(theme, true, 'host')
  const guest = await open(theme, true, 'guest')

  const tab = host.page.locator('nav').last().getByRole('link', { name: 'Cupping' })
  check((await tab.count()) === 1, 'the Cupping tab is in the bar')
  await tab.click()
  await host.page.getByRole('heading', { name: 'Cupping' }).waitFor()
  if (shots) await host.page.screenshot({ path: `${shots}/1-join-${theme}.png` })

  await host.page.getByRole('button', { name: 'Set the table' }).click()
  for (const c of LINEUP.slice(0, 3)) await host.page.getByRole('button', { name: new RegExp(c.name) }).click()
  if (shots) await host.page.screenshot({ path: `${shots}/2-set-${theme}.png`, fullPage: true })
  await host.page.getByRole('button', { name: 'Set 3 bowls' }).click()
  const code = (await host.page.locator('section', { hasText: 'Anyone joining' }).locator('.text-hero').innerText()).trim()
  check(/^[2-9A-Z]{4}$/.test(code), `a code of three bowls and a check: ${code}`)
  const hostKey = await keyOf(host.page)

  await guest.page.locator('nav').last().getByRole('link', { name: 'Cupping' }).click()
  const box = guest.page.getByRole('textbox', { name: 'Table code' })
  const wrongCode = code.slice(0, -1) + (code.endsWith('Z') ? 'Y' : 'Z')
  await box.fill(wrongCode.toLowerCase())
  await guest.page.getByRole('button', { name: 'Join', exact: true }).click()
  check(await guest.page.getByText('That code does not match').isVisible(), 'a wrong check character is refused')
  await box.fill(code.toLowerCase())
  await guest.page.getByRole('button', { name: 'Join', exact: true }).click()
  await guest.page.getByRole('heading', { name: 'Bowl A' }).waitFor()
  check(hostKey.length === 3, `the host has the key (${hostKey.join(' | ')})`)
  check((await guest.page.getByRole('button', { name: /Show the key/ }).count()) === 0, 'the guest has no key')
  check((await guest.page.getByRole('button', { name: /Reveal the coffees/ }).count()) === 0, 'the guest has no Reveal')
  check(await guest.page.getByText('The names appear here when whoever set the table reveals them').isVisible(), 'the guest is told who reveals')

  const p = guest.page
  const head = () => p.locator('h2', { hasText: 'Bowl A' }).locator('..').innerText()
  await p.getByRole('radio', { name: 'Aroma 4' }).click()
  check((await head()).includes('Overall not scored'), 'simple: no score for the bowl until Overall is given')
  await p.getByRole('radio', { name: 'Overall 5' }).click()
  check(/5\s*\/\s*5/.test(await head()), "simple: the bowl's score is its Overall")
  check((await head()).includes('average 4.5'), 'and the average of all six beside it')
  await p.getByRole('button', { name: 'SCA', exact: true }).click()
  for (const name of ['Fragrance / Aroma', 'Flavour', 'Aftertaste', 'Acidity', 'Body', 'Balance', 'Overall']) {
    await p.getByRole('slider', { name }).fill('8')
  }
  await p.getByRole('checkbox', { name: 'Clean cup, cup 2' }).click()
  const scaText = await p.locator('h2', { hasText: 'Bowl A' }).locator('..').innerText()
  check(scaText.includes('84.00'), 'SCA: 7 × 8 + 28 for the cups, one unticked = 84')
  const dotOf = (letter) => p.getByRole('tab', { name: new RegExp(`^${letter}`) }).locator('span').first()
  check((await dotOf('A').getAttribute('aria-label')) === 'fully scored', 'SCA: all seven scored turns bowl A green')
  if (shots) await p.screenshot({ path: `${shots}/3-sca-${theme}.png`, fullPage: true })
  await p.getByRole('button', { name: 'Simple', exact: true }).click()
  check(await p.getByRole('radio', { name: 'Aroma 4' }).getAttribute('aria-checked') === 'true', 'switching sheets keeps the simple scores')
  check((await dotOf('A').getAttribute('aria-label')) === 'partly scored', 'simple: two of six leaves bowl A yellow')
  check((await dotOf('B').count()) === 0, 'an untouched bowl has no dot')
  const yellow = await dotOf('A').evaluate((el) => getComputedStyle(el).backgroundColor)
  for (const name of ['Acidity 3', 'Sweetness 4', 'Body 2']) await p.getByRole('radio', { name }).click()
  check((await dotOf('A').getAttribute('aria-label')) === 'partly scored', 'still yellow at five of six')
  await p.getByRole('radio', { name: 'Aftertaste 3' }).click()
  const green = await dotOf('A').evaluate((el) => getComputedStyle(el).backgroundColor)
  check((await dotOf('A').getAttribute('aria-label')) === 'fully scored' && green !== yellow, `green at six of six (${yellow} → ${green})`)
  await p.getByRole('tab', { name: /^B/ }).click()
  await p.getByRole('radio', { name: 'Aroma 3' }).click()
  if (shots) {
    await p.getByRole('tablist', { name: 'Bowls' }).scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${shots}/3b-dots-${theme}.png` })
  }
  await p.getByRole('tab', { name: /^A/ }).click()

  await p.getByRole('button', { name: 'Start', exact: true }).click()
  await p.waitForTimeout(1200)
  await p.reload({ waitUntil: 'networkidle' })
  await p.getByRole('heading', { name: 'Bowl A' }).waitFor()
  check(await p.getByRole('radio', { name: 'Aroma 4' }).getAttribute('aria-checked') === 'true', 'a reload keeps the scores')
  check(await p.getByText('Smell the crust').isVisible(), 'a reload keeps the clock running')
  if (shots) await p.screenshot({ path: `${shots}/4-table-${theme}.png` })

  const named = () => hostKey.every((line) => line.length > 2)
  const blindRanking = await p.locator('section', { hasText: 'Your ranking' }).innerText()
  check(named() && !hostKey.some((line) => blindRanking.includes(line.slice(2))), 'the guest is still blind after a reload')
  if (shots) {
    await p.locator('section', { hasText: 'Your ranking' }).scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${shots}/5-guest-blind-${theme}.png` })
  }

  await host.page.getByRole('button', { name: 'Reveal the coffees for everyone' }).click()
  await host.page.getByRole('button', { name: 'Hide names for everyone' }).waitFor()
  check(true, 'the host reveals')
  // The guest reads the table every five seconds.
  const t0 = Date.now()
  await p.locator('section', { hasText: 'Your ranking' }).getByText(hostKey[0].slice(2)).waitFor({ timeout: 8000 })
  const ranking = await p.locator('section', { hasText: 'Your ranking' }).locator('li').allInnerTexts()
  const guestKey = ranking
    .map((t) => t.split('\n').map((x) => x.trim()).filter(Boolean))
    .map(([letter, name]) => `${letter} ${name}`)
    .sort()
  check(
    JSON.stringify(guestKey) === JSON.stringify([...hostKey].sort()),
    `the guest sees it in ${((Date.now() - t0) / 1000).toFixed(1)} s, the same coffee behind each letter`,
  )
  check((await p.getByRole('button', { name: /Hide names/ }).count()) === 0, 'the guest cannot hide them either')
  if (shots) {
    await p.locator('section', { hasText: 'Your ranking' }).scrollIntoViewIfNeeded()
    await p.screenshot({ path: `${shots}/6-guest-revealed-${theme}.png` })
  }

  await host.context.close()
  await guest.context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
