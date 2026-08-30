/**
 * Round 31: the pill that says the app has updated.
 *
 * `lib/appUpdate.ts` is silent by design — a new build takes over at the next
 * moment a reload passes for a launch — so the app improves without ever
 * saying so, and the notes have only ever been reachable from a link in
 * Settings. This adds one sentence above the tab bar, once per version.
 *
 * "Once" is the whole feature, and it is the part that cannot be eyeballed.
 * The version is written down when the pill is *shown*, so the checks below
 * are mostly about what happens on the launch after: a reload must not bring
 * it back, a first run must not raise it at all, and a rollback must not
 * announce an older release as new.
 *
 * The ten seconds are sampled rather than waited out and asserted once — a
 * pill that vanished at four seconds and one that never leaves both look
 * identical if you only look at the end.
 *
 * Standalone like the rest: own env, own browser. Shots land in .shots/round31.
 */
import { chromium, devices } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'

const ROOT = '/path/to/finca'
const env = await readFile(`${ROOT}/.e2e.local`, 'utf8')
const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const pkg = JSON.parse(await readFile(`${ROOT}/package.json`, 'utf8'))
const [major, minor, patch] = pkg.version.split('.')
const RUNNING = patch && patch !== '0' ? `v${major}.${minor}.${patch}` : `v${major}.${minor}`
const BASE = process.argv[2] || 'http://localhost:5173'
const SHOTS = `${ROOT}/.shots/round31`
await mkdir(SHOTS, { recursive: true })

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` })

const KEY = 'finca:versionSeen'
const pill = (page) => page.locator("button:has-text(\"what's new\")")
const seenKey = (page) => page.evaluate((k) => localStorage.getItem(k), KEY)
const setSeen = (page, v) => page.evaluate(([k, x]) => localStorage.setItem(k, x), [KEY, v])

/** Reload and settle. The module-level "already decided" memo dies with the page. */
const relaunch = async (page) => {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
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
  await page.waitForTimeout(700)
}

/* -------------------------------------------------------------------------- */
console.log('a phone that has never run Finca is not told what is new:')

check((await pill(page).count()) === 0, 'nothing is announced on a first run')
check(
  (await seenKey(page)) === RUNNING,
  `but the version is written down anyway, so the next release is an update (${await seenKey(page)})`,
)

/* -------------------------------------------------------------------------- */
console.log('\ncoming from an older version, it says so once:')

await setSeen(page, 'v1.4')
await relaunch(page)

check((await pill(page).count()) === 1, 'the pill is there')
const text = (await pill(page).textContent())?.replace(/\s+/g, ' ').trim()
check(!!text && text.includes(RUNNING), `and names the version now running (“${text}”)`)
check((await seenKey(page)) === RUNNING, 'the version is recorded as it appears, not as it leaves')
await shot(page, 'light')

// Clear of the tab bar, and sharing the stack rather than positioning itself.
const geometry = await page.evaluate(() => {
  const p = [...document.querySelectorAll('button')].find((b) => /what's new/.test(b.textContent))
  const nav = document.querySelector('nav')
  if (!p || !nav) return null
  const a = p.getBoundingClientRect()
  const b = nav.getBoundingClientRect()
  return { gap: Math.round(b.top - a.bottom), width: Math.round(a.width), viewport: innerWidth }
})
check(geometry !== null && geometry.gap > 0, `it clears the tab bar (${geometry?.gap}px above it)`)
check(
  geometry !== null && geometry.width < geometry.viewport - 24,
  `and fits across the phone without truncating (${geometry?.width} of ${geometry?.viewport}px)`,
)

/* -------------------------------------------------------------------------- */
console.log('\nit lasts ten seconds, not four and not forever:')

await setSeen(page, 'v1.4')
await relaunch(page)

// The pill's own clock, not the script's. Waiting a fixed number of seconds
// after `goto` returns measures the network as much as the timeout — the
// first attempt at this failed at eight and a half seconds because settling
// the page had already spent two of them. `toast-out` starts its delay the
// moment the element mounts, so its currentTime *is* the elapsed time.
const elapsed = () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((b) => /what's new/.test(b.textContent))
    const run = el?.getAnimations().find((a) => a.animationName === 'toast-out')
    return run ? Number(run.currentTime) : null
  })

const at = async (ms) => {
  for (;;) {
    const t = await elapsed()
    if (t === null) break
    const left = ms - t
    if (left <= 0) break
    await page.waitForTimeout(Math.min(left, 1200))
  }
  return pill(page).count()
}

check((await at(4000)) === 1, 'still there at four seconds')
check((await at(8500)) === 1, 'still there at eight and a half')
check((await at(11000)) === 0, 'gone by eleven')

/* -------------------------------------------------------------------------- */
console.log('\nand it does not come back:')

await relaunch(page)
check((await pill(page).count()) === 0, 'the launch after says nothing')
check((await seenKey(page)) === RUNNING, 'the recorded version is unchanged')

/* -------------------------------------------------------------------------- */
console.log('\ntapping it opens what changed:')

await setSeen(page, 'v1.4')
await relaunch(page)
await pill(page).click()
await page.waitForTimeout(600)
check(new URL(page.url()).pathname === '/whats-new', `it lands on the notes (${new URL(page.url()).pathname})`)
check((await pill(page).count()) === 0, 'and the pill goes with the tap, without waiting out the ten seconds')
// The promise it makes: the version it named is on the page it opened.
check(
  await page.locator(`text=${RUNNING}`).first().isVisible(),
  'the version it named is written on that page',
)
await shot(page, 'whats-new')

await relaunch(page)
check((await pill(page).count()) === 0, 'and it stays gone after that')

/* -------------------------------------------------------------------------- */
console.log('\na rollback is not an update:')

// RELEASES is newest-first, so a version further down the list is older. Being
// moved back onto one is worth no announcement at all.
await setSeen(page, 'v1.5')
await relaunch(page)
check((await pill(page).count()) === 0, `moved back from a later release, it says nothing`)

/* -------------------------------------------------------------------------- */
console.log('\nit is legible on both faces of the pill:')

for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => localStorage.setItem('brew:theme', t), theme)
  await setSeen(page, 'v1.4')
  await relaunch(page)

  const seen = await page.evaluate(() => {
    const el = [...document.querySelectorAll('button')].find((b) => /what's new/.test(b.textContent))
    if (!el) return null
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
    const bg = px(getComputedStyle(el).backgroundColor)
    const label = el.querySelector('span:nth-of-type(2)')
    const dot = el.querySelector('span')
    return {
      label: +ratio(px(getComputedStyle(label).color), bg).toFixed(2),
      dot: +ratio(px(getComputedStyle(dot).backgroundColor), bg).toFixed(2),
    }
  })

  check(seen !== null && seen.label >= 4.5, `${theme}: the sentence clears 4.5:1 (${seen?.label})`)
  check(seen !== null && seen.dot >= 3, `${theme}: and the dot clears 3:1 on it (${seen?.dot})`)
  await shot(page, `${theme}-pill`)
}

await page.evaluate(() => localStorage.setItem('brew:theme', 'light'))

/* -------------------------------------------------------------------------- */
console.log(
  failures === 0 ? '\nall good' : `\n${failures} check${failures === 1 ? '' : 's'} failed`,
)
await browser.close()
process.exit(failures === 0 ? 0 : 1)
