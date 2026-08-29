/**
 * Round 27: the grind note names the coffee that setting was dialled on.
 *
 * Two paths, because the interesting half is the one that stays quiet. The
 * suggestion is scoped to the brewer, so the number it hands back is routinely
 * from different beans and the card should say which. A brew logged against no
 * bag has no coffee to name, and the card must then say nothing rather than
 * "on nothing in particular".
 *
 * Standalone like the rest: own env, own browser. Shots land in .shots/round27.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const ROOT = '/path/to/finca'
const env = await readFile(`${ROOT}/.e2e.local`, 'utf8')
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const BASE = process.argv[2] || 'http://localhost:5173'
const SHOTS = `${ROOT}/.shots/round27`
await mkdir(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

/** The advice card's text, or null when there is no card on the screen. */
const cardText = (page) =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('div')].find(
      (d) => d.textContent.includes('From your last brew') && d.className.includes('rounded-lg'),
    )
    return el ? el.innerText.replace(/\n+/g, ' | ') : null
  })

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.addInitScript(() => localStorage.setItem('finca:installHintSeen', '1'))
await page.goto(BASE, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=TARGET TIME')
}

/* -------------------------------------------------------------------------- */
console.log('the note names its coffee:')

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1800)

const before = await cardText(page)
if (before === null) {
  console.log('  (no grind advice on this account yet — nothing to name, skipping)')
  await browser.close()
  process.exit(0)
}
console.log(`  card reads: ${before}`)

// Three segments: the label, the coffee it came off, then the instruction.
// The instruction reads last on purpose — it is the thing being acted on.
const segments = before.split('|').map((part) => part.trim())
check(segments.length === 3, `the card reads in three parts, not two (${segments.length})`)
const coffeeName = segments[1]
check(!!coffeeName && !/^Grind|^The grind/.test(coffeeName), `the middle part names the coffee (${coffeeName})`)

// The coffee belongs on the label's own row, not on a line of its own
// underneath it. That is the whole point of the layout: same label-left,
// value-right spine as `Row`, so the card stays two lines rather than three.
const geometry = await page.evaluate((name) => {
  const mark = [...document.querySelectorAll('span')].find((el) => el.textContent.trim() === name)
  if (!mark) return { error: 'no mark found' }
  const card = mark.closest('div[class*="rounded-lg"]')
  if (!card) return { error: 'mark is not inside a card' }
  const label = [...card.querySelectorAll('span')].find(
    (el) => el.textContent.trim() === 'From your last brew',
  )
  if (!label) return { error: 'card lacks the label' }
  const m = mark.getBoundingClientRect()
  const l = label.getBoundingClientRect()
  return {
    sameRow: Math.abs(m.bottom - l.bottom) < 4,
    toTheRight: m.left > l.right,
    colour: getComputedStyle(mark).color,
    carriesAdvice: card.textContent.includes('Grind'),
  }
}, coffeeName)
check(!geometry.error, `the mark is inside the advice card (${geometry.error ?? 'ok'})`)
check(geometry.sameRow === true, 'it sits on the label\'s own row, not a line below it')
check(geometry.toTheRight === true, 'and to the right of the label, as a value')
check(geometry.carriesAdvice === true, 'the same card still carries the instruction')

// Muted, not faint: faint measures 2.6:1 on the card's tinted background and
// would fail AA on the one line whose whole job is to be checked against.
check(
  geometry.colour === 'rgb(107, 98, 89)',
  `the mark is set in muted, not faint (${geometry.colour})`,
)

await shot(page, 'note-named')

// It has to be a real coffee off the shelf, not a bag id or a stale string.
await page.goto(`${BASE}/beans`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const onShelf = (await page.locator('main').innerText()).includes(coffeeName)
check(onShelf, `"${coffeeName}" is a coffee on the shelf`)

/* -------------------------------------------------------------------------- */
console.log('\nand says nothing when there is nothing to name:')

const GRIND = '27 clicks'
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)

await page.getByLabel('Grind', { exact: true }).fill(GRIND)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.waitForTimeout(900)

// A coffee is auto-selected when the sheet opens. "New coffee" clears the bag,
// and cancelling out of it leaves the brew attached to nothing — which is the
// state this half is about.
const saveSheet = page.locator('div[role="dialog"]').first()
await saveSheet.getByRole('button', { name: 'New coffee' }).click()
await page.waitForTimeout(500)
await saveSheet.getByRole('button', { name: 'Cancel' }).click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Grind coarser' }).click()
await page.waitForTimeout(400)
await saveSheet.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2800)

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1800)

const after = await cardText(page)
console.log(`  card reads: ${after}`)
check(after?.includes(GRIND) ?? false, `the card followed the new brew (${GRIND})`)
check(
  (after ?? '').split('|').length === 2,
  'and drops to two parts, rather than naming nothing',
)
await shot(page, 'note-unnamed')

/* -------------------------------------------------------------------------- */
console.log('\ntidying up:')
await removeNewestBrews(page, BASE, 1)

// Back to where it started, so the next run sees the same account.
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1600)
const restored = await cardText(page)
check(restored === before, `the note is back to what it was (${restored})`)

await browser.close()
console.log(failures === 0 ? '\nall good.' : `\n${failures} failed.`)
process.exit(failures === 0 ? 0 : 1)
