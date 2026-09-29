/**
 * Round 38: the recipe suggester can start from a coffee already in Beans.
 *
 * The call to `suggest-brew` is intercepted rather than made, so this runs
 * against any build of the function, spends none of the daily allowance, and
 * can look at exactly what the phone sends: the saved details, and the saved
 * photo when the coffee has one. The answer it gets back is a fixed recipe,
 * which is enough to see the result screen say where the brew will go.
 *
 * Writes nothing to the server. Screenshots land in the scratch directory
 * given as the first argument, or are skipped.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

// FINCA_ACCOUNT=.test.local runs it on the demo account, whose coffees have
// photos; the e2e account's have none, so there it checks the other branch.
const raw = await readFile(`/path/to/finca/${process.env.FINCA_ACCOUNT ?? '.e2e.local'}`, 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
const shots = process.argv[2]
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }
const shot = (name) => shots && page.screenshot({ path: `${shots}/${name}.png` })

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
await page.evaluate(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  // The e2e account has no grinder, so the Brew tab would ask for one.
  localStorage.setItem('finca:grinderHintSeen', '1')
})
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()

let sent = null
await page.route('**/functions/v1/suggest-brew', async (route) => {
  sent = route.request().postDataJSON()
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({
      suggestion: {
        name: 'Test recipe', summary: 'A fixed answer for the check.', grind_note: 'A starting point.',
        dose_g: 16, ratio: 16, target_s: 180, temp_c: 94, grind: '24', iced: false, ice_pct: null,
        pours: null, drawdown_at_s: null, stage_starts: null, shelf_coffee_id: null, label: null,
      },
    }),
  })
})

const open = async () => {
  await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
  await page.waitForTimeout(900)
}

console.log('the way in:')
await open()
const row = page.getByRole('button', { name: /From your Beans/ })
check(await row.isVisible(), '"From your Beans" sits in the sheet')
const photoAbove = await page.evaluate(() => {
  const r = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('From your Beans'))
  const p = [...document.querySelectorAll('div')].find((d) => d.textContent.trim().startsWith('Photo of the bag'))
  return r && p ? r.getBoundingClientRect().top < p.getBoundingClientRect().top : null
})
check(photoAbove === true, 'above the photo card')
await shot('r38-1-compose')

console.log('\nchoosing a coffee:')
await row.click()
await page.waitForTimeout(500)
check(await page.getByText('Choose from your Beans').isVisible(), 'the sheet turns into the list')
const listed = page.locator('button[aria-pressed]')
const count = await listed.count()
check(count > 0, `lists the coffees with a bag open (${count})`)
await shot('r38-2-list')

// Prefer one with a photo, so the photo is part of what is checked.
let pick = 0
for (let i = 0; i < count; i++) {
  if (await listed.nth(i).locator('img').count()) { pick = i; break }
}
const name = (await listed.nth(pick).locator('span.block').first().textContent()).trim()
const withPhoto = (await listed.nth(pick).locator('img').count()) > 0
await listed.nth(pick).click()
await page.waitForTimeout(600)
check(await page.getByText(name, { exact: true }).first().isVisible(), `"${name}" takes the photo card's place`)
check(!(await page.getByRole('button', { name: 'Take photo' }).isVisible().catch(() => false)), 'the photo buttons are gone')
check(await page.getByRole('button', { name: 'Change' }).isVisible(), 'with Change')
check(await page.getByRole('button', { name: 'Clear' }).isVisible(), 'and Clear')
check(await page.getByText('anything to add?').isVisible(), 'and the words box asks for anything to add')
const suggestButton = page.getByRole('button', { name: 'Suggest a recipe', exact: true }).last()
check(await suggestButton.isEnabled(), 'Suggest is ready with no words typed')
await shot('r38-3-chosen')

console.log('\nwhat goes to the function:')
await suggestButton.click()
await page.waitForSelector('text=Suggested recipe', { timeout: 20000 })
check(sent?.saved_coffee?.name === name, `saved_coffee names ${name}`)
check(sent?.text === '', 'no words, as none were typed')
check(withPhoto ? typeof sent?.image === 'string' && sent.image.length > 1000 : sent?.image === null,
  withPhoto ? `its saved photo goes too (${Math.round((sent?.image?.length ?? 0) / 1024)} KB)` : 'no photo, as it has none')
console.log('       ' + JSON.stringify({ ...sent?.saved_coffee }))

console.log('\nthe result:')
check(await page.getByText(`For ${name} from your Beans`, { exact: false }).isVisible(), 'says it is for the chosen coffee')
check(!(await page.getByRole('button', { name: 'Not this coffee' }).isVisible().catch(() => false)), 'no "Not this coffee", since it was chosen')
check(!(await page.getByText('Not in your Beans yet').isVisible().catch(() => false)), 'no offer to add it to Beans')
await shot('r38-4-result')
await page.getByRole('button', { name: 'Use this recipe' }).click()
await page.waitForTimeout(600)
const coffeeId = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup.coffeeId)
check(Boolean(coffeeId), 'using it points the brew at that coffee')

console.log('\nclearing it:')
await open()
await page.getByRole('button', { name: /From your Beans/ }).click()
await page.waitForTimeout(400)
await page.locator('button[aria-pressed]').first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Clear' }).click()
await page.waitForTimeout(400)
check(await page.getByRole('button', { name: 'Take photo' }).isVisible(), 'the photo card comes back')
check(await page.getByRole('button', { name: /From your Beans/ }).isVisible(), 'and so does the row')
check(!(await page.getByRole('button', { name: 'Suggest a recipe', exact: true }).last().isEnabled()), 'Suggest waits for something again')

await page.evaluate(() => localStorage.removeItem('brew:session'))
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
