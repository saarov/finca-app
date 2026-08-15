/**
 * Screenshots the app at iPhone size, signed in.
 *
 *   node scripts/shots.mjs [name ...]      all screens, or just the named ones
 *   node scripts/shots.mjs --dark          in the dark theme
 *
 * Credentials come from .e2e.local, which is gitignored. Output lands in
 * .shots/, also gitignored.
 *
 * This renders Chromium, not Safari, so it is worth being clear about what it
 * can and cannot tell us. Layout, flow, state and regressions: yes. Anything
 * specific to iOS — secure-context APIs, the date field's intrinsic width,
 * how the status bar reads a theme-color — no. Those still need a real phone.
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, '.shots')
const BASE = process.env.BASE_URL ?? 'http://localhost:5173'

const dark = process.argv.includes('--dark')
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'))

/** Each screen: where it lives, and how to know it has actually arrived. */
const SCREENS = [
  { name: 'brew', path: '/', ready: 'text=Target time' },
  { name: 'beans', path: '/beans', ready: 'text=Beans' },
  { name: 'history', path: '/history', ready: 'text=History' },
  { name: 'settings', path: '/settings', ready: 'text=Appearance' },
  { name: 'bag-new', path: '/beans/new', ready: 'text=Roast level' },
]

async function credentials() {
  const raw = await readFile(path.join(ROOT, '.e2e.local'), 'utf8')
  const get = (key) => raw.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim()
  const email = get('E2E_EMAIL')
  const password = get('E2E_PASSWORD')
  if (!email || !password) throw new Error('.e2e.local is missing E2E_EMAIL or E2E_PASSWORD')
  return { email, password }
}

const problems = []

async function run() {
  const { email, password } = await credentials()
  await rm(OUT, { recursive: true, force: true })
  await mkdir(OUT, { recursive: true })

  const browser = await chromium.launch()
  const context = await browser.newContext({
    ...devices['iPhone 15 Pro'],
    colorScheme: dark ? 'dark' : 'light',
  })

  // Console errors and failed requests are as useful as the pictures, and
  // are invisible in a screenshot.
  context.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console: ${msg.text()}`)
  })
  context.on('weberror', (e) => problems.push(`uncaught: ${e.error().message}`))

  const page = await context.newPage()
  await page.goto(BASE, { waitUntil: 'networkidle' })

  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.locator('input[type="password"]').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.waitForSelector('text=Target time', { timeout: 15000 })
  }

  for (const screen of SCREENS) {
    if (wanted.length && !wanted.includes(screen.name)) continue
    await page.goto(BASE + screen.path, { waitUntil: 'networkidle' })
    await page.waitForSelector(screen.ready, { timeout: 10000 }).catch(() => {
      problems.push(`${screen.name}: never showed ${screen.ready}`)
    })
    // Let the entry animations settle before capturing.
    await page.waitForTimeout(700)
    const suffix = dark ? '-dark' : ''
    const file = path.join(OUT, `${screen.name}${suffix}.png`)
    await page.screenshot({ path: file })
    console.log('  ' + path.relative(ROOT, file))

    // A second frame further down, so long screens are seen whole without
    // the fixed tab bar being stranded in the middle of a tall image.
    const scrollable = await page.evaluate(
      () => document.documentElement.scrollHeight > window.innerHeight * 1.35,
    )
    if (scrollable) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await page.waitForTimeout(400)
      const lower = path.join(OUT, `${screen.name}${suffix}-lower.png`)
      await page.screenshot({ path: lower })
      console.log('  ' + path.relative(ROOT, lower))
    }
  }

  await browser.close()
}

await run()

if (problems.length) {
  console.log('\nproblems:')
  for (const p of problems) console.log('  ' + p)
} else {
  console.log('\nno console errors')
}
