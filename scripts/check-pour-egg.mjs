/**
 * The carafe pours when tapped, and what it pours is true.
 *
 * Includes the empty case on a throwaway account, because a brand-new friend
 * is the first person who will prod it and an easter egg that greets them
 * with "0 g and 0 minutes" is worse than none.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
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

const signIn = async (email, password) => {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  const hint = page.getByRole('button', { name: 'Got it' })
  if (await hint.isVisible().catch(() => false)) { await hint.click(); await page.waitForTimeout(400) }
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForSelector('text=Target time', { timeout: 25000 })
  }
}

await signIn(get('E2E_EMAIL'), get('E2E_PASSWORD'))
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

console.log('before anybody touches it:')
const mark = page.getByRole('button', { name: 'Finca' })
check(await mark.isVisible(), 'the carafe is there and pressable')
check(!/You have ground/.test(await page.locator('body').innerText()), 'and volunteers nothing')

console.log('\ntapping it:')
const lineOf = async () =>
  (await page.locator('body').innerText())
    .split('\n')
    .find((l) => /ground|logged, the first|longest run|more than any other|Nothing logged/.test(l))
    ?.trim() ?? null

const seen = []
for (let i = 0; i < 6; i++) {
  await mark.click()
  await page.waitForTimeout(1300)
  seen.push(await lineOf())
}
seen.forEach((s, i) => console.log(`  tap ${i + 1}: ${s ?? '(closed)'}`))
check(/^You have ground .+ of coffee and spent .+ making it\.$/.test(seen[0] ?? ''),
  'the first tap gives the headline fact')
check(new Set(seen.filter(Boolean)).size >= 3, 'further taps give different facts')
check(seen.includes(null), 'and it closes again rather than sticking')
check(seen[0] === seen[seen.length - 1], 'then starts over')
check(seen.some((l) => /more than any other/.test(l ?? '')),
  'one of them is the coffee brewed most often')
check(!seen.some((l) => /is the best you have made/.test(l ?? '')),
  'and none of them is the old best-rated line')

console.log('\nleaving it alone:')
await mark.click()
await page.waitForTimeout(1200)
check((await lineOf()) !== null, 'it is still there a second later')
await page.waitForTimeout(4600)
check((await lineOf()) === null, 'and has retired itself by six seconds')

console.log('\nreading on:')
await mark.click()
await page.waitForTimeout(3500)
await mark.click()
await page.waitForTimeout(2500)
// Four seconds after the first tap and two and a half after the second: only
// a clock that restarts on every tap still has something on screen here.
check((await lineOf()) !== null, 'tapping again restarts the clock rather than running it down')
await page.waitForTimeout(3200)
check((await lineOf()) === null, 'and it retires after that one too')

console.log('\nthe pour itself:')
const angles = await page.evaluate(async () => {
  const svg = document.querySelector('button[aria-label="Finca"] svg')
  const out = []
  document.querySelector('button[aria-label="Finca"]').click()
  for (let i = 0; i < 26; i++) {
    await new Promise((r) => setTimeout(r, 50))
    const m = new DOMMatrixReadOnly(getComputedStyle(svg).transform)
    out.push(Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI))
  }
  return out
})
const lowest = Math.min(...angles)
const held = angles.filter((a) => a === lowest).length
check(lowest <= -20, `it tips over (${lowest}deg)`)
check(held >= 4, `and holds there rather than twitching (${held * 50}ms at the bottom)`)
check(angles[angles.length - 1] === 0, `then comes back upright (${angles[angles.length - 1]}deg)`)

if (SERVICE) {
  console.log('\nwhat a brand-new friend sees:')
  const admin = (p, b, m = 'POST') =>
    fetch(`${URL_}${p}`, {
      method: m,
      headers: { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' },
      body: b ? JSON.stringify(b) : undefined,
    })
  const email = `egg-probe-${Date.now()}@fincacafe.casa`
  const password = 'Egg-passw0rd-1!'
  const user = await (await admin('/auth/v1/admin/users', { email, password, email_confirm: true })).json()

  await page.evaluate(() => localStorage.clear())
  await signIn(email, password)
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Finca' }).click()
  await page.waitForTimeout(1300)
  const empty = await lineOf()
  console.log(`  ${empty}`)
  check(empty === 'Nothing logged yet. The first cup is the most interesting one.',
    'an empty log gets something to read, not zeroes')
  check(!/0 g|0 minutes/.test(empty ?? ''), 'and no hollow numbers')
  await admin(`/auth/v1/admin/users/${user.id}`, null, 'DELETE')
} else {
  console.log('\n(skipping the empty case: no SUPABASE_SERVICE_ROLE in .e2e.local)')
}

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
