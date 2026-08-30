/**
 * Round 30: the destructive buttons are filled.
 *
 * They used to be red text inside a red hairline on nothing, which made the
 * only irreversible control on a screen the faintest thing on it — "Delete
 * brew" was a thin outline sitting under a solid "Brew this again". Filling
 * it is a one-line change to `BUTTON_STYLES`; what needs checking is what the
 * fill drags in behind it.
 *
 * Two things, really. A filled button has to keep its label legible on itself,
 * and `--danger` is drawn as an ink for a page, not as a ground — in the dark
 * theme white on it measures 4.37:1, which is under the 4.5 a 15px semibold
 * label needs, hence `--danger-fill` as a separate token. And the button has
 * to separate from whatever it is sitting on, which in this app is three
 * different grounds: the page, a card, and the floating select bar in History.
 *
 * The second thing is that the escalation must survive. If the ask and the
 * commit are both solid red, the step between them is carried entirely by the
 * panel — the sentence saying what is lost, and a plain button beside the red
 * one. So this checks that "Keep" never goes red too.
 *
 * Nothing here ever clicks a confirm. It opens the panels, measures them and
 * backs out with Keep; Settings' account-erase panel is not opened at all.
 *
 * Standalone like the rest: own env, own browser. Shots land in .shots/round30.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'

const ROOT = '/path/to/finca'
const env = await readFile(`${ROOT}/.e2e.local`, 'utf8')
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const BASE = process.argv[2] || 'http://localhost:5173'
const SHOTS = `${ROOT}/.shots/round30`
await mkdir(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

/**
 * Everything about one button, measured rather than inferred.
 *
 * Painted onto a canvas and read back, for the same reason round 29 does it:
 * these colours arrive as `oklab(...)` and `rgba(...)` and `#rrggbb` depending
 * on how the token was written, and anything that parses the computed string
 * with a regex reports confident nonsense the moment one of them changes.
 *
 * `behind` walks up from the button until it finds an ancestor that actually
 * paints something, which is the only way to get the real ground: the button
 * sits on a section, the section on a card, the card on the page, and every
 * one of them in between is transparent.
 */
const measure = (page, name) =>
  page.evaluate((label) => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 1
    const ctx = cv.getContext('2d', { willReadFrequently: true })
    const px = (css) => {
      ctx.clearRect(0, 0, 1, 1)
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
    const clear = (css) => !css || css === 'transparent' || /,\s*0\)$/.test(css)

    const el = [...document.querySelectorAll('button')].find(
      (b) => b.textContent.trim().replace(/\s+/g, ' ') === label && b.offsetParent !== null,
    )
    if (!el) return null
    const s = getComputedStyle(el)

    let node = el.parentElement
    let behind = null
    while (node) {
      const bg = getComputedStyle(node).backgroundColor
      if (!clear(bg)) {
        behind = bg
        break
      }
      node = node.parentElement
    }

    return {
      filled: !clear(s.backgroundColor),
      fill: px(s.backgroundColor),
      onLabel: +ratio(px(s.color), px(s.backgroundColor)).toFixed(2),
      onGround: behind ? +ratio(px(s.backgroundColor), px(behind)).toFixed(2) : null,
      fontSize: parseFloat(s.fontSize),
    }
  }, name)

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

const openNewestBrew = async () => {
  await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('a[href^="/history/"]').first().click()
  await page.waitForSelector('text=Log entry')
  await page.waitForTimeout(500)
}

const pausedBrew = async () => {
  await page.evaluate(() => localStorage.removeItem('brew:session'))
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.waitForTimeout(1100)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.waitForTimeout(700)
}

/* -------------------------------------------------------------------------- */
for (const theme of ['light', 'dark']) {
  console.log(`\n${theme}: the destructive buttons are filled and legible`)
  await page.evaluate((t) => localStorage.setItem('brew:theme', t), theme)

  /* The three the round names, plus the two grounds they do not share. */
  await openNewestBrew()
  const deleteBrew = await measure(page, 'Delete brew')
  check(deleteBrew !== null, 'there is a Delete brew button')
  check(deleteBrew?.filled === true, 'Delete brew is filled, not an outline')
  await page.getByRole('button', { name: 'Delete brew' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await shot(page, `${theme}-brew-detail`)

  // The button that repeats a brew is solid; the one that destroys it must not
  // be lighter than that. This is the comparison the round was actually about.
  const again = await measure(page, 'Brew this again')
  check(
    again?.filled === true && deleteBrew?.filled === true,
    'it carries the same weight as "Brew this again" above it, in a different colour',
  )

  await page.getByRole('button', { name: 'Delete brew' }).click()
  await page.waitForTimeout(500)
  const confirmBrew = await measure(page, 'Delete')
  const keepBrew = await measure(page, 'Keep')
  check(confirmBrew?.filled === true, 'the confirm inside the panel is filled too')
  check(
    keepBrew !== null && JSON.stringify(keepBrew.fill) !== JSON.stringify(confirmBrew?.fill),
    'but "Keep" beside it is not — the pair is what carries the step from ask to commit',
  )
  await page.getByRole('button', { name: 'Delete', exact: true }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await shot(page, `${theme}-brew-confirm`)
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  await page.waitForTimeout(400)

  await pausedBrew()
  await page.getByRole('button', { name: 'Discard' }).click()
  await page.waitForTimeout(600)
  const discard = await measure(page, 'Discard')
  const keepBrewing = await measure(page, 'Keep brewing')
  check(discard?.filled === true, 'the discard confirmation is filled')
  check(
    keepBrewing !== null && JSON.stringify(keepBrewing.fill) !== JSON.stringify(discard?.fill),
    '"Keep brewing" beside it is not',
  )
  await shot(page, `${theme}-discard`)
  await page.getByRole('button', { name: 'Keep brewing' }).click()
  await page.waitForTimeout(300)
  await page.evaluate(() => localStorage.removeItem('brew:session'))

  await page.goto(`${BASE}/settings`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  const signOut = await measure(page, 'Sign out')
  check(signOut?.filled === true, 'Sign out is filled')
  await page.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await shot(page, `${theme}-settings`)

  // The floating select bar is its own ground — a raised card over the list,
  // which is lighter than the page in the light theme and lighter again in
  // the dark. A fill that separates from the page can still vanish on it.
  await page.goto(`${BASE}/history`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: 'Select' }).click()
  await page.waitForTimeout(400)
  await page.locator('button[aria-pressed]').first().click()
  await page.waitForTimeout(500)
  const bulk = await measure(page, 'Delete 1 brew')
  check(bulk?.filled === true, 'the History select bar’s delete is filled')
  await shot(page, `${theme}-history-select`)
  await page.getByRole('button', { name: 'Done' }).click()
  await page.waitForTimeout(300)

  /* ---------------------------------------------------------------------- */
  const all = [
    ['Delete brew', deleteBrew],
    ['Delete (confirm)', confirmBrew],
    ['Discard (confirm)', discard],
    ['Sign out', signOut],
    ['Delete 1 brew', bulk],
  ].filter(([, m]) => m)

  // 4.5:1, not 3:1. Every one of these is 15px semibold, which is nowhere near
  // the 18.66px bold that would let it off with the large-text threshold.
  const labelFloor = Math.min(...all.map(([, m]) => m.onLabel))
  const lowLabel = all.filter(([, m]) => m.onLabel < 4.5)
  check(
    lowLabel.length === 0,
    `every label clears 4.5:1 on its own fill (floor ${labelFloor})${
      lowLabel.length ? ` — ${lowLabel.map(([n, m]) => `${n} ${m.onLabel}`).join(', ')}` : ''
    }`,
  )
  check(
    all.every(([, m]) => m.fontSize < 18.66),
    `and none of them is large text that could claim the 3:1 threshold (${all[0][1].fontSize}px)`,
  )

  // 3:1 is the bar for a control's own edge against what it sits on. It had a
  // border before and does not now, so this is the check that replaced it.
  const withGround = all.filter(([, m]) => m.onGround !== null)
  const groundFloor = Math.min(...withGround.map(([, m]) => m.onGround))
  const lowGround = withGround.filter(([, m]) => m.onGround < 3)
  check(
    lowGround.length === 0,
    `and every one separates from what it sits on at 3:1 (floor ${groundFloor})${
      lowGround.length ? ` — ${lowGround.map(([n, m]) => `${n} ${m.onGround}`).join(', ')}` : ''
    }`,
  )

  // One fill, everywhere. If a screen ever drifts onto its own red this is
  // what notices.
  const fills = new Set(all.map(([, m]) => m.fill.join(',')))
  check(fills.size === 1, `all five are the same red (${[...fills].join(' | ')})`)
}

await page.evaluate(() => localStorage.setItem('brew:theme', 'light'))

/* -------------------------------------------------------------------------- */
console.log(
  failures === 0 ? '\nall good' : `\n${failures} check${failures === 1 ? '' : 's'} failed`,
)
await browser.close()
process.exit(failures === 0 ? 0 : 1)
