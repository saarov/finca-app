/**
 * A queued brew goes to the account that saved it, and to nobody else; and
 * signing out leaves the next person nothing of the last one.
 *
 * The queue (src/lib/queue.ts) holds brews that could not reach the server.
 * It outlives a sign-out, so it can be holding one person's brew when another
 * signs in, and it used to send it for whoever that was. This plants that
 * situation rather than staging it with two accounts: three records go
 * straight into the queue, one stamped with the e2e account, one with an
 * account that does not exist, and one with no owner at all, which is what a
 * record queued before v1.19.1 looks like.
 *
 * Nothing is saved. Every write a replay makes (the row, and the photo
 * before it) is answered here, and what is checked is what the app tried to
 * send: which records, under which account, into whose folder. The one brew
 * it makes through the app is "saved" with the connection cut, which is the
 * only way a record gets into the queue by itself.
 *
 * What it cannot say: that the database would refuse a row stamped for
 * somebody else (that is the policy in schema.sql, `auth.uid() = user_id`),
 * or what happens when a session ends by itself rather than by Sign out. The
 * second runs the same cleanup from the auth event, minus the brew in
 * progress, and is not exercised here.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 } })
const page = await context.newPage()
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)

/* What the app tried to write, answered here so that none of it is. */
let reachable = true
let rows = []
let uploads = []
for (const table of ['coffees', 'bags', 'brews']) {
  await page.route(`**/rest/v1/${table}*`, async (route) => {
    const request = route.request()
    if (request.method() !== 'POST') return route.continue()
    if (!reachable) return route.abort('failed')
    const body = request.postDataJSON()
    for (const row of Array.isArray(body) ? body : [body]) rows.push({ table, ...row })
    await route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' }, body: '' })
  })
}
await page.route('**/storage/v1/object/bag-photos/**', async (route) => {
  const request = route.request()
  if (request.method() !== 'POST') return route.continue()
  if (!reachable) return route.abort('failed')
  const path = new URL(request.url()).pathname.split('/bag-photos/')[1]
  uploads.push(path)
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ Key: `bag-photos/${path}`, Id: randomUUID() }),
  })
})

const store = (items) =>
  page.evaluate((entries) => {
    for (const [k, v] of Object.entries(entries)) {
      if (v === null) localStorage.removeItem(k)
      else localStorage.setItem(k, v)
    }
  }, items)
const stored = (key) => page.evaluate((k) => localStorage.getItem(k), key)

/* The queue as the app keeps it. Opened without a version: the app made it. */
const queue = () =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('brew-journal')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const all = db.transaction('pending', 'readonly').objectStore('pending').getAll()
          all.onerror = () => reject(all.error)
          all.onsuccess = () => {
            db.close()
            resolve(all.result.map((r) => ({ id: r.id, userId: r.userId ?? null })))
          }
        }
      }),
  )
const plant = (records) =>
  page.evaluate(
    (list) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('brew-journal')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('pending', 'readwrite')
          for (const { id, userId, photo } of list) {
            const record = {
              id,
              brew: { id, method: 'pourover', dose_g: 15, water_g: 240, notes: 'check-queue-owner' },
              queuedAt: Date.now(),
            }
            if (userId) record.userId = userId
            if (photo) record.brewPhoto = new Blob(['not a photo'], { type: 'image/jpeg' })
            tx.objectStore('pending').put(record)
          }
          tx.oncomplete = () => (db.close(), resolve())
          tx.onerror = () => reject(tx.error)
        }
      }),
    records,
  )
const readsKept = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('finca-reads')
        open.onerror = () => resolve(-1)
        open.onsuccess = () => {
          const db = open.result
          if (!db.objectStoreNames.contains('reads')) return db.close(), resolve(0)
          const count = db.transaction('reads', 'readonly').objectStore('reads').count()
          count.onsuccess = () => (db.close(), resolve(count.result))
          count.onerror = () => (db.close(), resolve(-1))
        }
      }),
  )

const signIn = async () => {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time', { timeout: 20000 })
}
const reload = async () => {
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('text=Target time', { timeout: 20000 })
  // The queue is sent on mount; give it its requests.
  await page.waitForTimeout(2500)
}

try {
  await page.goto(base, { waitUntil: 'networkidle' })
  await store({
    'finca:installHintSeen': '1',
    'finca:grinderHintSeen': '1',
    'brew:startDelay': '0',
    'brew:session': null,
  })
  await page.reload({ waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) await signIn()
  else await page.waitForSelector('text=Target time', { timeout: 20000 })

  const me = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))
    return JSON.parse(localStorage.getItem(key)).user.id
  })
  const stranger = randomUUID()
  const mine = randomUUID()
  const theirs = randomUUID()
  const legacy = randomUUID()

  /* ---------------------------------------------------------------------- */
  console.log('\nA queue holding three people\'s brews')
  await plant([
    { id: mine, userId: me, photo: true },
    { id: theirs, userId: stranger, photo: true },
    { id: legacy, userId: null },
  ])
  rows = []
  uploads = []
  await reload()

  const sentBrews = rows.filter((r) => r.table === 'brews')
  check(sentBrews.some((r) => r.id === mine && r.user_id === me), 'the account\'s own brew is sent, as that account')
  check(
    sentBrews.some((r) => r.id === legacy && r.user_id === me),
    'a brew from before records had owners goes to whoever is signed in',
  )
  check(!rows.some((r) => r.id === theirs), 'somebody else\'s brew is not sent at all')
  check(!rows.some((r) => r.user_id !== me), 'nothing is written under any other account')
  check(uploads.length === 1 && uploads[0].startsWith(`${me}/brews/`), 'one photo goes up, into this account\'s folder')
  check(!uploads.some((p) => p.includes(stranger)), 'nothing goes into the other account\'s folder')

  let left = await queue()
  check(
    left.length === 1 && left[0].id === theirs && left[0].userId === stranger,
    'what is left in the queue is the other person\'s brew, still theirs',
  )
  check(
    !(await page.getByRole('status').filter({ hasText: /brews? (still to send|saved here)/ }).isVisible()),
    'and it is not counted as waiting for this account',
  )

  /* ---------------------------------------------------------------------- */
  console.log('\nThe brew on the Brew tab')
  const session = JSON.parse(await stored('brew:session'))
  check(session.user === me, 'is marked with the account it belongs to')

  const withGrind = (grind, user) => {
    const next = { ...session, setup: { ...session.setup, grind }, savedAt: Date.now() }
    if (user === undefined) delete next.user
    else next.user = user
    return JSON.stringify(next)
  }
  await store({ 'brew:session': withGrind('STRANGER', stranger) })
  await reload()
  let now = JSON.parse(await stored('brew:session'))
  check(now.setup.grind !== 'STRANGER' && now.user === me, 'one left by somebody else is not restored')

  await store({ 'brew:session': withGrind('MINE', me) })
  await reload()
  now = JSON.parse(await stored('brew:session'))
  check(now.setup.grind === 'MINE', 'the account\'s own is')

  await store({ 'brew:session': withGrind('UNMARKED', undefined) })
  await reload()
  now = JSON.parse(await stored('brew:session'))
  check(now.setup.grind === 'UNMARKED', 'and so is one stored before they were marked')
  await store({ 'brew:session': null })
  await reload()

  /* ---------------------------------------------------------------------- */
  console.log('\nA save with no connection')
  reachable = false
  await page.getByRole('button', { name: /^Start/ }).first().click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: /^Stop/ }).first().click()
  await page.waitForSelector('text=Log this brew', { timeout: 10000 })
  await page.locator('div[role="dialog"]').getByRole('button', { name: 'Save brew' }).click()
  await page.waitForSelector('text=Saved on this device', { timeout: 20000 })
  left = await queue()
  const queued = left.find((r) => r.id !== theirs)
  check(left.length === 2 && queued?.userId === me, 'is queued under the account that made it')
  // The pill counts when it next tries to send, which coming back to the app
  // is one of the moments for. Still no connection, so the brew stays queued.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const banner = page.getByRole('status').filter({ hasText: /brew/ })
  await banner.waitFor({ timeout: 8000 }).catch(() => {})
  const said = (await banner.textContent().catch(() => '')) ?? ''
  check(/\b1 brew\b/.test(said), `and counted as one, not two ("${said.trim()}")`)

  reachable = true
  rows = []
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForTimeout(3000)
  check(
    rows.some((r) => r.table === 'brews' && r.id === queued?.id && r.user_id === me),
    'it is sent when the connection is back, as that account',
  )
  left = await queue()
  check(left.length === 1 && left[0].id === theirs, 'leaving only the other person\'s behind')

  /* ---------------------------------------------------------------------- */
  console.log('\nSigning out')
  await store({ 'scale:curve': JSON.stringify({ startedAt: 1, steps: [] }) })
  const cachesHere = await page.evaluate(async () => {
    if (typeof caches === 'undefined') return false
    const cache = await caches.open('photos')
    await cache.put('/storage/v1/object/sign/bag-photos/check.jpg', new Response('a photo'))
    return true
  })
  check((await readsKept()) > 0, '(there are kept reads to clear)')
  await page.goto(`${base}/settings`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Sign out', exact: true }).first().click()
  await page.getByPlaceholder('you@example.com').waitFor({ timeout: 15000 })
  await page.waitForTimeout(800)

  check((await stored('brew:session')) === null, 'clears the brew on the Brew tab')
  check((await stored('scale:curve')) === null, 'and its weight curve')
  check((await stored('photo:urls')) === null, 'and the signed photo addresses')
  check((await readsKept()) === 0, 'and the kept reads')
  if (cachesHere) {
    check(!(await page.evaluate(() => caches.has('photos'))), 'and the photos the service worker kept')
  } else {
    console.log('  --   no Cache Storage here (not a secure context), so the photo cache is not checked')
  }
  left = await queue()
  check(
    left.length === 1 && left[0].id === theirs && left[0].userId === stranger,
    'but not a brew still waiting for its owner',
  )

  /* ---------------------------------------------------------------------- */
  console.log('\nSigning in again')
  rows = []
  uploads = []
  // Signing out leaves the address on Settings; the Brew tab is what signIn waits for.
  await page.goto(base, { waitUntil: 'networkidle' })
  await signIn()
  await page.waitForTimeout(2500)
  check(!rows.some((r) => r.id === theirs) && uploads.length === 0, 'still sends nothing of the other person\'s')
  left = await queue()
  check(left.length === 1 && left[0].id === theirs, 'and still keeps it for them')
} finally {
  await browser.close()
}

console.log(failures ? `\n${failures} failed` : '\nAll passed')
process.exit(failures ? 1 : 0)
