/**
 * The phone asking the roaster's shop itself (src/lib/shopFind.ts and the
 * read step in src/lib/brewSuggest.ts), without Claude and without Unico.
 *
 * `suggest-brew` is answered here, read step and recipe both, and so is
 * Unico's WooCommerce search; the check is what the phone sends at each
 * moment. That a suggestion is two requests on a function that knows the
 * read step, and the second carries the ticket, the coffee as read and what
 * the shop said; that it is Ombligón and not the El Diviso Gesha beside it,
 * as plain text; that a function from before the read step is answered in
 * one request as always; that the limit on the read step is the limit; that
 * a read step that fails falls back to one request; and that a shop that
 * refuses leaves the lookup to the function. Nothing is saved.
 *
 * Run against the dev server: node scripts/check-phone-shop.mjs [base url]
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const RECIPE = {
  name: 'Juicy El Diviso V60',
  summary: 'A bright cup for a light anaerobic.',
  dose_g: 15,
  ratio: 16,
  target_s: 170,
  temp_c: 94,
  grind: 'Medium-fine',
  grind_note: '',
  iced: false,
  ice_pct: null,
  pours: [{ at_s: 0, water_g: 45 }, { at_s: 45, water_g: 140 }, { at_s: 85, water_g: 240 }],
  drawdown_at_s: 115,
  reasons: null,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}
const IDENTITY = { name: 'Colombia El Diviso Ombligón', roaster: 'Unico', site: 'unicoffee.co.il', terms: ['Ombligón'] }
const PRODUCTS = [
  { name: 'Specialty Coffee | COLOMBIA | El Diviso | Gesha', permalink: 'https://unicoffee.co.il/product/colombia-el-diviso-gesha/', short_description: '<p>Gesha.</p>', description: '<p>Jasmine &amp; peach.</p>' },
  { name: 'Specialty Coffee | COLOMBIA | El Diviso | Ombligón', permalink: 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/', short_description: '<p>Ombligón from El Diviso.</p>', description: '<p>Vanilla, marzipan &amp; orange.</p><ul><li>Anaerobic natural</li></ul>' },
]

// How the function and the shop answer, set per case below.
let readAs = 'new'
let shopAs = 'woo'
let sent = []
let shopAsked = []

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
const page = await context.newPage()
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)
await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  if (!sessionStorage.getItem('cleared')) {
    localStorage.removeItem('brew:session')
    sessionStorage.setItem('cleared', '1')
  }
})
await page.route('**/functions/v1/suggest-brew', (route) => {
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
  const body = route.request().postDataJSON()
  sent.push(body)
  const answer = (status, json) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(json) })
  if (body.step === 'read') {
    if (readAs === 'old') return answer(200, { suggestion: { ...RECIPE, name: 'From the old function' }, grinder_scale: null })
    if (readAs === 'limit') return answer(429, { error: 'limit' })
    if (readAs === 'broken') return answer(502, { error: 'upstream' })
    if (readAs === 'nothing') return answer(200, { identity: null, ticket: 't-nothing' })
    return answer(200, { identity: IDENTITY, ticket: 't-1' })
  }
  return answer(200, { suggestion: { ...RECIPE, online: body.shop_find ? { summary: 'Unico says vanilla and marzipan.', source: body.shop_find.source } : undefined }, grinder_scale: null })
})
await page.route('https://unicoffee.co.il/**', (route) => {
  const url = new URL(route.request().url())
  shopAsked.push(url.searchParams.get('search'))
  if (shopAs === 'refuses') return route.fulfill({ status: 403, body: 'Forbidden' })
  const term = (url.searchParams.get('search') ?? '').toLowerCase()
  const hits = PRODUCTS.filter((p) => p.name.toLowerCase().includes(term))
  return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(hits) })
})

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')

const sheet = page.getByRole('dialog')
/** Asks for a suggestion from words; resolves with the sheet's text once it answers. */
const ask = async () => {
  sent = []
  shopAsked = []
  await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
  await page.waitForTimeout(700)
  await sheet.locator('textarea').fill('Unico Colombia El Diviso Ombligón')
  await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
  await Promise.race([
    sheet.getByRole('button', { name: 'Use this recipe' }).waitFor({ timeout: 10000 }),
    sheet.getByRole('alert').waitFor({ timeout: 10000 }),
  ]).catch(() => {})
  return (await sheet.innerText()).replace(/\s+/g, ' ')
}
const close = async () => {
  await page.keyboard.press('Escape')
  await sheet.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
}

console.log('\nA function with the read step, a shop that answers')
let shown = await ask()
check(sent.length === 2 && sent[0].step === 'read' && !('step' in sent[1]), 'two requests: the read step, then the recipe')
check(sent[0].text === sent[1].text && sent[0].method === sent[1].method && 'context' in sent[0], 'the read step carries the whole request')
check(shopAsked[0] === 'Ombligón', `the shop is asked for the read's word (${shopAsked.join(', ')})`)
check(sent[1].ticket === 't-1' && sent[1].identity?.site === 'unicoffee.co.il', 'the recipe request brings back the ticket and the coffee as read')
check(sent[1].shop_find?.source === 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/', 'and what the shop said: Ombligón, not the Gesha')
check(
  /Vanilla, marzipan & orange\./.test(sent[1].shop_find?.facts ?? '') && !/[<>]/.test(sent[1].shop_find?.facts ?? ''),
  'as plain text, entities read',
)
check(/Found on unicoffee\.co\.il/.test(shown), 'and the sheet shows the find')
await close()

console.log('\nA shop that refuses')
shopAs = 'refuses'
shown = await ask()
check(sent.length === 2 && sent[1].ticket === 't-1' && sent[1].identity && !('shop_find' in sent[1]), 'the recipe is asked for with the ticket and nothing found, for the function to look')
check(/Use this recipe/.test(shown), 'and the recipe still comes')
shopAs = 'woo'
await close()

console.log('\nNo particular coffee')
readAs = 'nothing'
await ask()
check(shopAsked.length === 0 && sent[1].identity === null && sent[1].ticket === 't-nothing', 'no shop is asked; the recipe request says nothing was named')
await close()

console.log('\nA function from before the read step')
readAs = 'old'
shown = await ask()
check(sent.length === 1 && /From the old function/.test(shown), 'its whole answer to the first request is the answer: one request')
await close()

console.log('\nThe limit, and a read step that fails')
readAs = 'limit'
shown = await ask()
check(sent.length === 1 && /limit|tomorrow|today/i.test(shown), 'the limit on the read step is the limit: no second request')
await close()
readAs = 'broken'
shown = await ask()
check(sent.length === 2 && !('ticket' in sent[1]) && !('identity' in sent[1]) && /Use this recipe/.test(shown), 'a broken read step falls back to one plain request')
await close()

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
