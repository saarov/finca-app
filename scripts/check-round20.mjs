/**
 * Round 20: an iced brew reads back at the ratio that was set, the delete
 * control looks like a control, a new screen starts at the top, and a roast
 * date cannot be in the future.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'
import { serviceHeaders } from './service-headers.mjs'

const env = await readFile('/path/to/finca/.e2e.local', 'utf8')
const app = await readFile('/path/to/finca/.env.local', 'utf8')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const get = (k) => val(env, k)
const URL_ = val(app, 'VITE_SUPABASE_URL')
const SERVICE = val(env, 'SUPABASE_SERVICE_ROLE')
const BASE = process.argv[2] || 'http://localhost:5173'
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto(BASE, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}

console.log('an iced brew keeps the ratio it was given:')
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(1400)
const setRatio = await page.evaluate(() => JSON.parse(localStorage.getItem('brew:session')).setup.ratio)
check(setRatio === 16, `set up at 1:${setRatio} with ice on`)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(700)
await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2800)

await page.goto(BASE + '/history', { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
const row = page.locator('a[href^="/history/"]').first()
const shown = (await row.locator('span.tnum').first().innerText()).trim()
check(shown === `1:${setRatio}`, `history shows the ratio that was chosen (${shown})`)
check(!shown.startsWith('1:11'), 'not the ratio of the water minus the ice')

console.log('\nthe delete control:')
await page.goto(BASE + '/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const del = page.getByRole('button', { name: 'Delete my account and everything in it' })
const style = await del.evaluate((e) => {
  const cs = getComputedStyle(e)
  return { border: cs.borderTopWidth, color: cs.color, weight: cs.fontWeight }
})
check(parseFloat(style.border) > 0, `it has a border now (${style.border})`)
check(Number(style.weight) >= 500, `and some weight (${style.weight})`)
const danger = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--danger').trim())
const toRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})` }
check(style.color === toRgb(danger), `in the danger colour (${style.color})`)

console.log('\nopening a page from halfway down another:')
await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight }))
await page.waitForTimeout(600)
const before = await page.evaluate(() => window.scrollY)
check(before > 0, `settings scrolled down (${before}px)`)
await page.getByRole('link', { name: 'What Finca keeps about you' }).click()
await page.waitForTimeout(1000)
check((await page.evaluate(() => window.scrollY)) === 0, 'the privacy page opens at the top')
await page.goBack()
await page.waitForTimeout(900)
check((await page.evaluate(() => window.scrollY)) > 0, 'and going back restores where you were reading')

console.log('\nroast dates:')
await page.goto(BASE + '/beans/new', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
const date = page.locator('input[type="date"]').first()
const today = new Date().toISOString().slice(0, 10)
check((await date.getAttribute('max')) === today, 'the picker will not offer a later date')
const future = new Date(Date.now() + 12 * 864e5).toISOString().slice(0, 10)
await date.fill(future)
await page.waitForTimeout(400)
check((await date.inputValue()) === today, `and a typed future date is pulled back to today (${await date.inputValue()})`)

// The guarantee, not the courtesy: the input can be bypassed, the table cannot.
const rejected = await fetch(`${URL_}/rest/v1/bags`, {
  method: 'POST',
  headers: { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' },
  body: JSON.stringify({ user_id: (await (await fetch(`${URL_}/rest/v1/coffees?select=user_id&limit=1`, { headers: { ...serviceHeaders(SERVICE) } })).json())[0].user_id, roast_date: future }),
})
check(rejected.status >= 400, `and the database refuses one outright (${rejected.status})`)

console.log('\nclearing up:')
await removeNewestBrews(page, BASE, 1)
console.log('  the probe brew is gone')

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
