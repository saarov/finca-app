/**
 * The admin screen, without an admin.
 *
 * Every request the screen makes is one of six database functions, and all
 * six are answered here (`page.route`) instead of by the database. So this
 * runs on a database that has none of them, needs no account made an admin,
 * sends nothing to anybody, and can say exactly who is online and what has
 * been sent at each step. What is real is everything above the requests: the
 * way in from Settings, the form, the review sheet, the lists.
 *
 * What it holds the screen to:
 *
 *   - an account that is not an admin is shown no way in, and is sent home
 *     from /admin;
 *   - nothing can be sent without choosing who and how far, and the form says
 *     what is still missing;
 *   - the form's button sends nothing: it asks who would get it (a dry run)
 *     and the send is in the sheet that answers;
 *   - what is sent is what was written — the recipients, the reach, the
 *     link, an hour's life for an online notice and none for the other;
 *   - "everyone" leaves out unconfirmed addresses and our own accounts, and
 *     one of ours can still be chosen by name;
 *   - an online notice that would reach nobody cannot be sent, and one that
 *     reaches nobody by the time it goes says so and is not counted as sent;
 *   - the sent list tells seen from waiting from missed, and recalls;
 *   - a row under People starts a notice to that person;
 *   - a refusal from the server is said in words.
 *
 * What it says nothing about is whether the database would refuse a stranger
 * — that is scripts/check-notices-sql.mjs — or how any of it sits in Safari.
 *
 * Screenshots go to `.shots/admin/`. They are Chromium's.
 *
 *   node scripts/check-admin.mjs [http://localhost:5173]
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const out = process.env.OUT ?? '/path/to/finca/.shots/admin'
await mkdir(out, { recursive: true })
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

/* The pretend database ----------------------------------------------------- */

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString()
const person = (email, extra = {}) => ({
  id: randomUUID(),
  email,
  confirmed: true,
  joined_at: minutesAgo(60 * 24 * 40),
  last_seen_at: null,
  online: false,
  internal: false,
  admin: false,
  ...extra,
})
const owner = person('owner@example.com', { online: true, admin: true, last_seen_at: minutesAgo(0) })
const brewing = person('brewing@example.com', { online: true, last_seen_at: minutesAgo(0) })
const away = person('away@example.com', { last_seen_at: minutesAgo(60 * 5) })
const never = person('never-opened@example.com')
const pending = person('unconfirmed@example.com', { confirmed: false })
const ours = person('e2e@example.com', { internal: true, last_seen_at: minutesAgo(60 * 24 * 3) })
const people = [owner, brewing, away, never, pending, ours]

const receipt = (p, seenMinutesAgo = null) => ({
  user_id: p.id,
  email: p.email,
  seen_at: seenMinutesAgo === null ? null : minutesAgo(seenMinutesAgo),
})
const sentRow = (title, extra) => ({
  id: randomUUID(),
  title,
  body: 'First paragraph.\n\nSecond paragraph.',
  link: null,
  link_label: null,
  reach: 'all',
  audience: 'everyone',
  expires_at: null,
  sent_at: minutesAgo(30),
  receipts: [],
  ...extra,
})
const standing = sentRow('Still out there', { receipts: [receipt(owner, 25), receipt(away)] })
const lapsed = sentRow('An hour too late', {
  reach: 'online',
  audience: 'selected',
  sent_at: minutesAgo(180),
  expires_at: minutesAgo(120),
  receipts: [receipt(brewing)],
})
let sent = [standing, lapsed]

/** What the screen is told, and what it asked. */
let admin = false
let peopleStatus = 200
/** Who the server says would get a notice now, and who it actually went to. */
let dryAnswer = []
let sendAnswer = []
const sends = []
const recalls = []

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && !/403/.test(m.text()) && console.log('  console: ' + m.text()))

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
await page.route('**/rest/v1/rpc/is_admin', (route) => json(route, admin))
await page.route('**/rest/v1/rpc/admin_people', (route) =>
  peopleStatus === 200
    ? json(route, people)
    : json(route, { code: '42501', message: 'not allowed', details: null, hint: null }, peopleStatus),
)
await page.route('**/rest/v1/rpc/admin_notices', (route) => json(route, sent))
await page.route('**/rest/v1/rpc/send_notice', (route) => {
  const asked = JSON.parse(route.request().postData() ?? '{}')
  sends.push(asked)
  if (asked.p_dry_run) return json(route, dryAnswer.map((p) => ({ notice: null, recipient: p.id })))
  const id = randomUUID()
  return json(route, sendAnswer.map((p) => ({ notice: id, recipient: p.id })))
})
await page.route('**/rest/v1/rpc/admin_recall_notice', (route) => {
  const id = JSON.parse(route.request().postData() ?? '{}').p_notice
  recalls.push(id)
  sent = sent.filter((n) => n.id !== id)
  return route.fulfill({ status: 204, body: '' })
})
// The screen's owner is a user too, and would otherwise check in for real,
// and open a socket to the real Realtime to hear about notices.
await fakeRealtime(page)
await page.route('**/rest/v1/rpc/check_in', (route) => json(route, []))
await page.route('**/rest/v1/rpc/mark_notice_seen', (route) => route.fulfill({ status: 204, body: '' }))

const dialog = page.locator('div[role="dialog"]')
const chip = (name) => page.getByRole('button', { name, exact: true })
const pressed = async (name) => (await chip(name).getAttribute('aria-pressed')) === 'true'
const lastSend = () => sends.at(-1)

try {
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    localStorage.setItem('finca:installHintSeen', '1')
    localStorage.setItem('finca:grinderHintSeen', '1')
    localStorage.removeItem('brew:session')
    localStorage.removeItem('brew:theme')
  })
  await page.reload({ waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time', { timeout: 20000 })

  /* ---------------------------------------------------------------------- */
  console.log('not an admin')
  await page.goto(`${base}/settings`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  check((await page.getByRole('link', { name: /Notices and people/ }).count()) === 0, 'Settings shows no way in')
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  check(new URL(page.url()).pathname === '/', '/admin sends them home')
  check((await page.getByRole('heading', { name: 'Admin' }).count()) === 0, 'and never draws the screen')

  /* ---------------------------------------------------------------------- */
  console.log('an admin')
  admin = true
  await page.goto(`${base}/settings`, { waitUntil: 'networkidle' })
  const wayIn = page.getByRole('link', { name: /Notices and people/ })
  check(await wayIn.isVisible().catch(() => false), 'Settings shows the way in')
  await wayIn.click()
  await page.waitForSelector('text=New notice', { timeout: 10000 })
  check(new URL(page.url()).pathname === '/admin', 'and it opens the screen')
  check(await page.getByText('6 accounts · 2 in the app now').isVisible(), 'which says how many accounts, and how many are here')

  /* ---------------------------------------------------------------------- */
  console.log('nothing goes without saying who, and how far')
  const review = page.getByRole('button', { name: 'Review', exact: true })
  check(await review.isDisabled(), 'Review is off on an empty form')
  check(
    await page.getByText('Still needs a title, a message, who it goes to, when they see it.').isVisible(),
    'and the form says what is missing',
  )
  check(!(await pressed('Whenever they open it')) && !(await pressed('Only if in the app now')), 'no reach is chosen for you')
  check(!(await pressed('Everyone (4)')) && !(await pressed('Choose people')), 'and nobody is chosen for you')

  await page.getByLabel('Title').fill('x'.repeat(95))
  check((await page.getByLabel('Title').inputValue()).length === 80, 'a title stops at 80 characters')
  check(await page.getByText('80/80').isVisible(), 'and counts them')
  await page.getByLabel('Title').fill('The grinder list has moved')
  await page.getByLabel('Message').fill('It has its own screen now.\n\nNothing you saved has changed.')
  check(await page.getByText('Still needs who it goes to, when they see it.').isVisible(), 'written, it still needs both choices')
  check(await review.isDisabled(), 'and Review stays off')

  /* ---------------------------------------------------------------------- */
  console.log('everyone, in the app now')
  await chip('Everyone (4)').click()
  await chip('Only if in the app now').click()
  check(await pressed('1 hour'), 'an online notice is given an hour')
  check(await page.getByText('4 people chosen, 2 in the app now. Nothing is sent until you confirm.').isVisible(), 'the form says who that is')
  // Viewport pictures throughout, not full-page ones: a full-page capture
  // stitches the sticky header and the tab bar into the middle of the image.
  await page.evaluate(() => window.scrollTo({ top: 0 }))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/composer-top-light.png` })
  await review.scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 140))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/composer-bottom-light.png` })

  dryAnswer = [owner, brewing]
  const before = sends.length
  await review.click()
  await dialog.waitFor({ state: 'visible', timeout: 6000 })
  check(sends.length === before + 1 && lastSend().p_dry_run === true, 'Review asks the server who would get it, as a dry run')
  const asked = lastSend().p_recipients
  check(
    asked.length === 4 && [owner, brewing, away, never].every((p) => asked.includes(p.id)),
    '"everyone" is every confirmed account, in the app or not',
  )
  check(!asked.includes(pending.id) && !asked.includes(ours.id), 'less the unconfirmed address and our own account')
  check(lastSend().p_reach === 'online' && lastSend().p_audience === 'everyone', 'with the reach and audience chosen')
  const life = Date.parse(lastSend().p_expires_at) - Date.now()
  check(life > 59 * 60_000 && life < 61 * 60_000, `and an hour to live (${Math.round(life / 60_000)} min)`)
  check(lastSend().p_link === null && lastSend().p_link_label === null, 'and no link')

  check(await dialog.getByRole('heading', { name: 'The grinder list has moved' }).isVisible(), 'the sheet shows the notice as it will appear')
  check(await dialog.getByText('Nothing you saved has changed.').isVisible(), 'body and all')
  check(await dialog.getByText(/Goes to the 2 people in the app right now/).isVisible(), 'and says who gets it')
  check(await dialog.getByText(/The other 2 chosen never see it\. It stops showing after 1 hour\./).isVisible(), 'who does not, and for how long')
  check(
    (await dialog.getByText('owner@example.com').isVisible()) && (await dialog.getByText('brewing@example.com').isVisible()) &&
      (await dialog.getByText('away@example.com').count()) === 0,
    'by address',
  )
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${out}/review-light.png` })
  // The preview's own button is a picture. Pressing it must do nothing.
  const sendsBeforePreviewTap = sends.length
  await dialog.getByRole('button', { name: 'Got it' }).click({ force: true, timeout: 2000 }).catch(() => {})
  check((await dialog.isVisible()) && sends.length === sendsBeforePreviewTap, 'the preview’s button is not a button')

  sendAnswer = [owner, brewing]
  await dialog.getByRole('button', { name: 'Send to 2 people' }).click()
  await page.waitForSelector('text=Sent to 2', { timeout: 6000 })
  check(lastSend().p_dry_run === false, 'the sheet’s button is the send')
  check(lastSend().p_title === 'The grinder list has moved' && /Nothing you saved/.test(lastSend().p_body), 'of what was written')
  await page.waitForTimeout(600)
  check(!(await dialog.isVisible()), 'the sheet closes')
  check((await page.getByLabel('Title').inputValue()) === '', 'and the form is cleared for the next one')
  check(!(await pressed('Everyone (4)')), 'choices included')

  /* ---------------------------------------------------------------------- */
  console.log('chosen people, whenever they open it, with a button')
  await page.getByLabel('Title').fill('Have a look at this')
  await page.getByLabel('Message').fill('Something new on the notes page.')
  await chip('What’s new').click()
  await page.getByLabel('What the button says').fill('See what changed')
  await chip('Choose people').click()
  check((await page.getByRole('checkbox', { name: /unconfirmed@example.com/ }).count()) === 0, 'an unconfirmed address is not offered')
  await page.getByRole('checkbox', { name: /away@example.com/ }).click()
  await page.getByRole('checkbox', { name: /e2e@example.com/ }).click()
  check((await page.getByRole('checkbox', { name: /e2e@example.com/ }).getAttribute('aria-checked')) === 'true', 'one of ours can be chosen by name')
  await chip('Whenever they open it').click()
  check(await pressed('Until seen'), 'a notice for later keeps until it is seen')
  dryAnswer = [away, ours]
  await review.click()
  await dialog.waitFor({ state: 'visible', timeout: 6000 })
  check(
    lastSend().p_recipients.length === 2 && lastSend().p_recipients.includes(away.id) && lastSend().p_recipients.includes(ours.id),
    'only the two chosen are asked about',
  )
  check(lastSend().p_reach === 'all' && lastSend().p_audience === 'selected' && lastSend().p_expires_at === null, 'reach all, audience selected, no end')
  check(lastSend().p_link === '/whats-new' && lastSend().p_link_label === 'See what changed', 'with the link and its wording')
  check(await dialog.getByRole('button', { name: 'See what changed' }).isVisible(), 'the preview shows the button')
  check(
    await dialog.getByText(/Goes to 2 people, when they next open Finca\. None of them is in the app right now\. It keeps until it is seen\./).isVisible(),
    'and the sheet says nobody is here to see it yet, and that it keeps',
  )
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${out}/review-link-light.png` })
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await page.waitForTimeout(600)
  check(!(await dialog.isVisible()) && (await page.getByLabel('Title').inputValue()) === 'Have a look at this', 'Keep editing goes back with the draft intact')

  /* ---------------------------------------------------------------------- */
  console.log('in the app now, and nobody is')
  await chip('Only if in the app now').click()
  dryAnswer = []
  await review.click()
  await dialog.waitFor({ state: 'visible', timeout: 6000 })
  check(await dialog.getByText(/Nobody chosen is in the app right now/).isVisible(), 'the sheet says there is nobody to send it to')
  check(await dialog.getByRole('button', { name: 'Send to 0 people' }).isDisabled(), 'and will not send')
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await page.waitForTimeout(600)

  console.log('in the app at review, gone by the send')
  dryAnswer = [away]
  sendAnswer = []
  await review.click()
  await dialog.waitFor({ state: 'visible', timeout: 6000 })
  await dialog.getByRole('button', { name: 'Send to 1 person' }).click()
  check(
    await dialog.getByText('Nobody chosen was still in the app, so nothing was sent.').waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false),
    'it says nothing was sent',
  )
  check((await page.getByText(/^Sent to/).count()) === 0, 'and does not claim otherwise')
  await dialog.getByRole('button', { name: 'Keep editing' }).click()
  await page.waitForTimeout(600)

  /* ---------------------------------------------------------------------- */
  console.log('what was sent')
  const card = (title) => page.locator('div.rounded-lg').filter({ has: page.getByRole('button', { name: new RegExp(title) }) }).last()
  check(await card('Still out there').getByText('1 of 2 seen').isVisible(), 'a card says how many have opened it')
  await page.getByRole('button', { name: /Still out there/ }).click()
  await page.waitForTimeout(600)
  check(await card('Still out there').getByText(/^Seen /).isVisible(), 'opened, it says who has seen it')
  check(await card('Still out there').getByText('Waiting').isVisible(), 'and who it is still waiting for')
  await page.getByRole('button', { name: /An hour too late/ }).click()
  await page.waitForTimeout(600)
  check(await card('An hour too late').getByText('Missed').isVisible(), 'past its time and unopened is missed, not waiting')
  check((await card('An hour too late').getByRole('button', { name: /Recall/ }).count()) === 0, 'and there is nothing left of it to recall')
  await page.getByRole('button', { name: /Still out there/ }).scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 260))
  await page.waitForTimeout(2200) // and the toast from the last send has gone
  await page.screenshot({ path: `${out}/sent-light.png` })

  await card('Still out there').getByRole('button', { name: 'Recall this notice' }).click()
  check(await card('Still out there').getByText(/The 1 who has not opened it never will\. The 1 who has already did\./).isVisible(), 'recalling says what it can and cannot take back')
  check(recalls.length === 0, 'and asks before it does anything')
  await card('Still out there').getByRole('button', { name: 'Recall', exact: true }).click()
  await page.waitForSelector('text=Recalled', { timeout: 6000 })
  check(recalls.at(-1) === standing.id, 'confirmed, it recalls that notice')
  await page.waitForTimeout(800)
  check((await page.getByRole('button', { name: /Still out there/ }).count()) === 0, 'and it is gone from the list')

  /* ---------------------------------------------------------------------- */
  console.log('people')
  await chip('People').click()
  await page.waitForSelector('text=At a glance', { timeout: 6000 })
  // Inside the first card only: "Accounts" is also the heading of the list under it.
  const glanceCard = page.locator('section').filter({ hasText: 'At a glance' }).first().locator('div.rounded-lg')
  const glance = (label) =>
    glanceCard.locator('div.flex.items-baseline').filter({ has: page.getByText(label, { exact: true }) }).locator('span').last()
  check((await glance('Accounts').innerText()) === '6', 'six accounts')
  check((await glance('In the app now').innerText()) === '2', 'two in the app')
  check((await glance('Opened it this week').innerText()) === '4', 'four opened it this week')
  check((await glance('Address not confirmed').innerText()) === '1', 'one unconfirmed')
  const rows = page.getByRole('button', { name: /^Write a notice to |, not confirmed$/ })
  const order = await rows.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))
  check(/owner@|brewing@/.test(order[0]) && /owner@|brewing@/.test(order[1]) && /away@/.test(order[2]), 'in the app first, then most recently seen')
  check(await page.getByText('Opened 5 h ago').isVisible(), 'with when each was last here')
  check(await page.getByText(/Not seen yet/).first().isVisible(), 'or that it has not been seen')
  check(await page.getByRole('button', { name: 'unconfirmed@example.com, not confirmed' }).isDisabled(), 'an unconfirmed address cannot be written to')
  await page.evaluate(() => localStorage.setItem('brew:theme', 'dark'))
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
  await page.waitForTimeout(2200) // the "Recalled" toast has gone
  await page.screenshot({ path: `${out}/people-dark.png` })
  await page.evaluate(() => {
    localStorage.removeItem('brew:theme')
    document.documentElement.dataset.theme = 'light'
  })

  await page.getByRole('button', { name: 'Write a notice to brewing@example.com' }).click()
  await page.waitForSelector('text=New notice', { timeout: 6000 })
  check(await pressed('Choose people'), 'a row opens a notice to chosen people')
  check((await page.getByRole('checkbox', { name: /brewing@example.com/ }).getAttribute('aria-checked')) === 'true', 'with that person chosen')
  check((await page.getByRole('checkbox', { name: /away@example.com/ }).getAttribute('aria-checked')) === 'false', 'and only that person')
  check((await page.getByLabel('Title').inputValue()) === 'Have a look at this', 'without losing what was being written')

  /* ---------------------------------------------------------------------- */
  console.log('the server says no')
  peopleStatus = 403
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('text=New notice', { timeout: 10000 })
  await chip('People').click()
  check(
    await page.getByText('This account is not an admin.').waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false),
    'a refusal is said in words, not left as a spinner',
  )
} finally {
  await page.evaluate(() => localStorage.removeItem('brew:theme')).catch(() => {})
  await browser.close()
}

console.log(failures ? `\n${failures} failed` : '\nthe admin screen behaves')
process.exit(failures ? 1 : 0)
