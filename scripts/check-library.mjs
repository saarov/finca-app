/**
 * The recipe library: Browse recipes, a recipe's page, and Save as recipe.
 *
 * Signs in to the e2e account and answers every recipe and brew request
 * itself, reads and writes both, so it runs with or without the library in
 * the database and saves nothing. The library it serves is the real one, from
 * scripts/library/recipes.mjs. What the database allows is
 * check-library-sql.mjs's to say.
 *
 *   node scripts/check-library.mjs [--shots <dir>] [url]
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { fakeRealtime } from './support.mjs'
import { libraryRows } from './library/recipes.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null
if (shots) await mkdir(shots, { recursive: true })
const raw = await readFile(fileURLToPath(new URL('../.e2e.local', import.meta.url)), 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const EVERY = libraryRows()
const LIBRARY = EVERY.filter((r) => !r.award)
const CHAMPIONS = EVERY.filter((r) => r.award)
const floral = LIBRARY.find((r) => r.name === 'Floral Ethiopian')
const brew = (id, over) => ({
  id, user_id: 'u', bag_id: null, bag: null, method: 'pourover', dose_g: 15, yield_g: 240, ratio: 16,
  water_temp_c: 93, grind_setting: '24', grind_advice: null, grinder: null, grinder_id: null,
  target_time_s: 170, actual_time_s: 172, stages: floral.setup.stages, rating: null, tasting_notes: [],
  notes: null, photo_path: null, is_iced: false, ice_pct: null, guide: null, suggested_name: null,
  recipe_id: null, brewed_at: '2026-12-20T08:00:00Z', created_at: '2026-12-20T08:00:00Z', ...over,
})
const state = {
  recipes: [],
  brews: [
    brew('00000000-0000-4000-8000-000000000001', { rating: 9, recipe_id: floral.id }),
    brew('00000000-0000-4000-8000-000000000002', { rating: 6, recipe_id: floral.id }),
    brew('00000000-0000-4000-8000-000000000003', { rating: null, recipe_id: floral.id }),
    brew('00000000-0000-4000-8000-000000000004', { rating: 8 }),
  ],
  posted: [],
  patched: [],
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['iPhone 14 Pro'], serviceWorkers: 'block' })
const page = await context.newPage()
page.on('pageerror', (e) => check(false, 'pageerror: ' + e.message))
await fakeRealtime(page)
await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  if (!sessionStorage.getItem('cleared')) {
    localStorage.removeItem('brew:session')
    sessionStorage.setItem('cleared', '1')
  }
})

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
const answer = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) })
const single = (req) => (req.headers().accept ?? '').includes('pgrst.object')

await page.route('**/rest/v1/library_recipes*', (route) =>
  route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : answer(route, EVERY))
await page.route('**/rest/v1/recipes*', (route) => {
  const req = route.request()
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  if (req.method() === 'POST') {
    const row = { id: crypto.randomUUID(), created_at: '', updated_at: '', ...req.postDataJSON() }
    state.recipes.push(row)
    return answer(route, row, 201)
  }
  return answer(route, state.recipes)
})
await page.route('**/rest/v1/brews*', (route) => {
  const req = route.request()
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
  const q = new URL(req.url()).searchParams
  const eq = (k) => q.get(k)?.match(/^eq\.(.*)$/)?.[1]
  if (req.method() === 'POST') {
    const row = req.postDataJSON()
    state.posted.push(row)
    return answer(route, row, 201)
  }
  if (req.method() === 'PATCH') {
    const row = state.brews.find((b) => b.id === eq('id'))
    state.patched.push({ id: eq('id'), ...req.postDataJSON() })
    Object.assign(row, req.postDataJSON())
    return answer(route, row)
  }
  let rows = state.brews
  if (eq('id')) rows = rows.filter((b) => b.id === eq('id'))
  if (eq('recipe_id')) rows = rows.filter((b) => b.recipe_id === eq('recipe_id'))
  if (q.get('recipe_id') === 'not.is.null') rows = rows.filter((b) => b.recipe_id)
  return answer(route, single(req) ? (rows[0] ?? null) : rows)
})

const shot = async (name) => {
  if (!shots) return
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${shots}/${name}.png` })
}
const main = page.locator('main')

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')

console.log('\nThe way in')
const browse = page.getByRole('link', { name: /^Browse recipes/ })
check(await browse.isVisible(), 'Browse recipes is on the Brew tab')
check(/New/.test(await browse.innerText()), 'tagged New, as nobody has opened it here')
const [a, b] = [await page.getByRole('button', { name: /Suggest a recipe/ }).boundingBox(), await browse.boundingBox()]
check(Math.abs(a.y - b.y) < 1 && Math.abs(a.height - b.height) < 1, 'beside Suggest a recipe, the same height')
check(b.y + b.height < 500, 'and in sight without scrolling')
await shot('brew')
await page.getByRole('button', { name: 'Espresso', exact: true }).click()
await page.waitForTimeout(600)
check(await browse.isVisible(), 'on espresso it is a link on the card')
await shot('brew-espresso')
await page.getByRole('button', { name: 'Pour-over', exact: true }).click()
await page.waitForTimeout(600)

console.log('\nBrowsing')
await browse.click()
await page.getByRole('heading', { name: 'Recipes' }).waitFor()
await page.waitForTimeout(500)
const rows = page.locator('a[href^="/recipes/"]')
check((await rows.count()) === LIBRARY.length, `all ${LIBRARY.length} are listed`)
check(/Brewed 3 times · 7\.5 average/.test(await rows.first().innerText()), 'with how the first has gone, unrated brews left out of the average')
await shot('library')
await page.getByRole('button', { name: 'Nutty' }).click()
await page.waitForTimeout(400)
const nutty = LIBRARY.filter((r) => r.flavours.includes('Nutty')).length
check((await rows.count()) === nutty, `Nutty leaves the ${nutty} made for it`)
await shot('library-nutty')
await rows.first().click()
await page.getByRole('button', { name: 'Brew this' }).waitFor()
await page.goBack()
await page.waitForTimeout(400)
check((await rows.count()) === nutty, 'and coming back from one keeps the filter')
await page.getByRole('button', { name: 'Nutty' }).click()
await page.getByRole('button', { name: 'Yours' }).click()
await page.waitForTimeout(400)
check(await page.getByText('None of your own yet').isVisible(), 'Yours says when there are none')

// All seven stay in the page so they can glide; the ones not offered are inert,
// which getByRole does not leave out.
const offered = page.locator('[aria-label="Flavour"] button:not([inert] *)')
check((await offered.count()) === 0, 'and folds the flavours away')
await page.getByRole('button', { name: 'Champions' }).click()
await page.waitForTimeout(400)
const theirs = new Set(CHAMPIONS.flatMap((r) => r.flavours))
check((await offered.count()) === theirs.size, `Champions offers only the ${theirs.size} flavours it has`)
check((await rows.count()) === CHAMPIONS.length, `Champions lists the ${CHAMPIONS.length} with a title`)
await shot('champions')
await rows.first().click()
await page.getByRole('button', { name: 'Brew this' }).waitFor()
check(await page.getByText(/^Won: World/).isVisible(), 'a champion’s page says what it won')
check(/^https:/.test(await main.getByRole('link').first().getAttribute('href')), 'and links to where it was published')
await page.goBack()
await page.waitForTimeout(400)
check((await rows.count()) === CHAMPIONS.length, 'and coming back finds Champions still open')

await page.goto(base, { waitUntil: 'networkidle' })
await browse.waitFor()
check(!/New/.test(await browse.innerText()), 'the New tag has gone once the library has been opened')

console.log('\nEvery recipe opens')
for (const recipe of EVERY) {
  await page.goto(`${base}/recipes/${recipe.id}`, { waitUntil: 'networkidle' })
  // The whole page, not `main`: over a champion's photo the summary is above it.
  const text = await page.locator('body').innerText().catch(() => '')
  const steps = await main.locator('ol > li').count()
  check(text.includes(recipe.summary) && steps === recipe.setup.stages.length, `${recipe.name}: ${steps} steps`)
  if (recipe.award) {
    check(await page.locator('section[data-theme="dark"]').getByText(recipe.award).isVisible(), `${recipe.name}: wears ${recipe.award}`)
    // A photo or a drawing, in the section above `main`.
    check((await page.locator('section[data-theme="dark"] :is(img, svg[role="img"])').count()) === 1, `${recipe.name}: has a picture`)
  }
  if (['Floral Ethiopian', 'Slow French press', 'Bright iced V60', 'Classic espresso', ...CHAMPIONS.map((r) => r.name)].includes(recipe.name)) {
    await shot(`recipe-${recipe.name.toLowerCase().replaceAll(' ', '-')}`)
  }
}

console.log('\nThe picture stays while the page slides over it')
await page.goto(`${base}/recipes/${CHAMPIONS[0].id}`, { waitUntil: 'networkidle' })
const placed = () =>
  page.evaluate(() => {
    const top = (selector) => document.querySelector(selector).getBoundingClientRect().top
    return { picture: top('section[data-theme="dark"]'), page: top('main'), dark: document.querySelector('header').dataset.theme === 'dark' }
  })
const resting = await placed()
await page.evaluate(() => scrollTo(0, 150))
await page.waitForTimeout(200)
const slid = await placed()
// Within a pixel: it is held at a height in rems, a hair off the header's own.
const near = (a, b) => Math.abs(a - b) < 1
check(near(slid.picture, resting.picture) && near(slid.page, resting.page - 150), 'the picture holds still and the page moves')
check(slid.dark, 'and the title keeps the picture’s colours')
await page.evaluate(() => scrollTo(0, document.querySelector('main').offsetTop))
await page.waitForTimeout(200)
check(!(await placed()).dark, 'until the page reaches it')

console.log('\nA recipe’s page, and Brew this')
await page.goto(`${base}/recipes/${floral.id}`, { waitUntil: 'networkidle' })
const text = await main.innerText()
check(/7\.5 average/.test(text) && /Best one/.test(text), 'says how it has gone')
check(
  (await main.locator('a[href^="/history/"]').getAttribute('href')).endsWith('0001'),
  'and links to the best brew of it',
)
if (shots) await page.screenshot({ path: `${shots}/recipe-full.png`, fullPage: true })
await page.getByRole('button', { name: 'Save to my recipes' }).click()
await page.getByRole('button', { name: 'Saved to your recipes' }).waitFor()
check(state.recipes.length === 1 && state.recipes[0].name === floral.name, 'Save to my recipes copies it')
await page.getByRole('button', { name: 'Brew this' }).click()
await page.waitForSelector('text=Target time')
await page.waitForTimeout(500)
const card = page.getByRole('button', { name: /^Recipe: Floral Ethiopian/ })
check(await card.isVisible(), 'Brew this puts it on the Brew tab, by name')
check(!/edited/.test(await card.innerText()), 'and unedited')
check((await page.getByLabel('Ratio').inputValue()) === '16', 'with its ratio')
await shot('brew-loaded')

console.log('\nWhat a brew of it saves')
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.getByRole('button', { name: 'Stop' }).waitFor({ timeout: 15000 })
await page.waitForTimeout(1500)
// By address inside the app, since a reload would restore the timer too.
await page.evaluate((id) => {
  history.pushState({}, '', `/recipes/${id}`)
  dispatchEvent(new PopStateEvent('popstate'))
}, floral.id)
await page.getByText('You have a brew on the clock').waitFor()
check(await page.getByRole('button', { name: 'Brew this' }).isDisabled(), 'a running brew is not thrown away by Brew this')
await page.getByRole('link', { name: 'Brew', exact: true }).click()
await page.getByRole('button', { name: 'Stop' }).click()
await page.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(1500)
check(state.posted[0]?.recipe_id === floral.id, 'the brew carries the recipe it came from')

console.log('\nSave as recipe, on a past brew')
const past = state.brews[3]
await page.goto(`${base}/history/${past.id}`, { waitUntil: 'networkidle' })
await shot('history')
await page.getByRole('button', { name: 'Save as recipe' }).click()
const sheet = page.getByRole('dialog', { name: 'Save as recipe' })
await sheet.waitFor()
check(await sheet.getByRole('button', { name: 'Save recipe' }).isDisabled(), 'waits for a name')
await sheet.getByRole('textbox').fill('Sunday V60')
await shot('save-sheet')
await sheet.getByRole('button', { name: 'Save recipe' }).click()
await page.getByRole('link', { name: 'Sunday V60' }).waitFor()
const made = state.recipes.at(-1)
check(made.name === 'Sunday V60' && made.setup.ratio === 16 && made.setup.stages.length === 4, 'saves the brew’s own setup')
check(!('grinderId' in made.setup) && !('recipeId' in made.setup), 'and nothing that is not a recipe’s')
check(state.patched.length === 1 && state.patched[0].recipe_id === made.id, 'and the brew becomes the recipe’s first')
await page.getByRole('link', { name: 'Sunday V60' }).click()
await page.getByText('Brewed once').waitFor()
check(/8 average/.test(await main.innerText()), 'which its page counts')

console.log('\nNarrow, and dark')
await page.setViewportSize({ width: 320, height: 640 })
await page.evaluate(() => localStorage.setItem('brew:theme', 'dark'))
for (const [name, path] of [['brew', '/'], ['library', '/recipes'], ['recipe', `/recipes/${floral.id}`]]) {
  await page.goto(base + path, { waitUntil: 'networkidle' })
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  check(over <= 0, `${name} fits 320 wide`)
  await shot(`narrow-${name}`)
}
await page.goto(base, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Espresso', exact: true }).click()
await page.waitForTimeout(600)
const picker = page.getByRole('button', { name: 'Recipes', exact: true }).locator('span').first()
check(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth), 'the recipe picker is not cut short on espresso')
await shot('narrow-espresso')

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
