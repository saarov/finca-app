/**
 * Round 28: the rating is a slider, not an arc.
 *
 * The arc was pleasant to look at and awkward to use — setting a value meant
 * swinging a thumb around a curve on a form the phone was already scrolling.
 * So most of what is worth checking here is behaviour rather than looks:
 * that both ends of the scale are reachable, that the colour ramp stays nailed
 * to the track rather than sliding about with the value, and that an unrated
 * brew still looks unrated rather than looking like a 1.
 *
 * This one edits an existing brew rather than creating one, so it puts the
 * original rating back at the end instead of deleting anything.
 *
 * Standalone like the rest: own env, own browser. Shots land in .shots/round28.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'

const ROOT = '/path/to/finca'
const env = await readFile(`${ROOT}/.e2e.local`, 'utf8')
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const BASE = process.argv[2] || 'http://localhost:5173'
const SHOTS = `${ROOT}/.shots/round28`
await mkdir(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

/**
 * The slider's parts, by walking the structure rather than by class name.
 *
 * The padded wrapper holds the track, the thumb and the scale row; the track
 * holds the fixed colour ramp and the cover that hides the unfilled remainder.
 * A thumb is absent entirely when nothing is rated, which is the difference
 * between "unrated" and "rated 1" and so is worth reading directly.
 */
const parts = (page) =>
  page.evaluate(() => {
    const slider = document.querySelector('div[role="slider"]')
    if (!slider) return null
    const pad = slider.firstElementChild
    const track = pad.firstElementChild
    const [ramp, cover] = track.children
    const thumb = pad.querySelector(':scope > span')
    const box = (el) => {
      const r = el.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    }
    return {
      pad: box(pad),
      value: slider.getAttribute('aria-valuenow'),
      valueText: slider.getAttribute('aria-valuetext'),
      svgs: slider.querySelectorAll('svg').length,
      track: box(track),
      ramp: box(ramp),
      coverWidth: cover.style.width,
      thumb: thumb ? box(thumb) : null,
      thumbColour: thumb ? getComputedStyle(thumb).borderTopColor : null,
      readout: slider.parentElement.lastElementChild.innerText.replace(/\n+/g, ' '),
    }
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

// The newest brew, whatever it is. Its rating goes back the way it was found.
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const href = await page.locator('a[href^="/history/"]').first().getAttribute('href')
if (!href) {
  console.log('  (no brews on this account — nothing to rate, skipping)')
  await browser.close()
  process.exit(0)
}
await page.goto(`${BASE}${href}/edit`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const slider = page.locator('div[role="slider"]')
await slider.scrollIntoViewIfNeeded()
await page.waitForTimeout(400)

const original = (await parts(page)).value
console.log(`  editing ${href}, rating was ${original ?? 'unset'}`)

/* -------------------------------------------------------------------------- */
console.log('\nthe arc is gone:')

const first = await parts(page)
check(first !== null, 'the Overall field is a slider')
check(first.svgs === 0, `no arc left inside it (${first.svgs} svg)`)
check(
  first.track.w > first.track.h * 8,
  `the track is a straight run, not a curve (${first.track.w}x${first.track.h})`,
)

/* -------------------------------------------------------------------------- */
console.log('\nunrated does not look like a 1:')

// Clear whatever the brew came with, so the empty state is the one on screen.
await slider.press('Backspace')
await page.waitForTimeout(400)
const empty = await parts(page)
check(empty.value === null, 'no value is reported when nothing is rated')
check(empty.thumb === null, 'no thumb is drawn — an empty track alone would read as a 1')
check(/Drag to rate/.test(empty.readout), `the readout invites a drag (${empty.readout})`)
check(
  !/—/.test(empty.readout),
  'no em-dash standing in for the numeral, which read as a stray rule',
)
check(
  !(await page.getByRole('button', { name: 'Clear' }).isVisible()),
  'nothing to clear, so no Clear',
)
await shot(page, 'edit-unrated')

/* -------------------------------------------------------------------------- */
console.log('\nboth ends of the scale are reachable:')

const box = await slider.boundingBox()
const dragTo = async (t) => {
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * t, box.y + box.height / 2, { steps: 15 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  return parts(page)
}

const low = await dragTo(0)
check(low.value === '1', `pulled all the way left lands on 1 (${low.value})`)
check(low.thumb !== null, 'and still draws a thumb, so a 1 does not read as unrated')
check(
  Math.abs(low.thumb.x + low.thumb.w / 2 - low.track.x) <= 1,
  'centred on the start of the track',
)

const high = await dragTo(1)
check(high.value === '10', `pushed all the way right lands on 10 (${high.value})`)
// Centred on the end, not tucked inside it: a slider whose thumb stops short
// of its own extreme reads as though there were more scale left. The half it
// hangs over the end is what the wrapper's padding is reserved for, so it
// still costs the field nothing.
const centre = high.thumb.x + high.thumb.w / 2
check(
  Math.abs(centre - (high.track.x + high.track.w)) <= 1,
  `the thumb centres on the end of the track (centre ${centre}, end ${high.track.x + high.track.w})`,
)
check(
  high.thumb.x + high.thumb.w <= high.pad.x + high.pad.w + 1,
  'and hangs over it into reserved padding rather than out of the field',
)

/* -------------------------------------------------------------------------- */
console.log('\nthe thumb sticks to the finger:')

/**
 * The thing a slider is not allowed to do is lag.
 *
 * This shipped broken once and no assertion here noticed, because every check
 * was on the value rather than on the motion: `transition: width none` is not
 * valid CSS, assigning an invalid value to an inline style is a no-op rather
 * than a reset, so the element kept the previous render's 260ms ease and spent
 * the whole drag gliding towards the finger. The values were all correct the
 * entire time. It took a screen recording off a phone to see it.
 *
 * So: press, jump a long way in a single move, give it one frame, and ask where
 * the thumb actually is. Following, it is under the pointer. Eased over 260ms,
 * one frame in, it has barely left.
 */
const lag = await (async () => {
  const y = box.y + box.height / 2
  const from = box.x + box.width * 0.15
  const to = box.x + box.width * 0.85
  await page.mouse.move(from, y)
  await page.mouse.down()
  await page.mouse.move(to, y)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const p = await parts(page)
  await page.mouse.up()
  await page.waitForTimeout(400)
  return { centre: p.thumb.x + p.thumb.w / 2, pointer: to, travel: to - from }
})()
check(
  Math.abs(lag.centre - lag.pointer) < 12,
  `one frame after a ${Math.round(lag.travel)}px jump the thumb is on the pointer, not easing after it (off by ${Math.round(lag.centre - lag.pointer)}px)`,
)

/* -------------------------------------------------------------------------- */
console.log('\nthe scale is marked, and the marks line up with it:')

const marks = await page.evaluate(() => {
  const slider = document.querySelector('div[role="slider"]')
  const pad = slider.firstElementChild
  const row = [...pad.children].find((el) => el.className.includes('relative') && el !== pad.firstElementChild)
  if (!row) return null
  return [...row.children].map((el) => {
    const r = el.getBoundingClientRect()
    return { centre: r.x + r.width / 2, h: Math.round(r.height), lit: getComputedStyle(el).backgroundColor }
  })
})
check(marks !== null && marks.length === 10, `ten marks, one per stop (${marks?.length})`)
if (marks) {
  // Each mark must sit where the thumb lands on it, not on a tenth of the row.
  const worst = Math.max(
    ...marks.map((m, i) => {
      const want = high.track.x + (i / 9) * high.track.w
      return Math.abs(m.centre - want)
    }),
  )
  check(worst <= 1.5, `every mark sits under the value it names (worst ${worst.toFixed(1)}px)`)
  check(marks[0].h > marks[1].h, 'the ends are taller than the steps between them')
}

/* -------------------------------------------------------------------------- */
console.log('\nthe colour ramp is fixed to the track, not to the value:')

const two = await dragTo(0.1)
const nine = await dragTo(0.9)
check(
  JSON.stringify(two.ramp) === JSON.stringify(nine.ramp),
  `the ramp does not move between ${two.value} and ${nine.value} (${JSON.stringify(two.ramp)} vs ${JSON.stringify(nine.ramp)})`,
)
check(
  two.coverWidth !== nine.coverWidth,
  `only the cover over it changes (${two.coverWidth} → ${nine.coverWidth})`,
)
check(
  two.thumbColour !== nine.thumbColour,
  `the thumb takes the colour under it (${two.thumbColour} → ${nine.thumbColour})`,
)

/* -------------------------------------------------------------------------- */
console.log('\nthe readout is struck, not swapped:')

/**
 * Keyed elements, so the animation has to restart rather than only run once on
 * mount. The numeral moves on every step and the word only when the band it
 * names changes — asking the browser what is actually running is the only way
 * to tell those two apart, since both look identical in a still.
 */
const running = async () =>
  page.evaluate(() =>
    document.getAnimations().map((a) => a.animationName ?? '').filter(Boolean),
  )

await slider.press('Home') // 1, Poor
await page.waitForTimeout(400)
await slider.press('ArrowRight') // 2, still Poor
const withinBand = await running()
check(withinBand.includes('rating-step'), 'the numeral restarts on a step inside the band')
check(!withinBand.includes('rating-word'), 'and the word, saying the same thing, stays put')

await page.waitForTimeout(400)
await slider.press('ArrowRight') // 3, now Fair
const acrossBand = await running()
check(acrossBand.includes('rating-word'), 'the word moves when the band under it changes')

/* -------------------------------------------------------------------------- */
console.log('\nit answers a keyboard:')

await slider.press('End')
await page.waitForTimeout(300)
check((await parts(page)).value === '10', 'End goes to the top')
await slider.press('Home')
await page.waitForTimeout(300)
check((await parts(page)).value === '1', 'Home goes to the bottom')
await slider.press('ArrowRight')
await page.waitForTimeout(300)
check((await parts(page)).value === '2', 'ArrowRight steps up one')

/* -------------------------------------------------------------------------- */
console.log('\na saved rating reads the same everywhere:')

await dragTo(0.9)
const saved = await parts(page)
check(/Excellent|Very good/.test(saved.readout), `the word matches the number (${saved.readout})`)
await shot(page, 'edit-rated')

await page.getByRole('button', { name: 'Save changes' }).click()
await page.waitForURL(`**${href}`, { timeout: 15000 })
await page.waitForTimeout(900)

// The detail screen: the same slider, with nothing to drag.
const detail = await page.evaluate(() => {
  const el = [...document.querySelectorAll('div[aria-label]')].find((d) =>
    /of 10,/.test(d.getAttribute('aria-label')),
  )
  return el ? { label: el.getAttribute('aria-label'), text: el.innerText.replace(/\n+/g, ' ') } : null
})
check(detail !== null, 'the brew page shows the rating')
check(
  detail && detail.label.startsWith(`${saved.value} of 10`),
  `and shows the value that was saved (${detail?.label})`,
)
check(
  detail && new RegExp(`\\b${saved.value}\\b`).test(detail.text),
  `with the numeral visible, not only in the label (${detail?.text})`,
)
check(
  (await page.locator('div[role="slider"]').count()) === 0,
  'and nothing draggable, because there is nothing to set here',
)
await shot(page, 'detail')

// The History row: a compact badge, not a slider.
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const badge = await page.evaluate(() => {
  const el = [...document.querySelectorAll('span[aria-label]')].find((s) =>
    /of 10,/.test(s.getAttribute('aria-label')),
  )
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { label: el.getAttribute('aria-label'), text: el.innerText, w: Math.round(r.width) }
})
check(badge !== null, 'the History row carries a score')
check(badge && badge.text === saved.value, `showing the number plainly (${badge?.text})`)
check(badge && badge.w < 80, `and staying small enough for a dense row (${badge?.w}px)`)
await shot(page, 'history')

/* -------------------------------------------------------------------------- */
// Put the brew back the way it was found.
await page.goto(`${BASE}${href}/edit`, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
const restore = page.locator('div[role="slider"]')
await restore.scrollIntoViewIfNeeded()
await restore.press('Backspace')
if (original !== null) {
  await restore.press('Home')
  for (let i = 1; i < Number(original); i++) await restore.press('ArrowRight')
}
await page.waitForTimeout(300)
const back = (await parts(page)).value
await page.getByRole('button', { name: 'Save changes' }).click()
await page.waitForURL(`**${href}`, { timeout: 15000 })
console.log(`\n  restored rating to ${back ?? 'unset'}`)

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall good')
process.exit(failures ? 1 : 0)
