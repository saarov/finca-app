import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}

await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(900)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
// The selector resolves as the sheet starts sliding up, so a box measured
// now points at where the header was, not where it will be.
await page.waitForTimeout(600)
console.log('sheet open and settled')

const panel = page.locator("div[role=\"dialog\"] > div").first()
const header = page.locator('text=Log this brew')
const box = await header.boundingBox()

// Drag down 80px — under the 120px dismiss threshold, so it must come back.
await page.mouse.move(box.x + box.width / 2, box.y)
await page.mouse.down()
// A deliberate drag: ~80px over half a second, then a pause before letting
// go, which is what "drag it partway and stop" actually looks like.
for (const dy of [10, 25, 40, 55, 70, 80]) {
  await page.mouse.move(box.x + box.width / 2, box.y + dy)
  await page.waitForTimeout(80)
  console.log('   move +' + String(dy).padStart(2) + 'px ->', await panel.evaluate((el) => getComputedStyle(el).transform))
}
await page.waitForTimeout(180)
const mid = await panel.evaluate((el) => getComputedStyle(el).transform)
console.log('while dragging      :', mid)

// Sample the moment the transition is armed, before the offset is released.
await page.mouse.up()
await page.waitForTimeout(8)
console.log('8ms after release   :', await panel.evaluate((el) => ({
  t: getComputedStyle(el).transform, d: getComputedStyle(el).transitionDuration,
})))
// One frame after release the transition must be armed and the sheet still
// displaced; if it jumped, it is already at zero here.
await page.waitForTimeout(60)
const justAfter = await panel.evaluate((el) => ({
  transform: getComputedStyle(el).transform,
  transition: getComputedStyle(el).transitionProperty + ' ' + getComputedStyle(el).transitionDuration,
}))
console.log('60ms after release  :', justAfter.transform)
console.log('transition armed    :', justAfter.transition)

await page.waitForTimeout(600)
const settled = await panel.evaluate((el) => getComputedStyle(el).transform)
console.log('after settling      :', settled)
const stillOpen = await page.locator('text=Log this brew').isVisible()
console.log('sheet still open    :', stillOpen)

const m = justAfter.transform.match(/matrix.*?,\s*([-\d.]+)\)$/)
const yAfter = m ? parseFloat(m[1]) : 0
console.log()
console.log(yAfter > 5 ? 'PASS — still travelling 60ms after release, so it animates' : 'FAIL — already home, it snapped')
console.log(settled === 'none' || settled.endsWith(', 0)') ? 'PASS — returned to rest' : 'FAIL — did not return')
await browser.close()
