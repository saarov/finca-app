/**
 * Adding a photo from the share screen, to a brew saved without one.
 *
 * Saves a quick brew on the e2e account with no photo, opens its share
 * screen, and checks what someone sees there: the offer to add a photo,
 * offered only because there is none; the photo picked from the library
 * saved to the brew, not only drawn into the picture; the photo variants
 * appearing and the one in the current shape chosen; the offer gone once
 * there is a photo; and the photo on the brew's own page afterwards, read
 * back from the server rather than from this screen's memory.
 *
 * At a short viewport (390×664) as well, to see whether Share is still in
 * reach with the offer above it.
 *
 * The brew is deleted at the end through the app's own multi-select. The
 * photo it uploaded stays in storage, as a deleted brew's always has.
 * `--shots <dir>` saves the screen before and after.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { fakeRealtime, removeNewestBrews } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shotsAt = process.argv.indexOf('--shots')
const shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null
if (shots) await mkdir(shots, { recursive: true })
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 390, height: 664 } })
const page = await context.newPage()
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)
await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  localStorage.setItem('brew:startDelay', '0')
  if (!sessionStorage.getItem('cleared')) {
    localStorage.removeItem('brew:session')
    sessionStorage.setItem('cleared', '1')
  }
})

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')

// A photo to pick: a warm gradient with a cup-ish circle, drawn in the page
// so the script needs no image file of its own.
const photo = Buffer.from(
  (
    await page.evaluate(() => {
      const c = Object.assign(document.createElement('canvas'), { width: 800, height: 1000 })
      const g = c.getContext('2d')
      const grad = g.createLinearGradient(0, 0, 0, 1000)
      grad.addColorStop(0, '#c98b5a')
      grad.addColorStop(1, '#3b2416')
      g.fillStyle = grad
      g.fillRect(0, 0, 800, 1000)
      g.fillStyle = '#f4ead8'
      g.beginPath()
      g.arc(400, 560, 220, 0, Math.PI * 2)
      g.fill()
      return c.toDataURL('image/jpeg', 0.9)
    })
  ).split(',')[1],
  'base64',
)

console.log('\nA brew saved with no photo')
await page.getByRole('button', { name: /^Start/ }).first().click()
await page.waitForTimeout(1500)
await page.getByRole('button', { name: /^Stop/ }).first().click()
await page.waitForSelector('text=Log this brew', { timeout: 10000 })
await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await page.waitForSelector('text=Brew saved', { timeout: 20000 })
await page.getByRole('link', { name: 'History' }).click()
await page.waitForTimeout(1500)
const href = await page.locator('a[href^="/history/"]').first().getAttribute('href')
check(/^\/history\/[0-9a-f-]{36}$/.test(href), `saved (${href})`)

console.log('\nThe share screen')
await page.goto(`${base}${href}/share`, { waitUntil: 'networkidle' })
const offer = page.getByText('Add a photo', { exact: true })
await offer.waitFor({ timeout: 8000 }).catch(() => {})
check(await offer.isVisible(), 'a brew with no photo is offered one')
check(/saved with the brew too/.test(await page.locator('main').innerText()), 'and told it is kept with the brew')
// The picture tiles, not the Story/Card switch, which is also aria-pressed.
const tile = 'button.shrink-0[aria-pressed]'
const tiles = async () => (await page.locator(`${tile} > span:last-child`).allInnerTexts()).join(', ')
const chosenTile = async () => (await page.locator(`${tile}[aria-pressed="true"] > span:last-child`).innerText()).replace(/\s+/g, ' ')
check(!/Brew photo/.test(await tiles()), `no brew-photo picture to choose yet (${await tiles()})`)
const share = page.getByRole('button', { name: /^(Share…|Save image)$/ })
const reach = async () => (await share.boundingBox()).y + (await share.boundingBox()).height
console.log(`    Share's foot at ${Math.round(await reach())} of 664 px, with the offer above`)
if (shots) await page.screenshot({ path: `${shots}/share-offer.png` })

// The library input: the one without `capture`, which reaches existing photos.
await page.locator('input[type="file"]:not([capture])').setInputFiles({
  name: 'cup.jpg',
  mimeType: 'image/jpeg',
  buffer: photo,
})
await page.getByText('Photo saved with the brew').waitFor({ timeout: 20000 }).then(
  () => check(true, 'picking one saves it, and says so'),
  () => check(false, 'picking one saves it, and says so'),
)
await page.waitForTimeout(1500)
check(!(await offer.isVisible()), 'the offer is gone once there is a photo')
check(/Brew photo/.test(await tiles()), `the brew-photo picture is there to choose (${await tiles()})`)
const chosen = await chosenTile()
check(chosen === 'Brew photo', `and it is the one chosen (${chosen})`)
await page.getByRole('button', { name: 'Card', exact: false }).first().click()
await page.waitForTimeout(800)
const chosenCard = await chosenTile()
check(chosenCard === 'Brew photo', `the card shape starts on it too (${chosenCard})`)
check(await share.isEnabled(), 'and the picture is ready to share')
if (shots) {
  await page.getByRole('button', { name: /^Story/ }).click()
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${shots}/share-after.png` })
}

console.log('\nThe brew itself, read again')
await page.goto(`${base}${href}`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const onPage = await page.locator('img').evaluateAll((imgs) =>
  imgs.some((img) => img.src.includes('/storage/v1/object/sign/') && img.complete && img.naturalWidth > 0),
)
check(onPage, 'its page shows the photo, signed from storage')
await page.goto(`${base}${href}/share`, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
check(!(await offer.isVisible()), 'and its share screen no longer offers one')

await removeNewestBrews(page, base, 1)
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
