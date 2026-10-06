/**
 * Notices, the app's half, without sending one.
 *
 * A notice reaches a phone through two database calls: `check_in`, which says
 * "I am here" and answers with what is waiting, and `mark_notice_seen`, which
 * records a dismissal. Both are answered here instead of by the database, so
 * this can say exactly what is waiting at each moment and see exactly what
 * the app sends back — and so it runs against a database that does not have
 * the tables yet, and leaves no notice behind in one that does. Everything
 * above those two requests is real: the check-in loop, the sheet, the brew
 * session it waits on.
 *
 * What it holds the app to:
 *
 *   - a waiting notice is shown, and dismissing it marks it seen;
 *   - a dismissed notice stays dismissed even if the server still lists it
 *     (the mark failed), and the mark is tried again;
 *   - nothing appears over a brew, paused or being logged, and the phone
 *     goes on checking in throughout; it appears once the brew is discarded
 *     or saved, and not on top of "Brew saved";
 *   - nothing appears over another sheet, or over a form;
 *   - an expired notice is never shown;
 *   - a link opens a screen of the app, and a link that is not a path inside
 *     the app is not offered;
 *   - two waiting are shown one at a time, oldest first;
 *   - told by the database that something changed, an open app asks at once
 *     and shows the notice in a couple of seconds: without waiting out the
 *     gap between check-ins, and again if the signal arrived while a
 *     check-in was already in the air;
 *   - a notice recalled while it was being held is dropped at once;
 *   - it listens on one private topic, with its sign-in token, only while it
 *     is on screen, and a refused socket is tried again at the half minute
 *     and not every few seconds;
 *   - with the socket refused, an open app still picks a new one up by
 *     itself within the half minute, and a hidden app does not check in.
 *
 * Realtime is answered here too (`fakeRealtime` in support.mjs), so the
 * socket never leaves the browser.
 *
 * What it says nothing about: the SQL — who is online, who gets a receipt —
 * and `npm run notify`. Those need the real database.
 *
 * One brew is saved on the e2e account, to see a notice wait for it, and is
 * removed at the end through the app's own multi-select. The two half-minute
 * waits are real, so this takes about two minutes.
 *
 * Screenshots go to `.shots/notices/`. They are Chromium's.
 *
 *   node scripts/check-notices.mjs [http://localhost:5173]
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fakeRealtime, removeNewestBrews } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const out = process.env.OUT ?? '/path/to/finca/.shots/notices'
await mkdir(out, { recursive: true })
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

/** A row as `check_in` returns it. */
const notice = (title, extra = {}) => ({
  id: randomUUID(),
  title,
  body: 'The grinder list has moved to its own screen.\n\nNothing you saved has changed.',
  link: null,
  link_label: null,
  expires_at: null,
  sent_at: new Date().toISOString(),
  ...extra,
})

/** What the server is pretending is waiting, and what the app has told it. */
let waiting = []
let checkIns = 0
const marked = []

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

/** Hold the next check-in's answer back this long, and answer it with what was true when it was asked. */
let slowNext = 0
await page.route('**/rest/v1/rpc/check_in', async (route) => {
  checkIns++
  const asked = JSON.stringify(waiting)
  const delay = slowNext
  slowNext = 0
  if (delay) await new Promise((res) => setTimeout(res, delay))
  return route.fulfill({ status: 200, contentType: 'application/json', body: asked })
})
const realtime = await fakeRealtime(page)
await page.route('**/rest/v1/rpc/mark_notice_seen', (route) => {
  marked.push(JSON.parse(route.request().postData() ?? '{}').p_notice)
  return route.fulfill({ status: 204, body: '' })
})

/** The notice's own sheet, by its title. Other sheets are dialogs too. */
const sheet = (title) => page.locator('div[role="dialog"]').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
const appears = (title, timeout = 6000) =>
  sheet(title).waitFor({ state: 'visible', timeout }).then(() => true, () => false)
/** Long enough that it would have arrived if it were going to. */
const staysAway = async (title, ms = 4000) => {
  await page.waitForTimeout(ms)
  return !(await sheet(title).isVisible())
}
const reload = () => page.reload({ waitUntil: 'networkidle' })
const store = (items) =>
  page.evaluate((entries) => {
    for (const [k, v] of Object.entries(entries)) {
      if (v === null) localStorage.removeItem(k)
      else localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v))
    }
  }, items)

/** A brew stopped mid-pour, as a reload would find it. */
const pausedBrew = () => {
  const startedAt = Date.now() - 600_000
  return {
    setup: {
      method: 'pourover', doseG: 15, ratio: 16, targetS: 180, useTarget: true, tempC: null, grind: '',
      useStages: false, timedStages: true, linkPours: false, iced: false, icePct: 30, stages: [], recipeId: null,
    },
    timer: { status: 'paused', startedAt, pausedTotal: 0, pausedAt: startedAt + 95_000 },
    savedAt: Date.now(),
  }
}

let saved = 0
try {
  await page.goto(base, { waitUntil: 'networkidle' })
  await store({
    'finca:installHintSeen': '1',
    'finca:grinderHintSeen': '1',
    'brew:startDelay': '0',
    'brew:session': null,
    'finca:noticesSeen': null,
    'brew:theme': null,
  })
  await reload()
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time', { timeout: 20000 })

  /* ---------------------------------------------------------------------- */
  console.log('shown, and dismissed')
  const first = notice('Check: a plain notice')
  waiting = [first]
  await reload()
  check(await appears(first.title), 'a waiting notice opens as a sheet')
  check(await sheet(first.title).getByText('Nothing you saved has changed.').isVisible(), 'with its body, in paragraphs')
  check((await sheet(first.title).locator('p').count()) === 2, 'a blank line starts a new paragraph')
  check(marked.length === 0, 'being shown is not being seen: nothing is marked yet')
  await page.waitForTimeout(700) // the sheet is still on its way up
  await page.screenshot({ path: `${out}/plain-light.png` })
  await sheet(first.title).getByRole('button', { name: 'Got it' }).click()
  await page.waitForTimeout(600)
  check(!(await sheet(first.title).isVisible()), 'Got it closes it')
  check(marked.includes(first.id), 'and marks it seen on the server')
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('finca:noticesSeen') ?? 'null'))
  check(kept?.ids?.includes(first.id) && typeof kept.user === 'string', 'and writes it down on the phone, under the account')

  console.log('a mark that did not land')
  const marksBefore = marked.length
  await reload()
  check(await staysAway(first.title), 'the server still lists it; it is not shown again')
  check(marked.length > marksBefore && marked.at(-1) === first.id, 'and the mark is tried again')

  /* ---------------------------------------------------------------------- */
  console.log('held over a brew, then discarded')
  const overBrew = notice('Check: sent while brewing')
  waiting = [overBrew]
  await store({ 'brew:session': pausedBrew() })
  const before = checkIns
  await reload()
  await page.waitForSelector('text=Finish and log', { timeout: 10000 })
  check(await staysAway(overBrew.title), 'nothing appears over a paused brew')
  check(checkIns > before, 'and the phone checked in all the same, so the brewer counts as online')
  await page.getByRole('button', { name: 'Discard', exact: true }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Discard', exact: true }).last().click()
  check(await staysAway(overBrew.title, 1500), 'not the instant the brew ends')
  check(await appears(overBrew.title), 'but a moment after it is discarded')
  await sheet(overBrew.title).getByRole('button', { name: 'Got it' }).click()

  /* ---------------------------------------------------------------------- */
  console.log('held over a brew, then saved')
  waiting = []
  await reload()
  await page.waitForSelector('text=Target time', { timeout: 10000 })
  await page.getByRole('button', { name: /^Start/ }).first().click()
  await page.waitForTimeout(1500)
  // Sent mid-pour. The page is brought to the front again, which is one of
  // the moments the app checks in, so it is holding the notice from here on.
  const overSave = notice('Check: sent mid-pour')
  waiting = [overSave]
  await page.waitForTimeout(4000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  check(await staysAway(overSave.title, 3000), 'nothing appears while the timer runs')
  await page.getByRole('button', { name: /^Stop/ }).first().click()
  await page.waitForSelector('text=Log this brew', { timeout: 10000 })
  check(await staysAway(overSave.title, 3000), 'nor over the sheet the brew is logged in')
  await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
  saved = 1
  await page.waitForSelector('text=Brew saved', { timeout: 15000 })
  check(!(await sheet(overSave.title).isVisible()), '"Brew saved" is read first')
  check(await appears(overSave.title), 'then the notice arrives')
  await page.waitForTimeout(700) // the sheet is still on its way up
  await page.screenshot({ path: `${out}/after-save.png` })
  await sheet(overSave.title).getByRole('button', { name: 'Got it' }).click()

  /* ---------------------------------------------------------------------- */
  console.log('not over another sheet')
  // Both are due a moment after launch, and which is ready first depends on
  // which read came back first. Either order is right; both at once is not.
  const behind = notice('Check: at launch, with the grinder sheet')
  waiting = [behind]
  await store({ 'finca:grinderHintSeen': null })
  await reload()
  const grinderTitle = 'Which grinder do you use?'
  const dialogs = page.locator('div[role="dialog"]')
  await dialogs.first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(4000)
  const noticeFirst = await sheet(behind.title).isVisible()
  const grinderFirst = await sheet(grinderTitle).isVisible()
  if (!noticeFirst && !grinderFirst) {
    check(false, 'neither sheet opened')
  } else {
    check((await dialogs.count()) === 1, `one sheet, not two (${noticeFirst ? 'the notice' : 'the grinder sheet'} got there first)`)
    const [firstUp, firstButton, secondUp, secondButton] = noticeFirst
      ? [behind.title, 'Got it', grinderTitle, 'Not now']
      : [grinderTitle, 'Not now', behind.title, 'Got it']
    await sheet(firstUp).getByRole('button', { name: firstButton }).click()
    // Only an account with no grinder is asked about one, so on any other
    // there is no second sheet and nothing more to see here.
    if (grinderFirst || (await appears(grinderTitle))) {
      check(await appears(secondUp), 'the other arrives once the first is closed')
      check((await dialogs.count()) === 1, 'again alone')
      await sheet(secondUp).getByRole('button', { name: secondButton }).click()
    } else {
      console.log('  skip  this account has a grinder, so the grinder sheet never opens')
    }
  }
  await store({ 'finca:grinderHintSeen': '1' })
  await page.waitForTimeout(500)

  /* ---------------------------------------------------------------------- */
  console.log('not over a form')
  const overForm = notice('Check: sent while typing')
  waiting = [overForm]
  await page.goto(`${base}/beans/new`, { waitUntil: 'networkidle' })
  check(await staysAway(overForm.title), 'nothing appears while a coffee is being added')
  await page.goBack()
  check(await appears(overForm.title), 'it arrives on leaving the form')
  await sheet(overForm.title).getByRole('button', { name: 'Got it' }).click()

  /* ---------------------------------------------------------------------- */
  console.log('expired')
  const stale = notice('Check: an hour too late', { expires_at: new Date(Date.now() - 60_000).toISOString() })
  waiting = [stale]
  await page.goto(base, { waitUntil: 'networkidle' })
  check(await staysAway(stale.title), 'a notice past its time is never shown')
  check(!marked.includes(stale.id), 'and is not marked seen either')

  /* ---------------------------------------------------------------------- */
  console.log('a link')
  const linked = notice('Check: with somewhere to go', { link: '/whats-new', link_label: 'See what changed' })
  waiting = [linked]
  await store({ 'brew:theme': 'dark' })
  await reload()
  check(await appears(linked.title), 'shown')
  check(await sheet(linked.title).getByRole('button', { name: 'Not now' }).isVisible(), 'with a way to decline')
  await page.waitForTimeout(700) // the sheet is still on its way up
  await page.screenshot({ path: `${out}/link-dark.png` })
  await sheet(linked.title).getByRole('button', { name: 'See what changed' }).click()
  await page.waitForTimeout(800)
  check(new URL(page.url()).pathname === '/whats-new', 'its button opens the screen it names')
  check(marked.includes(linked.id), 'and following it counts as seen')
  await store({ 'brew:theme': null })

  const offSite = notice('Check: a link that is not ours', { link: '//example.com/x', link_label: 'Go' })
  waiting = [offSite]
  await page.goto(base, { waitUntil: 'networkidle' })
  check(await appears(offSite.title), 'a notice with a link out of the app is still shown')
  check(
    (await sheet(offSite.title).getByRole('button', { name: 'Got it' }).isVisible()) &&
      !(await sheet(offSite.title).getByRole('button', { name: 'Go', exact: true }).isVisible()),
    'but the link is not offered',
  )
  await sheet(offSite.title).getByRole('button', { name: 'Got it' }).click()

  /* ---------------------------------------------------------------------- */
  console.log('two waiting')
  const older = notice('Check: the older one')
  const newer = notice('Check: the newer one')
  waiting = [older, newer]
  await reload()
  check(await appears(older.title), 'the older is shown first')
  check(!(await sheet(newer.title).isVisible()), 'alone')
  await sheet(older.title).getByRole('button', { name: 'Got it' }).click()
  check(await appears(newer.title), 'then the newer')
  await sheet(newer.title).getByRole('button', { name: 'Got it' }).click()
  await page.waitForTimeout(600)
  check((await page.locator('div[role="dialog"]').count()) === 0, 'and then nothing')

  /* ---------------------------------------------------------------------- */
  console.log('told at once')
  waiting = []
  await reload()
  await page.waitForTimeout(1500)
  const join = realtime.joins.at(-1)
  check(join?.topic === 'realtime:notices', 'the app listens on the notices topic')
  check(join?.payload?.config?.private === true, 'as a private channel, so only a signed-in account is let in')
  check(typeof join?.payload?.access_token === 'string' && join.payload.access_token.length > 20, 'and says who it is')

  // A second and a half after a check-in: well inside the five seconds that
  // keep ordinary check-ins apart. A signal is not made to wait them out.
  const instant = notice('Check: told at once')
  let asksBefore = checkIns
  waiting = [instant]
  let t0 = Date.now()
  realtime.signal('sent')
  check(await appears(instant.title, 5000), `a signal brings it up in a couple of seconds (${((Date.now() - t0) / 1000).toFixed(1)}s), not half a minute`)
  check(checkIns === asksBefore + 1, 'by asking once, straight away')
  await sheet(instant.title).getByRole('button', { name: 'Got it' }).click()

  console.log('a signal while a check-in is in the air')
  waiting = []
  await page.waitForTimeout(5500)
  // The check-in a return to the front makes, slowed, and answered with what
  // was true when it was asked: nothing. The notice is written while it is
  // out, and the signal for it must not be swallowed by "one is already out".
  slowNext = 2000
  asksBefore = checkIns
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(300)
  const late = notice('Check: sent while asking')
  waiting = [late]
  t0 = Date.now()
  realtime.signal('sent')
  check(await appears(late.title, 7000), `it is asked for again as soon as the first answer lands (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
  check(checkIns === asksBefore + 2, 'one more check-in, not a stream of them')
  await sheet(late.title).getByRole('button', { name: 'Got it' }).click()

  console.log('recalled while it was being held')
  const taken = notice('Check: taken back')
  waiting = [taken]
  await page.goto(`${base}/beans/new`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  waiting = []
  realtime.signal('recalled')
  await page.waitForTimeout(1200)
  await page.goBack()
  check(await staysAway(taken.title), 'a notice recalled while held behind a form never appears')

  console.log('only while it is on screen')
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  const leavesBefore = realtime.leaves
  const joinsBefore = realtime.joins.length
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(1500)
  check(realtime.leaves === leavesBefore + 1, 'hidden, it stops listening')
  const hiddenAsks = checkIns
  realtime.signal('sent')
  await page.waitForTimeout(1500)
  check(checkIns === hiddenAsks, 'and a signal it should not hear does nothing')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(1500)
  check(realtime.joins.length === joinsBefore + 1, 'back in front, it listens again, afresh')

  /* ---------------------------------------------------------------------- */
  console.log('with the socket refused (half a minute)')
  realtime.refuse = true
  waiting = []
  await reload()
  const refusedFrom = realtime.joins.length
  await page.waitForTimeout(12_000)
  // Left to itself the client retries a refused join after one second, then
  // two, then five: three or four more in this time.
  check(realtime.joins.length - refusedFrom <= 0, `a refused join is not retried every few seconds (${realtime.joins.length - refusedFrom} more in 12s)`)
  const live = notice('Check: sent to an open app')
  waiting = [live]
  const sentAt = Date.now()
  check(await appears(live.title, 36_000), `an open app still shows it by itself (${Math.round((Date.now() - sentAt) / 1000)}s)`)
  check(realtime.joins.length === refusedFrom + 1, 'and the half minute is when it tries the socket again')
  // Dragged away rather than answered: the backdrop is the same gesture's
  // other half, and both have to count.
  await page.locator('div[role="dialog"] > button[aria-label="Close"]').click({ position: { x: 20, y: 20 } })
  await page.waitForTimeout(800)
  check(marked.includes(live.id), 'tapping outside it counts as seen')

  console.log('a hidden app (half a minute)')
  waiting = []
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const whileHidden = checkIns
  await page.waitForTimeout(33_000)
  check(checkIns === whileHidden, 'does not check in, so it is not counted as online')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForTimeout(1500)
  check(checkIns === whileHidden + 1, 'and checks in the moment it is back in front')
} finally {
  waiting = []
  await store({ 'brew:session': null, 'finca:grinderHintSeen': '1', 'brew:theme': null }).catch(() => {})
  await removeNewestBrews(page, base, saved)
  await browser.close()
}

console.log(failures ? `\n${failures} failed` : '\nnotices behave')
process.exit(failures ? 1 : 0)
