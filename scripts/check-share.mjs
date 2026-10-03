/**
 * Sharing a brew as a picture.
 *
 * Saving a brew now says two things rather than one: "Brew saved", which
 * reports and leaves, and an offer to share it, which waits. This walks that
 * path — brew, save, watch the toast go and the offer stay, take the offer,
 * and check that what comes out is the right set of pictures at the right
 * sizes with the right things drawn on them.
 *
 * The last section is a different kind of check. `lib/shareCard.ts` states the
 * palette rather than reading it from the theme, because a picture in somebody's
 * camera roll must not change colour because their phone went dark. That makes
 * it a second copy of `theme.css`, so the two are compared here: the tokens are
 * read out of the running app and matched against the file's own table.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const base = process.argv[2] ?? 'http://localhost:5173'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
})
await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}

/** The natural size of the picture currently previewed. */
const previewSize = () =>
  page.evaluate(async () => {
    const img = document.querySelector('img[alt="The picture that will be shared"]')
    if (!img?.src) return null
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob())
    return { w: bitmap.width, h: bitmap.height }
  })

/** Whether the previewed picture has any transparency in it at all. */
const previewHasAlpha = () =>
  page.evaluate(async () => {
    const img = document.querySelector('img[alt="The picture that will be shared"]')
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    const { data } = canvas.getContext('2d').getImageData(0, 0, bitmap.width, bitmap.height)
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true
    return false
  })

/**
 * What is actually drawn in a horizontal band of the picture.
 *
 * `coverage` is the share of the band that has any ink in it at all, and
 * `luma` is how bright that ink is — measured over the inked pixels only.
 * Averaging the whole band instead would be measuring emptiness: a transparent
 * PNG reads as rgba(0,0,0,0), so a sticker in bone ink and a sticker in near
 * black both average to almost nothing, and the number would say the opposite
 * of what it looks like.
 */
const bandInk = (from, to) =>
  page.evaluate(
    async ([a, b]) => {
      const img = document.querySelector('img[alt="The picture that will be shared"]')
      const bitmap = await createImageBitmap(await (await fetch(img.src)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      const y = Math.round(bitmap.height * a)
      const h = Math.round(bitmap.height * (b - a))
      const { data } = ctx.getImageData(0, y, bitmap.width, h)
      let inked = 0
      let any = 0
      let sum = 0
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 8) any += 1
        if (data[i + 3] > 128) {
          inked += 1
          sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255
        }
      }
      return { coverage: any / (data.length / 4), luma: inked ? sum / inked : null }
    },
    [from, to],
  )

console.log('\nsaving a brew says two things, not one:')

await page.evaluate(() => localStorage.removeItem('brew:session'))
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForSelector('text=Target time')
await page.getByRole('button', { name: 'Start' }).click()
await page.waitForTimeout(1600)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForSelector('text=Log this brew')
await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(1400)

const toast = page.getByText('Brew saved')
const offer = page.getByRole('button', { name: /Share this brew/ })
check(await toast.isVisible(), 'the save is confirmed')
check(await offer.isVisible(), 'and separately, sharing is offered')

// The toast lives 1.9s. The offer has no clock at all.
await page.waitForTimeout(2600)
check(!(await toast.isVisible().catch(() => false)), 'the confirmation leaves on its own')
check(await offer.isVisible(), 'the offer does not')

// Through the tab bar, not a fresh load: the offer is about the brew just
// finished and deliberately does not outlive the page, so a reload here would
// be testing the wrong thing.
await page.getByRole('link', { name: 'Beans' }).click()
await page.waitForTimeout(900)
check(await offer.isVisible(), 'and it follows you to another tab, still unanswered')

console.log('\ndismiss means dismiss:')
await page.getByRole('button', { name: 'Dismiss' }).click()
await page.waitForTimeout(500)
check(!(await offer.isVisible().catch(() => false)), 'dismissing takes it away')
await page.getByRole('link', { name: 'History' }).click()
await page.waitForTimeout(900)
check(!(await offer.isVisible().catch(() => false)), 'and it stays away')

console.log('\nany brew can be shared, not only the one just made:')
await page.locator('a[href^="/history/"]').first().click()
await page.waitForSelector('text=Brew this again')
const shareLink = page.getByRole('link', { name: 'Share this brew' })
check(await shareLink.isVisible(), 'a brew opened from the journal offers it')
check(
  await page.getByRole('button', { name: 'Brew this again' }).isVisible(),
  'and brewing it again, which is the other thing you do with a good one',
)

/*
 * Where it offers it matters. Sharing is an action about the result — the
 * time, the score, the words — so it closes that card off rather than standing
 * loose between two cards belonging to neither, and it has to stay there: a
 * later tidy-up that lifts it back out into the run of buttons at the foot of
 * the screen would still pass every assertion above.
 */
const inResultCard = await page.evaluate(() => {
  const link = [...document.querySelectorAll('a')].find(
    (a) => a.textContent.trim() === 'Share this brew',
  )
  const card = link?.closest('section')
  // The result card is the one holding the big time, in the display face.
  return Boolean(card?.querySelector('.font-display'))
})
check(inResultCard, 'attached to the foot of the result card, not loose beneath it')

/*
 * Brewing it again sits with the result too, but under the card rather than in
 * it: sharing is about this record, brewing again is about the coffee, and a
 * filled primary button inside a card of numbers would read as a form. Both
 * halves of that are asserted, because either one drifting would be a change
 * nobody asked for.
 */
const againPlacement = await page.evaluate(() => {
  const again = [...document.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === 'Brew this again',
  )
  const cards = [...document.querySelectorAll('section')]
  const result = cards.find((c) => c.querySelector('.font-display'))
  if (!again || !result) return null
  return {
    inside: result.contains(again),
    // Above everything the card is not: the details, the stages, the delete.
    beforeTheRest: cards
      .filter((c) => c !== result)
      .every((c) => again.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING),
  }
})
check(againPlacement?.inside === false, 'brewing it again stands under the card, not inside it')
check(againPlacement?.beforeTheRest === true, 'and above the details rather than three screens below them')

/*
 * And it is deliberately not in the header, which has no room for one.
 *
 * This started there, beside Edit, and it does not fit: a second action costs
 * the title 35pt, and measuring the header found it was already full without
 * one — "French press · Iced", the longest title the app can write, needs
 * 251pt of the 246 an Edit-only header leaves it. So the assertion is not
 * "the title fits" (it does not, and never did, by five points), but that
 * nothing has been added up there to make it worse.
 */
const headerActions = await page
  .locator('header a, header button')
  .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent.trim()))
check(
  JSON.stringify(headerActions) === JSON.stringify(['Back', 'Edit']),
  `the header still carries one action and a way back (${headerActions.join(', ')})`,
)

await shareLink.click()
await page.waitForTimeout(3200)

check(await page.getByRole('button', { name: /^Story/ }).isVisible(), 'Story is offered')
check(await page.getByRole('button', { name: /^Card/ }).isVisible(), 'and Card')
check(
  (await page.getByRole('button', { name: /^Story/ }).getAttribute('aria-pressed')) === 'true',
  'Story is the one it opens on',
)

const tileNames = async () =>
  (await page.locator('button[aria-pressed]').allInnerTexts()).slice(2).map((s) => s.trim())
const stories = await tileNames()
check(
  JSON.stringify(stories) === JSON.stringify(['Light story', 'Dark story']),
  `a brew with no photographs offers the two stickers and nothing else (${stories.join(', ')})`,
)

const size = await previewSize()
check(size?.w === 1080 && size?.h === 1920, `a story is 1080 × 1920 (${size?.w} × ${size?.h})`)
check(await previewHasAlpha(), 'and the sticker really is transparent')

// The safe bands are photograph or nothing — never writing. With no photo the
// top 250px and bottom 320px of a sticker have to be entirely empty.
const topBand = await bandInk(0, 250 / 1920)
const bottomBand = await bandInk(1 - 320 / 1920, 1)
check(topBand.coverage === 0, `nothing is drawn in Instagram's top 250px (${topBand.coverage})`)
check(bottomBand.coverage === 0, `nor in its bottom 320px (${bottomBand.coverage})`)

console.log('\nthe two stickers are inked for opposite grounds:')
const lightInk = (await bandInk(0.35, 0.85)).luma
await page.getByRole('button', { name: 'Dark story' }).click()
await page.waitForTimeout(2400)
const darkInk = (await bandInk(0.35, 0.85)).luma
check(lightInk < 0.35, `the light-story sticker is drawn in dark ink (${lightInk.toFixed(3)})`)
check(darkInk > 0.7, `the dark-story one in light ink (${darkInk.toFixed(3)})`)
check(darkInk - lightInk > 0.5, 'far enough apart that neither could stand in for the other')

console.log('\nthe card:')
await page.getByRole('button', { name: /^Card/ }).click()
await page.waitForTimeout(2800)
const cardTiles = await tileNames()
check(
  JSON.stringify(cardTiles) === JSON.stringify(['No background']),
  `the card offers its own set (${cardTiles.join(', ')})`,
)
const cardSize = await previewSize()
check(cardSize?.w === 1080 && cardSize?.h === 1350, `a card is 1080 × 1350 (${cardSize?.w} × ${cardSize?.h})`)
check(await previewHasAlpha(), 'with the paper on transparency, not on white')
// The card is paper: the middle of it is light whatever the theme.
const paper = await bandInk(0.3, 0.7)
check(paper.luma > 0.75, `and the paper is paper (${paper.luma.toFixed(3)})`)

console.log('\nswitching back keeps its place:')
await page.getByRole('button', { name: /^Story/ }).click()
await page.waitForTimeout(2400)
const back = await page.locator('button[aria-pressed="true"]').nth(1).innerText()
check(back.trim() === 'Dark story', `the story it was on is still the one chosen (${back.trim()})`)

console.log('\nthe palette says the same thing as theme.css:')
/**
 * `shareCard.ts` is a module, not a global, so the table is re-read from the
 * source rather than from the page — and compared against what the stylesheet
 * actually computes to in each theme.
 */
const source = await readFile('/path/to/finca/src/lib/shareCard.ts', 'utf8')
const table = (name) => {
  const body = source.match(new RegExp(`const ${name}[^=]*= \\{([^}]*)\\}`, 's'))?.[1] ?? ''
  return Object.fromEntries(
    [...body.matchAll(/(\w+):\s*'(#[0-9a-f]{6})'/g)].map((m) => [m[1], m[2]]),
  )
}
const list = (name) =>
  [...(source.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`))?.[1] ?? '').matchAll(/'(#[0-9a-f]{6})'/g)].map(
    (m) => m[1],
  )

const tokens = await page.evaluate((scheme) => {
  const probe = document.createElement('div')
  if (scheme === 'dark') probe.setAttribute('data-theme', 'dark')
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const out = {}
  for (const rule of [...document.styleSheets].flatMap((s) => {
    try {
      return [...s.cssRules]
    } catch {
      return []
    }
  })) {
    if (!rule.style) continue
    for (const name of rule.style) if (name.startsWith('--')) out[name] = style.getPropertyValue(name).trim()
  }
  probe.remove()
  return out
}, 'light')
const tokensDark = await page.evaluate(() => {
  const probe = document.createElement('div')
  probe.setAttribute('data-theme', 'dark')
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const out = {}
  for (const name of ['plum', 'crimson', 'rose', 'amber', 'gold', 'lime', 'leaf', 'violet',
    'cream', 'caramel', 'cocoa', 'nut', 'ember', 'moss', 'wine', 'slate']) {
    out[name] = style.getPropertyValue(`--note-${name}`).trim()
  }
  for (let i = 1; i <= 5; i++) out[`r${i}`] = style.getPropertyValue(`--rating-${i}`).trim()
  probe.remove()
  return out
})

const hueLight = table('HUE_LIGHT')
const hueDark = table('HUE_DARK')
let hueDrift = []
for (const [name, hex] of Object.entries(hueLight)) {
  const live = tokens[`--note-${name}`]
  if (live && live.toLowerCase() !== hex) hueDrift.push(`--note-${name} ${live} ≠ ${hex}`)
}
for (const [name, hex] of Object.entries(hueDark)) {
  const live = tokensDark[name]
  if (live && live.toLowerCase() !== hex) hueDrift.push(`dark --note-${name} ${live} ≠ ${hex}`)
}
check(Object.keys(hueLight).length === 16, `all sixteen light hues are written down (${Object.keys(hueLight).length})`)
check(Object.keys(hueDark).length === 16, `and all sixteen dark ones (${Object.keys(hueDark).length})`)
check(hueDrift.length === 0, `no note hue has drifted from theme.css${hueDrift.length ? ': ' + hueDrift.join('; ') : ''}`)

const rampLight = list('RAMP_LIGHT')
const rampDark = list('RAMP_DARK')
const rampDrift = [
  ...rampLight.filter((hex, i) => tokens[`--rating-${i + 1}`] && tokens[`--rating-${i + 1}`].toLowerCase() !== hex),
  ...rampDark.filter((hex, i) => tokensDark[`r${i + 1}`] && tokensDark[`r${i + 1}`].toLowerCase() !== hex),
]
check(rampDrift.length === 0, `nor either rating ramp${rampDrift.length ? ': ' + rampDrift.join('; ') : ''}`)

const paperTable = table('PAPER')
const paperDrift = Object.entries({
  surface: '--surface', ink: '--ink', muted: '--muted', faint: '--faint',
  hairline: '--hairline', accent: '--accent',
}).filter(([key, token]) => tokens[token] && tokens[token].toLowerCase() !== paperTable[key])
check(
  paperDrift.length === 0,
  `nor the paper the card is drawn on${paperDrift.length ? ': ' + paperDrift.map(([k, t]) => `${t} ${tokens[t]} ≠ ${paperTable[k]}`).join('; ') : ''}`,
)

await removeNewestBrews(page, base, 1)
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall good')
process.exit(failures ? 1 : 0)
