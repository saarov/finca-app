/**
 * Round 17: switching ice on brings what it opened into view instead of
 * leaving it below the fold, and the About section says what Finca means.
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

/** How far the last row of the ice panel sits below the tab bar, in px. */
const hidden = () =>
  page.evaluate(() => {
    const row = [...document.querySelectorAll('span')].find((e) => e.textContent.trim() === 'Water to pour')
    if (!row) return null
    const nav = document.querySelector('nav')
    const floor = window.innerHeight - (nav?.getBoundingClientRect().height ?? 0)
    return Math.round(row.closest('div').getBoundingClientRect().bottom - floor)
  })

console.log('switching ice on from the bottom of the page:')
await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await page.getByText('Pour-over', { exact: true }).click()
await page.waitForTimeout(500)
await page.getByRole('switch', { name: 'Brew onto ice' }).scrollIntoViewIfNeeded()
await page.waitForTimeout(400)
const scrollBefore = await page.evaluate(() => window.scrollY)

await page.getByRole('switch', { name: 'Brew onto ice' }).click()
// Straight after the panel finishes growing, before the scroll has run.
await page.waitForTimeout(360)
const buried = await hidden()
await page.waitForTimeout(1200)
const showing = await hidden()
const scrollAfter = await page.evaluate(() => window.scrollY)

console.log(`  panel bottom vs tab bar: ${buried}px below -> ${showing}px`)
check(buried > 0, `it really was below the fold (${buried}px hidden)`)
check(showing <= 0, `and is fully in view afterwards (${showing}px)`)
check(scrollAfter > scrollBefore, `the page scrolled down for it (${scrollBefore} -> ${scrollAfter})`)

console.log('\nturning it off:')
const beforeOff = await page.evaluate(() => window.scrollY)
await page.getByRole('switch', { name: 'Brew onto ice' }).click()
await page.waitForTimeout(1200)
const afterOff = await page.evaluate(() => window.scrollY)
check(afterOff <= beforeOff, `closing never scrolls down (${beforeOff} -> ${afterOff})`)

console.log('\nthe about section:')
await page.goto('http://localhost:5173/settings', { waitUntil: 'networkidle' })
await page.waitForTimeout(700)
const about = await page.locator('body').innerText()
check(about.includes('Finca — Spanish for coffee farm.'), 'says what Finca means')
const order = await page.evaluate(() => {
  const t = [...document.querySelectorAll('p')].map((e) => e.textContent.trim())
  return { meaning: t.findIndex((x) => x.startsWith('Finca — Spanish')), by: t.findIndex((x) => x.startsWith('Made by')) }
})
check(order.meaning >= 0 && order.meaning < order.by, 'and says it under the name, above the byline')

// On a screen tall enough to hold the panel already, there is no shortage to
// make up, and the page must be left exactly where it is. Scrolling a page
// that did not need scrolling is the failure this guards against.
console.log('\non a screen where it already fits:')
// The same page, resized: a new one from the browser would land in its own
// context with no session in it.
const tall = page
await tall.setViewportSize({ width: 393, height: 1800 })
await tall.evaluate(() => localStorage.removeItem('brew:session'))
await tall.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await tall.getByText('Pour-over', { exact: true }).click()
await tall.waitForTimeout(500)
await tall.evaluate(() => window.scrollTo({ top: document.body.scrollHeight }))
await tall.waitForTimeout(500)
const restingAt = await tall.evaluate(() => window.scrollY)
await tall.getByRole('switch', { name: 'Brew onto ice' }).click()
await tall.waitForTimeout(1400)
const nowAt = await tall.evaluate(() => window.scrollY)
const gap = await tall.evaluate(() => {
  const row = [...document.querySelectorAll('span')].find((e) => e.textContent.trim() === 'Water to pour')
  const nav = document.querySelector('nav')
  const floor = window.innerHeight - (nav?.getBoundingClientRect().height ?? 0)
  return Math.round(row.closest('div').getBoundingClientRect().bottom - floor)
})
check(gap <= 0, `the panel fits without help (${gap}px)`)
check(nowAt === restingAt, `so the page is left where it was (${restingAt} -> ${nowAt})`)
await tall.setViewportSize({ width: 393, height: 852 })

// Reduced motion cannot reach a scroll driven from JavaScript, so the helper
// has to check the query itself — the panel still has to end up in view.
console.log('\nwith motion turned down:')
const still = page
await still.emulateMedia({ reducedMotion: 'reduce' })
await still.evaluate(() => localStorage.removeItem('brew:session'))
await still.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
await still.getByText('Pour-over', { exact: true }).click()
await still.waitForTimeout(400)
await still.getByRole('switch', { name: 'Brew onto ice' }).scrollIntoViewIfNeeded()
await still.waitForTimeout(300)
await still.getByRole('switch', { name: 'Brew onto ice' }).click()
await still.waitForTimeout(900)
const stillGap = await still.evaluate(() => {
  const row = [...document.querySelectorAll('span')].find((e) => e.textContent.trim() === 'Water to pour')
  const nav = document.querySelector('nav')
  const floor = window.innerHeight - (nav?.getBoundingClientRect().height ?? 0)
  return Math.round(row.closest('div').getBoundingClientRect().bottom - floor)
})
check(stillGap <= 0, `still brought into view, just without the glide (${stillGap}px)`)
await still.emulateMedia({ reducedMotion: 'no-preference' })

await browser.close()
console.log(failures === 0 ? '\nall good' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
