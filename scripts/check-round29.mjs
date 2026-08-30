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

const HUES = [
  'plum', 'crimson', 'rose', 'amber', 'gold', 'lime', 'leaf', 'violet',
  'cream', 'caramel', 'cocoa', 'nut', 'ember', 'moss', 'wine', 'slate',
]

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

/** Contrast of every note hue against the surface a chip sits on. */
const contrast = (page) =>
  page.evaluate((hues) => {
    const lum = (c) => {
      const [r, g, b] = c
        .match(/\d+(\.\d+)?/g)
        .slice(0, 3)
        .map(Number)
        .map((v) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const probe = document.createElement('span')
    document.body.appendChild(probe)
    const resolve = (v) => {
      probe.style.color = v
      return getComputedStyle(probe).color
    }
    const surface = lum(resolve('var(--surface)'))
    const out = {}
    for (const h of hues) {
      const [x, y] = [lum(resolve(`var(--note-${h})`)), surface].sort((a, b) => b - a)
      out[h] = +((x + 0.05) / (y + 0.05)).toFixed(2)
    }
    probe.remove()
    return out
  }, HUES)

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
console.log('every note hue is readable, in both themes:')

for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => localStorage.setItem('brew:theme', t), theme)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  const ratios = await contrast(page)
  // 13px chips are nowhere near large-text size, so AA is the full 4.5.
  const under = Object.entries(ratios).filter(([, v]) => v < 4.5)
  check(
    under.length === 0,
    `${theme}: all sixteen clear 4.5:1 on the chip surface${
      under.length ? ` — ${under.map(([k, v]) => `${k} ${v}`).join(', ')}` : ''
    }`,
  )
  const spread = Object.values(ratios)
  console.log(`         ${theme} range ${Math.min(...spread)}–${Math.max(...spread)}`)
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
check(kept && kept.colour === accent, `wearing the accent, the app's word for "yours" (${kept?.colour})`)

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

await page.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(2500)
await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
const row = await page.evaluate(() => {
  const a = document.querySelector('a[href^="/history/"]')
  return a ? a.innerText.replace(/\n+/g, ' | ') : null
})
check(row !== null && /Bubblegum/.test(row), `the typed note is on the History row (${row})`)

const href = await page.locator('a[href^="/history/"]').first().getAttribute('href')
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
