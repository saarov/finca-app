/**
 * Sending a cupping sheet and the results screen, with `cupping_sheets`
 * answered here, so it runs before the schema block is applied and writes
 * nothing. Six made-up people have already sent sheets for a table; the
 * e2e account joins it, sends its own, and the screen is read:
 *
 * - Send puts the right row in the request (code, name, both sheets).
 * - A score changed after sending is sent again by itself.
 * - The results rank the bowls, stay blind until Reveal, show every person,
 *   and ask which scale to rank by when the table used both.
 * - Reveal is only offered to the table's host (its `cupping_tables` row,
 *   answered here), and a reveal by the host from a phone reaches the screen.
 *
 * `--shots <dir>` saves the screen at television and phone size, light and dark.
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
    work_recipes: CUPS.map((cup, i) => ({ id: `${id.slice(0, -1)}${i}`, coffee_id: id, cup, suggestion: suggestionFor(c, cup), created_at: now, updated_at: now })),
  }
})

// The code for the first four coffees in lineup order, worked out the way
// lib/cupping.ts does: places in the lineup sorted by id, then a check.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const sorted = [...LINEUP].sort((a, b) => (a.id < b.id ? -1 : 1))
const chosen = [LINEUP[2], LINEUP[0], LINEUP[3], LINEUP[1]]
const indices = chosen.map((c) => sorted.findIndex((s) => s.id === c.id))
const sum = indices.reduce((acc, i, k) => acc + (k + 1) * (i + 1), sorted.length * 7)
const CODE = indices.map((i) => ALPHABET[i]).join('') + ALPHABET[sum % 32]
const bowls = chosen.map((c) => ({ coffeeId: c.id, name: c.name, origin: c.origin, process: c.process }))

const cups = () => ({ uniformity: [true, true, true, true, true], clean: [true, true, true, true, true], sweetness: [true, true, true, true, true] })
const NOTES = [['Peach', 'Jasmine'], ['Chocolate', 'Caramel'], ['Blueberry', 'Wine'], ['Lemon', 'Black tea']]
const PEOPLE = [
  ['Noa', [4, 3, 5, 2]], ['Itai', [5, 3, 4, 3]], ['Maya', [4, 4, 2, 3]],
  ['Omer', [3, 4, 5, 2]], ['Shira', [4, 3, 3, 4]], ['Daniel', [5, 2, 5, 3]],
]
const seeded = PEOPLE.map(([name, base], p) => ({
  table_code: CODE,
  user_id: `11111111-0000-4000-8000-00000000000${p}`,
  name,
  updated_at: now,
  sheet: {
    v: 1,
    form: p < 2 ? 'sca' : 'simple',
    bowls,
    scores: base.map((b, i) => ({
      simple: { aroma: Math.min(5, b + (p % 2)), acidity: b, sweetness: Math.max(1, b - (i % 2)), body: 3, aftertaste: b, overall: b },
      sca: p < 2 ? Object.fromEntries(['fragrance', 'flavor', 'aftertaste', 'acidity', 'body', 'balance', 'overall'].map((k) => [k, 6.5 + b * 0.5])) : {},
      cups: cups(),
      defects: { cups: 0, intensity: 2 },
      notes: NOTES[i].slice(0, 1 + ((p + i) % 2)),
      comment: p === 2 && i === 2 ? 'Too winey for me, but I see why people love it.' : p === 5 && i === 0 ? 'Like peach iced tea. Would put it on the bar tomorrow.' : '',
    })),
  },
}))

const browser = await chromium.launch()
const sent = []
// The table's row: someone else hosts it until a test says otherwise.
const table = { host: '22222222-0000-4000-8000-000000000000', revealed: false }

async function open(theme, viewport) {
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
  }, theme)
  const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
  await page.route('**/rest/v1/rpc/works_here', (route) => route.fulfill(json(true)))
  await page.route('**/rest/v1/work_coffees*', (route) => route.fulfill(json(LINEUP)))
  // Set days ago, because an old table has to stay revealed: until 2026-12-22
  // the app took a row past twelve hours for none, and went blind again.
  const setAt = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString()
  await page.route('**/rest/v1/cupping_tables*', (route) => route.fulfill(json([{ ...table, created_at: setAt }])))
  await page.route('**/rest/v1/rpc/reveal_cupping_table', (route) => {
    const { p_on } = route.request().postDataJSON()
    table.revealed = p_on
    route.fulfill(json(true))
  })
  await page.route('**/rest/v1/cupping_sheets*', (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      const body = req.postDataJSON()
      const row = Array.isArray(body) ? body[0] : body
      sent.push(row)
      return route.fulfill(json([], 201))
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    const mine = sent.length ? [{ ...sent[sent.length - 1], user_id: 'e2e', updated_at: now }] : []
    return route.fulfill(json([...mine, ...seeded]))
  })
  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Start' }).waitFor()
  await page.evaluate(() => {
    const owner = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
    const user = owner ? JSON.parse(localStorage.getItem(owner)).user.id : null
    localStorage.setItem('finca:work', JSON.stringify({ user, on: true }))
  })
  await page.reload({ waitUntil: 'networkidle' })
  return { page, context }
}

console.log(`\nSending, table ${CODE}`)
{
  const { page, context } = await open('light', { width: 393, height: 852 })
  await page.locator('nav').last().getByRole('link', { name: 'Cupping' }).click()
  await page.getByRole('textbox', { name: 'Table code' }).fill(CODE)
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await page.getByRole('heading', { name: 'Bowl A' }).waitFor()
  await page.getByRole('radio', { name: 'Overall 4' }).click()
  await page.getByRole('textbox', { name: 'Your first name' }).fill('Saar')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Sent as').waitFor()
  const first = sent[sent.length - 1]
  check(first?.table_code === CODE && first?.name === 'Saar', 'Send puts the code and the name in the row')
  check(first?.sheet?.bowls?.length === 4 && first.sheet.scores[0].simple.overall === 4, 'the row carries the bowls and the scores')
  const before = sent.length
  await page.getByRole('radio', { name: 'Aroma 5' }).click()
  await page.waitForTimeout(2000)
  check(sent.length > before && sent[sent.length - 1].sheet.scores[0].simple.aroma === 5, 'a score changed after sending is sent again by itself')
  if (shots) {
    await page.getByText('Sent as').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${shots}/1-sent-phone.png` })
  }
  await context.close()
}

for (const theme of ['light', 'dark']) {
  console.log(`\nResults, ${theme}`)
  const { page, context } = await open(theme, { width: 1440, height: 900 })
  await page.goto(`${base}/cupping/results?code=${CODE}`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Cupping results' }).waitFor()
  await page.getByRole('region', { name: 'Ranking' }).waitFor()
  const blind = await page.getByRole('region', { name: 'Ranking' }).innerText()
  check(!chosen.some((c) => blind.includes(c.name)), 'blind until Reveal')
  check(await page.getByText('7 sheets').isVisible(), 'every sheet counted, the e2e one included')
  check(await page.getByRole('button', { name: 'SCA, of 100' }).isVisible(), 'asks which scale to rank by, the table used both')
  const people = await page.locator('section', { hasText: 'Who liked what' }).locator('tbody tr').count()
  check(people === 7, 'a row per person')
  check((await page.getByRole('button', { name: /Reveal the coffees/ }).count()) === 0, 'no Reveal for someone who did not set the table')
  check(await page.getByText('Blind until whoever set the table reveals it').isVisible(), 'says who reveals')
  if (shots) await page.screenshot({ path: `${shots}/2-blind-${theme}.png`, fullPage: true })

  // The host reveals from their phone: the screen follows within a read.
  table.revealed = true
  await page.getByRole('region', { name: 'Ranking' }).getByText(chosen[0].name).first().waitFor({ timeout: 8000 })
  check(true, "the host's reveal from a phone reaches the screen")
  table.revealed = false
  await page.getByText('Blind until whoever set the table reveals it').waitFor({ timeout: 8000 })
  check(true, 'and putting them away again does too')

  // This account as the host: the button is there, and it reveals.
  table.host = await page.evaluate(() => {
    const owner = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
    return JSON.parse(localStorage.getItem(owner)).user.id
  })
  await page.getByRole('button', { name: 'Reveal the coffees' }).click({ timeout: 8000 })
  // The reveal goes through the server before the screen turns over.
  await page.getByRole('button', { name: 'Hide the coffees' }).waitFor()
  const open_ = await page.getByRole('region', { name: 'Ranking' }).innerText()
  check(chosen.every((c) => open_.includes(c.name)), 'Reveal names every coffee')
  const firstCard = await page.getByRole('region', { name: 'Ranking' }).locator('article').first().innerText()
  check(firstCard.includes('#1') && firstCard.includes(bowls[0].name), `the top bowl is A (${bowls[0].name}), as the scores say`)
  if (shots) await page.screenshot({ path: `${shots}/3-revealed-${theme}.png`, fullPage: true })
  const card = () => page.getByRole('region', { name: 'Ranking' }).locator('article').first().innerText()
  check((await card()).includes('Average of all six'), 'ranked by Overall, each bowl also shows its average of all six')
  await page.getByRole('button', { name: 'Average of all six' }).click()
  const byAverage = await card()
  check(/Overall \d\.\d/.test(byAverage) && !byAverage.includes('Average of all six'), 'ranked by the average, each bowl shows its Overall instead')
  if (shots) await page.screenshot({ path: `${shots}/3b-average-${theme}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Overall, 1–5' }).click()
  table.host = '22222222-0000-4000-8000-000000000000'
  table.revealed = false
  await page.getByRole('button', { name: 'SCA, of 100' }).click()
  check((await page.getByRole('region', { name: 'Ranking' }).innerText()).includes('of 100'), 'ranks by SCA when asked')
  if (theme === 'light') {
    await page.setViewportSize({ width: 393, height: 852 })
    await page.getByRole('button', { name: 'Overall, 1–5' }).click()
    if (shots) await page.screenshot({ path: `${shots}/4-phone.png`, fullPage: true })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 393 + 1)
    if (overflow) console.log(await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > 394).slice(0, 5).map((el) => `${el.tagName}.${String(el.className).slice(0, 60)} ${Math.round(el.getBoundingClientRect().right)}`).join('\n')))
    check(!overflow, 'no sideways scroll at phone width')
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
