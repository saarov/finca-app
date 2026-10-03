/**
 * Round 42: what Claude working looks like — the orb from thinking-orbs, in a
 * pill with the suggester's status line and at the edge of the label reader's
 * card, and the glow from border-beam round whatever is read (and, softer,
 * round the new-bag card to invite a scan).
 *
 * Neither request is allowed to reach Claude. Both Edge Function calls are
 * held open for as long as the test needs the working state on screen, then
 * the browser closes under them, so the run costs nothing against the daily
 * allowance and leaves nothing behind.
 *
 * `--shots <dir>` saves each working state, light and dark.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'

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

for (const theme of ['light', 'dark']) {
  console.log(`\n${theme[0].toUpperCase()}${theme.slice(1)}`)
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'] })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await page.addInitScript((t) => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.setItem('brew:theme', t)
  }, theme)

  // Held, never answered.
  const held = { suggest: 0, scan: 0 }
  await page.route('**/functions/v1/suggest-brew', () => void held.suggest++)
  await page.route('**/functions/v1/scan-bag', () => void held.scan++)
  const orbChunk = []
  page.on('request', (r) => /thinking-orbs|index\.es/.test(r.url()) && orbChunk.push(r.url()))

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')
  if (theme === 'light') {
    check(orbChunk.length === 0, `the Brew tab does not fetch the orb (${orbChunk.length} requests)`)
  }

  // The recipe suggester.
  await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
  const sheet = page.getByRole('dialog')
  await sheet.locator('textarea').fill('A washed Ethiopian, light roast, floral.')
  await sheet.getByRole('button', { name: /Suggest a recipe/ }).click()
  const status = sheet.getByRole('status')
  await status.waitFor({ timeout: 5000 })
  const orb = status.locator('canvas')
  await orb.waitFor({ timeout: 5000 })
  const box = await orb.boundingBox()
  check(held.suggest === 1, 'the suggester is working (its request is held open)')
  check(box && Math.round(box.width) === 32 && Math.round(box.height) === 32, `the orb turns in the status pill, 32 px (${box?.width}×${box?.height})`)
  const pill = await status.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { radius: parseFloat(cs.borderTopLeftRadius), height: el.getBoundingClientRect().height, bg: cs.backgroundColor }
  })
  check(pill.radius >= pill.height / 2 - 1 && pill.bg !== 'rgba(0, 0, 0, 0)', `held in a pill of its own (${Math.round(pill.height)} px tall, ${pill.bg})`)
  check((await orb.getAttribute('aria-hidden')) === 'true', 'out of the way of a screen reader, which hears the words instead')
  const painted = await orb.evaluate((c) => {
    const ctx = c.getContext('2d')
    const data = ctx.getImageData(0, 0, c.width, c.height).data
    let lit = 0, r = 0, g = 0, b = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 120) {
        lit++
        r += data[i]
        g += data[i + 1]
        b += data[i + 2]
      }
    }
    return { lit, r: r / lit, g: g / lit, b: b / lit }
  })
  check(painted.lit > 10, `and it is drawing (${painted.lit} pixels lit)`)
  check(painted.r > painted.b + 30, `in the copper, not the library's grey (rgb ${painted.r | 0}, ${painted.g | 0}, ${painted.b | 0})`)
  check((await status.innerText()).trim().length > 0, `with the words still beside it ("${(await status.innerText()).trim()}")`)
  const field = sheet.locator('textarea')
  const beam = sheet.locator('[data-beam][data-active]')
  await beam.first().waitFor({ timeout: 5000 })
  const beamBox = await beam.first().boundingBox()
  const fieldBox = await field.boundingBox()
  check(
    (await beam.count()) === 1 &&
      beamBox && fieldBox &&
      Math.abs(beamBox.x - fieldBox.x) < 2 && Math.abs(beamBox.width - fieldBox.width) < 2 &&
      Math.abs(beamBox.height - fieldBox.height) < 2,
    'one beam, round the words it is reading and nothing else',
  )
  check(
    await field.evaluate((el) => el === document.elementFromPoint(el.getBoundingClientRect().x + 30, el.getBoundingClientRect().y + 30)),
    'laid over the box without taking its taps',
  )
  if (shots) {
    await status.scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    await status.screenshot({ path: `${shots}/suggest-${theme}.png` })
    await field.scrollIntoViewIfNeeded()
    await page.waitForTimeout(900)
    const f = await field.boundingBox()
    await page.screenshot({ path: `${shots}/suggest-beam-${theme}.png`, clip: { x: 0, y: f.y - 28, width: 393, height: f.height + 56 } })
  }

  // The label reader, on a new bag.
  // Same context, so same session and the same seeded storage.
  const scanPage = await page.context().newPage()
  await scanPage.route('**/functions/v1/scan-bag', () => void held.scan++)
  await scanPage.goto(`${base}/beans/new`, { waitUntil: 'networkidle' })
  const invite = scanPage.locator('[data-beam][data-active]')
  await invite.first().waitFor({ timeout: 5000 })
  const inviteStrength = await invite.first().evaluate((el) => getComputedStyle(el).getPropertyValue('--beam-strength').trim())
  check(Number(inviteStrength) > 0 && Number(inviteStrength) < 1, `the empty new-bag card glows softly to invite a scan (strength ${inviteStrength})`)
  await scanPage.locator('input[type="file"]:not([capture])').first().setInputFiles('public/icon-512.png')
  const title = scanPage.getByText('Reading the label').first()
  await title.waitFor({ timeout: 5000 })
  const cardOrb = scanPage.locator('canvas').first()
  await cardOrb.waitFor({ timeout: 5000 })
  check(held.scan >= 1, 'the label reader is working on a new bag')
  const cardBox = await cardOrb.boundingBox()
  const photoBox = await scanPage.getByAltText('The bag').boundingBox()
  const titleBox = await title.boundingBox()
  check(
    cardBox && photoBox && titleBox && Math.round(cardBox.width) === 32 &&
      cardBox.x > titleBox.x + titleBox.width - 1 && cardBox.x > photoBox.x + photoBox.width,
    `the orb turns at the card's edge, clear of the photo and the words (32 px at x ${cardBox?.x | 0})`,
  )
  check(cardBox && cardBox.height <= photoBox.height, 'and the card keeps its height')
  const cardBeam = scanPage.locator('[data-beam][data-active]')
  await cardBeam.first().waitFor({ timeout: 5000 })
  await scanPage.waitForTimeout(400)
  const readingStrength = await cardBeam.first().evaluate((el) => getComputedStyle(el).getPropertyValue('--beam-strength').trim())
  check((await cardBeam.count()) === 1 && Number(readingStrength) === 1, `and the glow goes to full strength while it reads (${readingStrength})`)
  if (shots) {
    await scanPage.waitForTimeout(900)
    const card = await cardBeam.first().boundingBox()
    await scanPage.screenshot({ path: `${shots}/scan-${theme}.png`, clip: { x: 0, y: card.y - 24, width: 393, height: card.height + 48 } })
  }
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
