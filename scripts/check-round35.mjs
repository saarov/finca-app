/**
 * Round 35: the photograph, given back.
 *
 * Both share formats were drawn to be read, and both had gone too far with it.
 * The story set its numbers so large, over a scrim so dark, that the lower half
 * of the frame was a black rectangle with white writing on it and the coffee
 * somebody photographed was gone. The card was a sheet of opaque paper laid on
 * top of the photograph, which meant the photograph was a border.
 *
 * So the story's type came down about a tenth and its scrim stops well short of
 * black, and the card's paper is thin enough to see through when there is
 * something behind it. Neither may cost legibility, and the card with no
 * background is not to move at all.
 *
 * Three of the four things measured here need a photograph to mean anything, so
 * this runs against the demo account, which owns the real photographed bags.
 * The last one brews, and that is done in the e2e account, which is the one
 * scripts are allowed to write to.
 *
 *   node scripts/check-round35.mjs [base]
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const base = process.argv[2] ?? 'http://localhost:5173'

async function credentials(file) {
  const raw = await readFile(new URL(`../${file}`, import.meta.url), 'utf8')
  const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
  return { email: get('E2E_EMAIL'), password: get('E2E_PASSWORD') }
}

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()

async function signedIn(file) {
  const { email, password } = await credentials(file)
  const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
  page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
  await page.addInitScript(() => localStorage.setItem('finca:installHintSeen', '1'))
  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForSelector('text=Target time')
  }
  return page
}

/** Choose a format and a variant, and wait for the full-size picture. */
async function pick(page, format, label) {
  await page.getByRole('button', { name: new RegExp(`^${format}`) }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: label, exact: true }).click()
  await page.waitForTimeout(1800)
}

/**
 * Read the previewed picture back as pixels.
 *
 * Everything below is measured on the picture itself rather than on the page,
 * because the picture is the deliverable: what the preview element is doing
 * with it says nothing about what lands in somebody's camera roll.
 */
const measure = (page, fn, arg) =>
  page.evaluate(
    async ([source, arg]) => {
      const img = document.querySelector('img[alt="The picture that will be shared"]')
      const bitmap = await createImageBitmap(await (await fetch(img.src)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      return new Function('return ' + source)()(ctx, canvas, arg)
    },
    [fn.toString(), arg ?? null],
  )

/** Where the writing is: the first and last rows with any ink in them. */
function inkedRows(ctx, canvas, from) {
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let top = null
  let bottom = null
  for (let y = from; y < canvas.height; y += 1) {
    let inked = 0
    for (let x = 0; x < canvas.width; x += 4) {
      if (data[(y * canvas.width + x) * 4 + 3] > 40) inked += 1
    }
    if (inked > 2) {
      if (top === null) top = y
      bottom = y
    }
  }
  return { top, bottom, height: canvas.height }
}

/**
 * How much a patch of the picture varies.
 *
 * A photograph varies; a flat wash of scrim or paper does not. Standard
 * deviation of luma over a patch with no writing in it is therefore the
 * question "is the photograph still there" asked in a number.
 */
function spread(ctx, _canvas, box) {
  const { data } = ctx.getImageData(box.x, box.y, box.w, box.h)
  const lumas = []
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue
    lumas.push((0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255)
  }
  const mean = lumas.reduce((a, b) => a + b, 0) / lumas.length
  const variance = lumas.reduce((a, b) => a + (b - mean) ** 2, 0) / lumas.length
  return { mean, sd: Math.sqrt(variance), n: lumas.length }
}

/**
 * The extent of the stage bar, in the card's own two seg colours.
 *
 * Measured along the single busiest row and only in runs of twenty pixels or
 * more. The card's drop shadow fades through the seg colours on its way to
 * white, so a plain colour match finds a few pixels of shadow either side of
 * the card and reports a bar wider than the one that is drawn.
 */
function stageBar(ctx, canvas) {
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const isSeg = (i) => {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]]
    if (a < 200) return false
    return (
      (Math.abs(r - 232) < 4 && Math.abs(g - 224) < 4 && Math.abs(b - 211) < 4) ||
      (Math.abs(r - 240) < 4 && Math.abs(g - 234) < 4 && Math.abs(b - 224) < 4)
    )
  }

  const runsIn = (y) => {
    const runs = []
    let from = null
    for (let x = 0; x <= canvas.width; x += 1) {
      const on = x < canvas.width && isSeg((y * canvas.width + x) * 4)
      if (on && from === null) from = x
      if (!on && from !== null) {
        if (x - from >= 20) runs.push([from, x - 1])
        from = null
      }
    }
    return runs
  }

  let best = { y: -1, runs: [], width: 0 }
  for (let y = 0; y < canvas.height; y += 1) {
    const runs = runsIn(y)
    const width = runs.reduce((a, [f, t]) => a + (t - f), 0)
    if (width > best.width) best = { y, runs, width }
  }
  if (best.runs.length === 0) return { n: 0, minX: null, maxX: null, segments: 0 }
  return {
    n: best.width,
    minX: best.runs[0][0],
    maxX: best.runs[best.runs.length - 1][1],
    segments: best.runs.length,
  }
}

/* ------------------------------------------------------- the demo account */

const demo = await signedIn('.test.local')
await demo.goto(`${base}/history`, { waitUntil: 'networkidle' })
await demo.waitForTimeout(1200)

// The first brew that has both photographs, since three of these four
// measurements are about what a photograph does behind the drawing.
const ids = await demo.evaluate(() =>
  [...new Set(
    [...document.querySelectorAll('a[href^="/history/"]')].map((a) => a.getAttribute('href').split('/')[2]),
  )].filter((v) => v && v.length > 20),
)

let photographed = null
for (const id of ids) {
  await demo.goto(`${base}/history/${id}/share`, { waitUntil: 'networkidle' })
  await demo.waitForTimeout(1000)
  const labels = await demo.evaluate(() =>
    [...document.querySelectorAll('button[aria-pressed]')].map((b) => b.textContent.trim()),
  )
  if (labels.some((l) => l.startsWith('Brew photo'))) {
    photographed = id
    break
  }
}

console.log('\nthe story asks for less of the frame:')
if (!photographed) {
  check(false, 'the demo account has a brew with a photograph on it')
} else {
  await pick(demo, 'Story', 'Light story')
  const rows = await measure(demo, inkedRows, 500)
  const share = (rows.bottom - rows.top) / rows.height
  // The writing used to run from just under half way to the foot of the safe
  // area. A tenth off every size, and the block is built upwards from a fixed
  // bottom edge, so all of what it gives back is photograph at the top of it.
  check(share < 0.38, `the block of writing is ${(share * 100).toFixed(1)}% of the frame, under 38%`)
  check(rows.top > 830, `and starts ${rows.top}px down, clear of the middle`)

  console.log('\nand the photograph is still there behind it:')
  await pick(demo, 'Story', 'Brew photo')
  // The left gutter, alongside the numbers: no writing reaches it, so whatever
  // varies there is the photograph coming through the scrim.
  const gutter = await measure(demo, spread, { x: 8, y: 1250, w: 68, h: 420 })
  check(gutter.sd > 0.02, `the scrim still shows it (spread ${gutter.sd.toFixed(3)})`)
  check(gutter.mean > 0.05, `and has not gone to black (mean ${gutter.mean.toFixed(3)})`)

  console.log('\nthe card is paper you can see through:')
  await pick(demo, 'Card', 'Brew photo')
  // The band under the notes and above the mark, which no card ever writes in.
  const through = await measure(demo, spread, { x: 200, y: 1020, w: 700, h: 60 })
  check(through.sd > 0.015, `the photograph reads through the paper (spread ${through.sd.toFixed(3)})`)
  check(through.mean > 0.6, `and the paper is still paper under the ink (mean ${through.mean.toFixed(3)})`)

  console.log('\nthe card with no background is exactly as it was:')
  await pick(demo, 'Card', 'No background')
  const flat = await measure(demo, spread, { x: 200, y: 1020, w: 700, h: 60 })
  check(flat.sd < 0.005, `its paper is flat, with nothing behind it (spread ${flat.sd.toFixed(3)})`)
  check(
    flat.mean > 0.98,
    `and the same paper it has always been (mean ${flat.mean.toFixed(3)})`,
  )
}
await demo.close()

/* -------------------------------------------------------- the e2e account */

console.log('\nthe stage bar cannot run off the side of the card:')
const e2e = await signedIn('.e2e.local')
await e2e.evaluate(() => localStorage.removeItem('brew:session'))
await e2e.goto(base, { waitUntil: 'networkidle' })
await e2e.waitForSelector('text=Target time')

// Stages on and counted, or the row saves without the times the bar divides.
for (const name of ['Staged pours', 'Count the stages against the clock']) {
  const sw = e2e.getByRole('switch', { name })
  if ((await sw.count()) && (await sw.first().getAttribute('aria-checked')) !== 'true') {
    await sw.first().click()
    await e2e.waitForTimeout(500)
  }
}

// A 35s plan, stopped at 22, which is the shape that used to break it: the
// stage times saved with a brew are the plan, not a record of what was
// reached, so a brew ended before its last pour keeps a stage timed after the
// clock stopped. The bar divides the elapsed time between them, and a stage
// starting after the end takes more than the whole width.
const target = e2e.getByLabel('Minutes and seconds')
await target.fill('0:35')
await target.blur()
await e2e.waitForTimeout(400)
await e2e.getByRole('button', { name: 'Start' }).click()
await e2e.waitForTimeout(22_000)
await e2e.getByRole('button', { name: 'Stop' }).click()
await e2e.waitForSelector('text=Log this brew')
await e2e.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await e2e.waitForTimeout(1800)
await e2e.getByRole('button', { name: /Share this brew/ }).click()
await e2e.waitForSelector('text=9:16')
await pick(e2e, 'Card', 'No background')

const bar = await measure(e2e, stageBar)
check(bar.segments > 1, `a brew stopped mid-plan still draws the bar (${bar.segments} stages)`)
// 156 and 924 are the card's own gutters: inset 96, padding 60.
check(
  bar.minX >= 156 && bar.maxX <= 924,
  `and it stays between the card's gutters (${bar.minX}–${bar.maxX}, gutters 156–924)`,
)

await removeNewestBrews(e2e, base, 1)
await e2e.close()
await browser.close()

console.log(failures ? `\n${failures} failed` : '\nall good')
process.exit(failures ? 1 : 0)
