/**
 * Drives the log sheet's drag gesture and checks both outcomes.
 *
 * A release short of halfway must travel home rather than jump; a release
 * past halfway must slide out rather than vanish. "Still moving 60ms after
 * release" is what distinguishes an animation from an instant change, and is
 * the assertion that would have caught the sheet unmounting with no exit.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
const y = (t) => parseFloat(t.match(/,\s*([-\d.]+)\)$/)?.[1] ?? '0')

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}

const panel = () => page.locator('div[role="dialog"] > div').first()
let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

async function openSheet() {
  // The brew session survives in storage, so a second run would find a
  // paused brew offering Resume rather than a fresh one offering Start.
  await page.evaluate(() => localStorage.removeItem('brew:session'))
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.waitForSelector('text=Log this brew')
  // The selector resolves as the sheet starts sliding up, so a box measured
  // now points at where the header was, not where it will be.
  await page.waitForTimeout(600)
  return await page.locator('text=Log this brew').boundingBox()
}

/** Drags the header down by `distance` over roughly half a second. */
async function drag(box, distance) {
  await page.mouse.move(box.x + box.width / 2, box.y)
  await page.mouse.down()
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(box.x + box.width / 2, box.y + (distance * i) / 6)
    await page.waitForTimeout(70)
  }
  await page.waitForTimeout(160) // hold still, so this is not read as a flick
  await page.mouse.up()
}

const height = await (async () => {
  await openSheet()
  return await panel().evaluate((el) => el.offsetHeight)
})()
console.log(`sheet is ${height}px tall, so halfway is ${Math.round(height / 2)}px\n`)

console.log('released well short of halfway:')
let box = await openSheet()
await drag(box, Math.round(height * 0.25))
await page.waitForTimeout(60)
const backMid = y(await panel().evaluate((el) => getComputedStyle(el).transform))
check(backMid > 5, `still travelling 60ms after release (at ${backMid.toFixed(0)}px), so it animates`)
await page.waitForTimeout(700)
check(y(await panel().evaluate((el) => getComputedStyle(el).transform)) === 0, 'settled back at rest')
check(await page.locator('text=Log this brew').isVisible(), 'sheet stayed open')

console.log('\nreleased past halfway:')
box = await openSheet()
await drag(box, Math.round(height * 0.62))
await page.waitForTimeout(60)
const outMid = y(await panel().evaluate((el) => getComputedStyle(el).transform).catch(() => 'x(0)'))
check(outMid > height * 0.62 + 5, `sliding out, not gone (at ${outMid.toFixed(0)}px of ${height})`)
await page.waitForTimeout(600)
check(!(await page.locator('text=Log this brew').isVisible()), 'sheet closed')

console.log(failures === 0 ? '\nall ok' : `\n${failures} failed`)
await browser.close()
process.exit(failures === 0 ? 0 : 1)
