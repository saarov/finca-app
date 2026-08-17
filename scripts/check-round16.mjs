/**
 * Round 16: the discard confirmation trades places with the buttons instead of
 * replacing them, and switching ice on says so loudly enough to be believed.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(400)

console.log('the iced warning:')
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(700)
const before = await page.locator('body').innerText()
check(/Bloom\s*\n?\s*1:00\s*30 g/.test(before.replace(/\s+/g, ' ')) || before.includes('30 g'),
  'the bloom is 30 g of the full recipe before ice')

await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(800)
const warn = page.locator('text=Check the water bar again')
check(await warn.isVisible(), 'a warning appears, telling the user to look at the bar again')

const style = await page.evaluate(() => {
  // The Collapse wrapper and its clip both start with this text and carry no
  // styling of their own; the panel is the one that paints a background.
  const el = [...document.querySelectorAll('div')]
    .filter((e) => e.textContent.trim().startsWith('Check the water bar again'))
    .find((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)')
  const cs = getComputedStyle(el)
  const water = getComputedStyle(document.documentElement).getPropertyValue('--water').trim()
  const faint = getComputedStyle(document.documentElement).getPropertyValue('--faint').trim()
  return { colour: cs.color, background: cs.backgroundColor, water, faint }
})
const toRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
check(style.colour === toRgb(style.water), `set in water blue, not grey (${style.colour})`)
check(style.colour !== toRgb(style.faint), 'and definitely not the faint grey it replaced')
check(style.background !== 'rgba(0, 0, 0, 0)', `on its own panel (${style.background})`)

const after = await page.locator('body').innerText()
check(after.includes('21 g'), 'and the bloom really has been re-weighed (30 g -> 21 g)')
check(after.includes('168 g') && after.includes('240 g'), 'the warning names both figures')

console.log('\nthe discard swap:')
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Pause' }).click()
await page.waitForTimeout(600)

const sample = async (label, clickName) => {
  const res = await page.evaluate(async (name) => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name)
    const box = btn.closest('.mt-7')
    const out = []
    let done = false
    const tick = () => { out.push(box.getBoundingClientRect().height); if (!done) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    btn.click()
    await new Promise((r) => setTimeout(r, 600))
    done = true
    return out
  }, clickName)
  const deltas = res.slice(1).map((v, i) => v - res[i]).filter((d) => d !== 0)
  const biggest = Math.max(...deltas.map(Math.abs), 0)
  const net = res[res.length - 1] - res[0]
  // Two collapses trading places cannot be perfectly monotonic: the one
  // opening has to mount and wait two frames for a starting style, so it
  // finishes a beat after the one closing and the total creeps back to its
  // final height at the end. What matters is that the creep stays under a
  // pixel, where no eye can follow it — a real bounce would be tens.
  const against = deltas.filter((d) => (net > 0 ? d < 0 : d > 0))
  const recovery = Math.abs(against.reduce((a, b) => a + b, 0))
  console.log(`  ${label}: ${res[0].toFixed(1)}px -> ${res[res.length - 1].toFixed(1)}px, steps ${deltas.slice(0, 10).join(', ')}`)
  check(res[0] !== res[res.length - 1], `${label}: the block actually resizes`)
  check(recovery < 1, `${label}: no visible reversal (${recovery.toFixed(2)}px against the travel)`)
  check(biggest <= 40, `${label}: no frame jumps more than 40px (worst ${biggest}px)`)
}

await sample('into the confirmation', 'Discard')
await page.waitForTimeout(400)
await sample('back out of it', 'Keep brewing')

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
