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
 * Round 32 added the third, which is the one that actually bit: filling the
 * button was not enough while the red and the accent were neighbours. The old
 * pair sat at hue 35° and 49° with only lightness between them, so "Brew this
 * again" and "Delete brew" read as one colour used twice. The distance is
 * measured here in CIEDE2000 rather than by eye, because "these look similar"
 * is exactly the judgement a screenshot is worst at settling.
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
      // For a button that is *not* filled, the label sits on whatever is
      // behind it, and measuring it against its own transparent background
      // reports the ratio against white — which is how this check first
      // claimed 3.61 for text that actually measures 5.13.
      inkOnGround: behind ? +ratio(px(s.color), px(behind)).toFixed(2) : null,
      fontSize: parseFloat(s.fontSize),
    }
  }, name)

/**
 * CIEDE2000 between two sRGB triples.
 *
 * Not a simple channel distance: #b5552a and #9e3b2f differ by 23, 26 and 1
 * in RGB and look like the same button, because RGB distance has nothing to
 * do with how far apart two colours look. This is the standard that does.
 *
 * The threshold below is 16. That is well past "noticeably different" (about
 * 2) and short of "opposite" (50) — the useful reading is that the pair must
 * differ by more than a shade. The old accent-and-danger measured 11.6 and
 * was the complaint; hue 22° instead of 35° puts it at 18.6.
 */
function deltaE(p, q) {
  const lab = ([r, g, b]) => {
    const lin = (c) => {
      const s = c / 255
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    const [R, G, B] = [lin(r), lin(g), lin(b)]
    const xyz = [
      (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047,
      0.2126729 * R + 0.7151522 * G + 0.072175 * B,
      (0.0193339 * R + 0.119192 * G + 0.9503041 * B) / 1.08883,
    ].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29))
    return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])]
  }
  const rad = Math.PI / 180
  const [L1, a1, b1] = lab(p)
  const [L2, a2, b2] = lab(q)
  const cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const g = 0.5 * (1 - Math.sqrt(cb ** 7 / (cb ** 7 + 25 ** 7)))
  const [A1, A2] = [(1 + g) * a1, (1 + g) * a2]
  const [C1, C2] = [Math.hypot(A1, b1), Math.hypot(A2, b2)]
  const h = (y, x) => (Math.atan2(y, x) / rad + 360) % 360
  const [h1, h2] = [C1 ? h(b1, A1) : 0, C2 ? h(b2, A2) : 0]
  const dL = L2 - L1
  const dC = C2 - C1
  let dh = C1 * C2 === 0 ? 0 : h2 - h1
  if (dh > 180) dh -= 360
  if (dh < -180) dh += 360
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh * rad) / 2)
  const Lb = (L1 + L2) / 2
  const Cb = (C1 + C2) / 2
  let hb = h1 + h2
  if (C1 * C2 !== 0) {
    hb = Math.abs(h1 - h2) <= 180 ? hb / 2 : hb < 360 ? (hb + 360) / 2 : (hb - 360) / 2
  }
  const T =
    1 -
    0.17 * Math.cos((hb - 30) * rad) +
    0.24 * Math.cos(2 * hb * rad) +
    0.32 * Math.cos((3 * hb + 6) * rad) -
    0.2 * Math.cos((4 * hb - 63) * rad)
  const Sl = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2)
  const Sc = 1 + 0.045 * Cb
  const Sh = 1 + 0.015 * Cb * T
  const Rt =
    -Math.sin(2 * 30 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad) *
    2 *
    Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7))
  return Math.sqrt(
    (dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh),
  )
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
    'it carries the same weight as "Brew this again" above it',
  )

  // The two are a screen apart and mean opposite things, so they have to be
  // two colours rather than two shades of one. This is the assertion the
  // round-30 palette failed at 11.6.
  const apart = again && deleteBrew ? deltaE(again.fill, deleteBrew.fill) : 0
  check(
    apart >= 16,
    `and is a different colour from it, not a darker one (ΔE2000 ${apart.toFixed(1)})`,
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

  // `--danger` the ink, not `--danger-fill` the ground. Deliberately still an
  // outline — a solid bar for account deletion is a footgun on a settings
  // screen — which makes it the one place the ink is load-bearing. In the
  // dark theme it used to measure 4.24:1 at 13px, under the 4.5 that size
  // needs; the round-32 hue shift is what lifted it.
  const erase = await measure(page, 'Delete my account and everything in it')
  check(
    erase !== null && erase.filled === false && erase.inkOnGround >= 4.5,
    `the account-delete text clears 4.5:1 as ink (${erase?.inkOnGround}, at ${erase?.fontSize}px)`,
  )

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
