/**
 * Round 29: the tasting notes.
 *
 * Three complaints, pulling against each other — the section was overwhelming
 * and repetitive, it could not say what a coffee actually tasted of, and the
 * only way to add a word it did not know was to write prose in a box nothing
 * reads back. So the vocabulary roughly tripled while the section got shorter,
 * which only works because one family is on screen at a time.
 *
 * The colour checks are the ones worth having. Sixteen hues were drawn by eye
 * and six of them were a comfortable-looking shade too light for 13px text on
 * bone — measured here so that stays fixed.
 *
 * Standalone like the rest: own env, own browser. Shots land in .shots/round29.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const ROOT = '/path/to/finca'
const env = await readFile(`${ROOT}/.e2e.local`, 'utf8')
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const BASE = process.argv[2] || 'http://localhost:5173'
const SHOTS = `${ROOT}/.shots/round29`
await mkdir(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

/**
 * The measured contrast of every note chip actually on screen, in both states.
 *
 * Two traps here, both of which this check fell into first time round.
 *
 * `color-mix` computes to `oklab(...)`, not `rgb(...)`. Anything that parses
 * the computed string with an rgb-shaped regex reads the oklab coordinates as
 * colour channels and reports confident nonsense — it claimed a floor of 2.48
 * where the truth was 3.68. So the colours are painted onto a canvas and the
 * pixels read back, which is the only answer that cannot be misparsed.
 *
 * And the thing to measure is the chip, not the palette. Checking each hue
 * against `--surface` is right for a chosen chip, whose label is painted in
 * `--surface` — but an unchosen one sits on a wash of its own colour, and that
 * wash is most of the contrast gone. Reading `getComputedStyle` off the real
 * buttons is what keeps the two states honest.
 */
const chipContrast = (page) =>
  page.evaluate(() => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 1
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    const px = (css) => {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 1, 1)
      ctx.fillStyle = css
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      return [d[0], d[1], d[2]]
    }
    const lum = (p) =>
      p
        .map((v) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        })
        .reduce((a, v, i) => a + [0.2126, 0.7152, 0.0722][i] * v, 0)
    const ratio = (a, b) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
      return (x + 0.05) / (y + 0.05)
    }
    return [...document.querySelectorAll('button[aria-pressed], button[aria-label^="Remove "]')]
      .filter((b) => b.className.includes('rounded-full') && b.textContent.trim())
      .map((b) => {
        const s = getComputedStyle(b)
        return {
          note: b.textContent.trim(),
          chosen: b.getAttribute('aria-pressed') === 'true' || b.hasAttribute('aria-label'),
          ratio: +ratio(px(s.color), px(s.backgroundColor)).toFixed(2),
        }
      })
  })

/** The picker's family row: what it can show, and what it is hiding. */
const rail = (page) =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('div')].find(
      (d) => d.className.includes('overflow-x-auto') && /^Fruit/.test(d.textContent),
    )
    if (!el) return null
    return {
      scroll: el.scrollWidth,
      client: el.clientWidth,
      mask: el.style.maskImage || getComputedStyle(el).maskImage,
      families: [...el.querySelectorAll('button')].map((b) => b.textContent.trim()),
    }
  })

const openLogSheet = async (page) => {
  await page.evaluate(() => localStorage.removeItem('brew:session'))
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'Stop' }).click()
  await page.waitForSelector('text=Log this brew')
  await page.waitForTimeout(900)
}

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
console.log('every note chip is readable, in both states and both themes:')

for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => localStorage.setItem('brew:theme', t), theme)
  await openLogSheet(page)
  // Choose one so the solid state is on screen to be measured too.
  await page.getByRole('button', { name: 'Blackcurrant', exact: true }).click()
  await page.waitForTimeout(400)

  const seen = []
  for (const fam of ['Fruit', 'Citrus', 'Floral', 'Sweet', 'Nutty', 'Spice', 'Body']) {
    await page.getByRole('button', { name: new RegExp('^' + fam) }).first().click()
    await page.waitForTimeout(220)
    seen.push(...(await chipContrast(page)))
  }
  const chosen = seen.filter((c) => c.chosen)
  const offered = seen.filter((c) => !c.chosen)
  for (const [label, set] of [['on the brew', chosen], ['on offer', offered]]) {
    const under = set.filter((c) => c.ratio < 4.5)
    const floor = Math.min(...set.map((c) => c.ratio))
    check(
      set.length > 0 && under.length === 0,
      `${theme}, ${label}: ${set.length} chips, none under 4.5:1 (floor ${floor})${
        under.length ? ` — ${under.slice(0, 4).map((c) => `${c.note} ${c.ratio}`).join(', ')}` : ''
      }`,
    )
  }
}
await page.evaluate(() => localStorage.setItem('brew:theme', 'light'))

/* -------------------------------------------------------------------------- */
console.log('\nonly one family is on screen at a time:')

await openLogSheet(page)
const bar = await rail(page)
check(bar !== null, 'there is a family row')
check(bar && bar.families.length === 7, `seven families in it (${bar?.families.length})`)

// The point of the whole redesign: the section is shorter than the vocabulary.
const onScreen = await page.evaluate(
  () => document.querySelectorAll('[aria-pressed][class*="rounded-full"]').length,
)
check(
  onScreen < 30,
  `well under thirty chips drawn at once, from a vocabulary of about seventy (${onScreen})`,
)

// It overflows on a phone, which is exactly why it must not look like it ends.
if (bar && bar.scroll > bar.client + 1) {
  check(
    /transparent/.test(bar.mask),
    `the row runs past the screen (${bar.scroll}px in ${bar.client}px) and fades to say so`,
  )
} else {
  check(!/transparent/.test(bar.mask), 'the row fits, and is not faded as though it did not')
}

/* -------------------------------------------------------------------------- */
console.log('\nchips carry their colour before they are chosen:')

const chipColour = (name) =>
  page.evaluate((n) => {
    const el = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === n)
    if (!el) return null
    const s = getComputedStyle(el)
    return { colour: s.color, border: s.borderTopColor, background: s.backgroundColor }
  }, name)

const currant = await chipColour('Blackcurrant')
const lemonFamily = await page.getByRole('button', { name: /^Citrus/ }).first()
check(currant !== null, 'Blackcurrant is on offer')
await lemonFamily.click()
await page.waitForTimeout(400)
const lemon = await chipColour('Lemon')
check(lemon !== null, 'switching family swaps the chips rather than adding to them')
check(
  currant && lemon && currant.colour !== lemon.colour,
  `and a blackcurrant is not the colour of a lemon (${currant?.colour} vs ${lemon?.colour})`,
)

// The old chips were all one beige until selected, which put the information
// in the half nobody has to read.
check(
  currant && currant.colour !== currant.background,
  'an unselected chip is already tinted, not waiting to be picked to say anything',
)
await shot(page, 'picker')

/* -------------------------------------------------------------------------- */
console.log('\na chosen note arrives rather than appears:')

/**
 * Both halves of this are easy to get wrong in ways a still cannot show.
 *
 * The row of chosen notes has to make room rather than be given it — the first
 * note, and every one that wraps onto a new line, moves the whole rest of the
 * form. `Collapse` cannot do the second of those: once open it is `1fr`, which
 * re-resolves to the new content height without any property changing, so
 * nothing transitions. Hence a measured height, and hence a check that samples
 * it mid-flight rather than trusting that a transition was declared.
 */
const trayHeight = () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('div.overflow-hidden')].find((d) =>
      d.style.transition.startsWith('height'),
    )
    return el ? +getComputedStyle(el).height.replace('px', '') : null
  })
const chipMotion = (name) =>
  page.evaluate((n) => {
    const el = [...document.querySelectorAll('button[aria-label]')].find(
      (b) => b.getAttribute('aria-label') === `Remove ${n}`,
    )
    if (!el) return null
    const s = getComputedStyle(el)
    return { opacity: +s.opacity, transform: s.transform }
  }, name)

await page.getByRole('button', { name: /^Fruit/ }).first().click()
await page.waitForTimeout(400)
check((await trayHeight()) === 0, 'with nothing chosen the row takes no space at all')

await page.getByRole('button', { name: 'Blackcurrant', exact: true }).click()
const flight = []
for (let i = 0; i < 6; i++) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
  flight.push({ h: await trayHeight(), chip: await chipMotion('Blackcurrant') })
}
await page.waitForTimeout(600)
const settled = { h: await trayHeight(), chip: await chipMotion('Blackcurrant') }

const midChip = flight[2]?.chip
check(
  midChip !== null && midChip.opacity > 0 && midChip.opacity < 1,
  `the chip fades in rather than being there (opacity ${midChip?.opacity?.toFixed(3)} mid-flight)`,
)
check(
  midChip !== null && midChip.transform !== 'none',
  `and rises into place from the list below it (${midChip?.transform})`,
)
check(settled.chip.transform === 'none' && settled.chip.opacity === 1, 'and settles at rest')
check(
  flight[0].h < settled.h && flight[5].h < settled.h && settled.h > 0,
  `the row grows into its height rather than snapping to it (${flight[0].h} → ${flight[5].h} → ${settled.h})`,
)

// The case `Collapse` cannot do: already open, and gaining a wrapped row.
let wrapped = null
for (const n of ['Blueberry', 'Blackberry', 'Raspberry', 'Strawberry']) {
  const before = await trayHeight()
  await page.getByRole('button', { name: n, exact: true }).click()
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)))
  const during = await trayHeight()
  await page.waitForTimeout(500)
  const after = await trayHeight()
  if (after > before + 8) wrapped = { before, during, after }
}
check(wrapped !== null, 'choosing enough notes eventually wraps onto a second line')
check(
  wrapped !== null && wrapped.during < wrapped.after,
  `and that row is grown into too, not jumped to (${wrapped?.before} → ${wrapped?.during} → ${wrapped?.after})`,
)
await shot(page, 'chosen')

/* -------------------------------------------------------------------------- */
console.log('\na word of your own becomes a note:')

const input = page.getByLabel('Add a tasting note')
await input.fill('choc')
await page.waitForTimeout(400)
const matched = await page.getByRole('button', { name: 'Dark chocolate' }).isVisible()
check(matched, 'typing finds notes by any part of the word, not just the start')

await input.fill('Bubblegum')
await page.waitForTimeout(400)
const own = page.getByRole('button', { name: /^Add “Bubblegum”/ })
check(await own.isVisible(), 'and offers to keep a word it does not know')
await own.click()
await page.waitForTimeout(400)

const kept = await chipColour('Bubblegum')
check(kept !== null, 'which lands as a real note, not as prose')
const accent = await page.evaluate(() => {
  const p = document.createElement('span')
  document.body.appendChild(p)
  p.style.color = 'var(--accent)'
  const c = getComputedStyle(p).color
  p.remove()
  return c
})
// A chosen chip carries its colour as the fill, with the label knocked out —
// so "yours" is an accent-filled chip, not accent lettering.
check(
  kept && kept.background === accent,
  `filled with the accent, the app's word for "yours" (${kept?.background})`,
)

// Enter must not save the brew.
await input.fill('Silky')
await input.press('Enter')
await page.waitForTimeout(500)
check(
  await page.getByText('Log this brew').isVisible(),
  'and Enter adds the note rather than filing the brew',
)
await shot(page, 'own-note')

/* -------------------------------------------------------------------------- */
console.log('\nit survives the round trip:')

// Put the fruit back before saving. The History row caps at five notes and
// counts the rest, so leaving them on would push the typed one out of view and
// this would fail on the app being right.
for (const n of ['Blackcurrant', 'Blueberry', 'Blackberry', 'Raspberry', 'Strawberry']) {
  await page.getByRole('button', { name: `Remove ${n}` }).click()
  await page.waitForTimeout(120)
}
await page.waitForTimeout(500)

// A score too, since where the notes sit is a question about the card they
// share with it.
const rating = page.locator('div[role="slider"]')
await rating.scrollIntoViewIfNeeded()
await rating.press('End')
await page.waitForTimeout(400)

await page.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2500)
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const row = await page.evaluate(() => {
  const a = document.querySelector('a[href^="/history/"]')
  return a ? a.innerText.replace(/\n+/g, ' | ') : null
})
check(row !== null && /Bubblegum/.test(row), `the typed note is on the History row (${row})`)

// Filled in the log too, and readable at the smaller size. Knocked-out text at
// eleven pixels blooms in a way the ratio alone does not warn about, so the
// dense row wears the wash rather than the solid fill.
const rowChips = await page.evaluate(() => {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 1
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  const px = (css) => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const d = ctx.getImageData(0, 0, 1, 1).data
    return [d[0], d[1], d[2]]
  }
  const lum = (p) =>
    p
      .map((v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
      .reduce((a, v, i) => a + [0.2126, 0.7152, 0.0722][i] * v, 0)
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }
  const row = document.querySelector('a[href^="/history/"]')
  if (!row) return null
  return [...row.querySelectorAll('span')]
    .filter((el) => el.className.includes('rounded-full') && el.textContent.trim())
    .map((el) => {
      const st = getComputedStyle(el)
      return {
        note: el.textContent.trim(),
        filled: st.backgroundColor !== 'rgba(0, 0, 0, 0)',
        ratio: +ratio(px(st.color), px(st.backgroundColor)).toFixed(2),
      }
    })
})
check(rowChips !== null && rowChips.length > 0, `the row's notes are chips, not tinted words (${rowChips?.length})`)
check(
  rowChips !== null && rowChips.every((c) => c.filled),
  'each one filled with its own colour',
)
check(
  rowChips !== null && rowChips.every((c) => c.ratio >= 4.5),
  `and readable at the smaller size (floor ${Math.min(...(rowChips ?? [{ ratio: 0 }]).map((c) => c.ratio))})`,
)

const href = await page.locator('a[href^="/history/"]').first().getAttribute('href')

/* -------------------------------------------------------------------------- */
console.log('\nthe notes sit with the score, as part of the result:')

await page.goto(`${BASE}${href}`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const placed = await page.evaluate(() => {
  const rating = [...document.querySelectorAll('div[aria-label]')].find((d) =>
    /of 10,/.test(d.getAttribute('aria-label')),
  )
  const note = [...document.querySelectorAll('span')].find(
    (el) => el.textContent.trim() === 'Bubblegum' && el.className.includes('rounded-full'),
  )
  if (!rating || !note) return null
  return {
    sameCard: rating.closest('section') === note.closest('section'),
    // The card is the first thing on the screen; a separate section would not be.
    firstCard: note.closest('section') === document.querySelector('section'),
    stillHasHeading: /TASTING NOTES/i.test(document.body.innerText),
  }
})
check(placed !== null, 'the brew page shows both the score and the notes')
check(placed && placed.sameCard, 'in the same card, not a screen apart')
check(placed && placed.firstCard, 'and that card is the result card at the top')
check(
  placed && !placed.stillHasHeading,
  'with no second Tasting notes section left behind further down',
)
await shot(page, 'result-card')

await page.goto(`${BASE}${href}/edit`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1000)
check(
  (await page.getByLabel('Add a tasting note').count()) === 1,
  'and the edit form uses the same picker, not a second copy of the old wall',
)
const chosen = await page.evaluate(
  () => document.querySelectorAll('button[aria-label^="Remove "]').length,
)
check(chosen >= 2, `with what was chosen still chosen (${chosen})`)
await shot(page, 'edit')

/* -------------------------------------------------------------------------- */
await removeNewestBrews(page, BASE, 1)

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall good')
process.exit(failures ? 1 : 0)
