/**
 * The pictures in announcements/recipe-library.html, made from the app itself.
 *
 *   node announcements/make-images.mjs            capture the screens, then compose
 *   node announcements/make-images.mjs --compose  compose again from the last capture
 *
 * Needs the dev server on :5173. It signs in to the e2e account and answers
 * the library and brew requests itself, the way scripts/check-library.mjs
 * does, and pretends to be a Timemore Dot the way scripts/check-swirl.mjs
 * does, so nothing is saved and no scale is needed. The weight on the scale
 * screen is therefore a scripted pour, on the real screen.
 *
 * Captures land in .shots/email/ (ignored). The finished pictures land in
 * public/email/, because an email can only show a picture that is on the web:
 * they exist for a reader once the site has been deployed with them in it, and
 * scripts/announce.mjs refuses to send before that.
 *
 * JPEG and not PNG, and that matters: the service worker precaches every PNG
 * in the build (globPatterns in vite.config.ts), so a PNG here would be
 * downloaded onto every phone that has Finca, for a page nobody opens there.
 * Every background is painted in, never transparent, since a mail client's
 * dark mode recolours the email around a picture and not the picture.
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { fakeRealtime } from '../scripts/support.mjs'
import { libraryRows } from '../scripts/library/recipes.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const RAW = `${ROOT}.shots/email`
const OUT = `${ROOT}public/email`
const base = 'http://localhost:5173'
await mkdir(RAW, { recursive: true })
await mkdir(OUT, { recursive: true })
const browser = await chromium.launch()

if (!process.argv.includes('--compose')) await capture()
await compose()
await browser.close()

async function capture() {
  const raw = await readFile(`${ROOT}.e2e.local`, 'utf8')
  const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
  const context = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width: 393, height: 852 }, colorScheme: 'dark', serviceWorkers: 'block' })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
  await fakeRealtime(page)
  await page.addInitScript(setUp)

  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  const rows = libraryRows()
  for (const [table, body] of [['library_recipes', rows], ['recipes', []], ['brews', []]]) {
    await page.route(`**/rest/v1/${table}*`, (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: cors })
        : route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }))
  }

  const shot = async (name) => {
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${RAW}/${name}.png` })
    console.log('  ' + name)
  }

  await page.goto(base, { waitUntil: 'networkidle' })
  if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
    await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
    await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  }
  await page.waitForSelector('text=Target time')

  await page.goto(`${base}/recipes`, { waitUntil: 'networkidle' })
  await shot('library')
  await page.goto(`${base}/recipes?view=champions`, { waitUntil: 'networkidle' })
  await shot('champions')
  // One whose page has a drawing: the photographs are licensed for the app's
  // own credit line, which an email picture would crop away.
  await page.goto(`${base}/recipes/${rows.find((r) => r.name === 'Matt Winton').id}`, { waitUntil: 'networkidle' })
  await shot('champion')

  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Suggest a recipe/ }).click()
  await page.getByRole('button', { name: 'Sweetness' }).click()
  await shot('suggest')

  // The scale, mid second pour. Real time, because the clock is a real clock.
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Timemore Black Mirror Dot' }).click()
  await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
  await page.getByRole('link', { name: 'Brew' }).click()
  await page.locator('section[aria-label="Scale"]').waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForTimeout(1000)
  const began = Date.now()
  const pour = async (from, to, ms) => {
    const t0 = Date.now()
    for (let k = 0; k < 1; ) {
      k = Math.min(1, (Date.now() - t0) / ms)
      await page.evaluate((v) => (window.__scale.grams = v), 400 + from + (to - from) * k)
      await page.waitForTimeout(80)
    }
  }
  const until = (s) => page.waitForTimeout(Math.max(0, began + s * 1000 - Date.now()))
  await pour(0, 45, 7000)
  await until(45.5)
  await pour(45, 140, 13000)
  await until(80.5)
  const last = pour(140, 240, 14000)
  await page.waitForTimeout(7000)
  await page.screenshot({ path: `${RAW}/scale.png` })
  console.log('  scale')
  await last
  await page.getByRole('button', { name: 'Pause' }).click().catch(() => {})
  await context.close()
}

/** Runs in the page before the app: hints seen, dark, a plan, and a pretend Dot. */
function setUp() {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  localStorage.setItem('finca:librarySeen', '1')
  localStorage.setItem('brew:theme', 'dark')
  localStorage.setItem('brew:planView', 'graph')
  if (!sessionStorage.getItem('planned')) {
    const stage = (id, label, atS, waterPct) => ({ id, label, atS, waterPct })
    localStorage.setItem('brew:session', JSON.stringify({
      setup: {
        method: 'pourover', doseG: 15, ratio: 16, targetS: 170, useTarget: true, tempC: 93, grind: '',
        useStages: true, timedStages: true, linkPours: false, iced: false, icePct: 30, recipeId: null,
        stages: [stage('bloom', 'Bloom', 0, 0.1875), stage('pour1', 'First pour', 45, 140 / 240), stage('pour2', 'Second pour', 80, 1), stage('drawdown', 'Drawdown', 115, null)],
      },
      timer: { status: 'idle' },
      savedAt: Date.now(),
    }))
    sessionStorage.setItem('planned', '1')
  }
  const state = { grams: 400, offset: 0, emitting: null }
  window.__scale = state
  const device = new EventTarget()
  const service = { device, uuid: '0000fff0-0000-1000-8000-00805f9b34fb' }
  const characteristic = (uuid, properties, extra = {}) =>
    Object.assign(new EventTarget(), { uuid, service, value: null, properties, getDescriptors: async () => [], ...extra })
  const frame = (cls, type, p) => [0xa5, 0x5a, cls, type, p.length >> 8, p.length & 0xff, ...p, 0, 0]
  const weightFrame = (grams) => {
    const r = Math.round(grams * 10) | 0
    return frame(0x01, 0x01, [(r >>> 24) & 255, (r >>> 16) & 255, (r >>> 8) & 255, r & 255, 0, 0, 0, 0, 0])
  }
  const notify = characteristic('0000fff1-0000-1000-8000-00805f9b34fb', { notify: true })
  const send = (bytes) => {
    notify.value = new DataView(Uint8Array.from(bytes).buffer)
    notify.dispatchEvent(new Event('characteristicvaluechanged'))
  }
  Object.assign(notify, {
    startNotifications: async () => {
      clearInterval(state.emitting)
      state.emitting = setInterval(() => send(weightFrame(state.grams - state.offset)), 100)
      return notify
    },
    stopNotifications: async () => clearInterval(state.emitting),
  })
  const command = characteristic('0000fff2-0000-1000-8000-00805f9b34fb', { write: false, writeWithoutResponse: true }, {
    writeValueWithResponse: async () => { throw new DOMException('no', 'NotSupportedError') },
    writeValueWithoutResponse: async (dv) => {
      const bytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength))
      if (bytes[2] === 0x03 && bytes[3] === 0x0d) {
        state.offset = state.grams
        send(frame(0x03, 0x0d, [0x01]))
      }
    },
  })
  const gatt = {
    connected: false,
    device,
    connect: async () => ((gatt.connected = true), gatt),
    disconnect: () => {
      gatt.connected = false
      clearInterval(state.emitting)
      device.dispatchEvent(new Event('gattserverdisconnected'))
    },
    getPrimaryServices: async () => [Object.assign(service, { getCharacteristics: async () => [notify, command] })],
    getPrimaryService: async () => Object.assign(service, { getCharacteristic: async (u) => (u === notify.uuid ? notify : command) }),
  }
  Object.assign(device, { id: 'dot-test', name: 'TIMEMORE_Dot_TEST', gatt })
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { getAvailability: async () => true, requestDevice: async () => device, getDevices: async () => [device], addEventListener() {}, removeEventListener() {} },
  })
}

async function compose() {
  const img = async (n) => `data:image/png;base64,${(await readFile(`${RAW}/${n}.png`)).toString('base64')}`
  const [library, champion, scale, suggest] = await Promise.all(['library', 'champion', 'scale', 'suggest'].map(img))
  const page = await browser.newPage({ viewport: { width: 600, height: 520 }, deviceScaleFactor: 2 })
  const phone = (src, w, style) =>
    `<div class="p" style="width:${w}px;border-radius:${w * 0.15}px;padding:${w * 0.026}px;${style}"><img src="${src}" style="border-radius:${w * 0.125}px"></div>`
  const make = async (name, height, ground, body) => {
    await page.setViewportSize({ width: 600, height })
    await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;width:600px;height:${height}px;overflow:hidden;position:relative;background:${ground}}
      .p{position:absolute;background:#0a0705;box-shadow:0 0 0 1px #5a4a3e,0 26px 60px rgba(0,0,0,.6)}.p img{display:block;width:100%}</style>${body}`)
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 84 })
    console.log('  public/email/' + name + '.jpg')
  }
  // The headline is in the picture, where it would rather be live text. Gmail's
  // dark mode turns a dark cell pale and leaves the picture under it dark, so
  // the first test arrived as a white box standing on a black one. Inside the
  // picture the opening looks the same everywhere, and the alt text carries the
  // words when pictures are blocked. The three grounds are dark for the same
  // reason: a dark picture sits well on a page of either colour, a pale one
  // glares in the dark.
  const icon = `data:image/png;base64,${(await readFile(`${ROOT}public/icon-192.png`)).toString('base64')}`
  const face = "ui-rounded,'SF Pro Rounded','Hiragino Maru Gothic ProN',system-ui,sans-serif"
  await make('champion-top', 800, 'radial-gradient(460px 380px at 50% 72%, #7a3b1a 0%, #3a1d10 48%, #120d0a 100%)',
    `<div style="position:absolute;inset:0;text-align:center;font-family:${face};color:#fbf5ec">
      <div style="margin-top:38px;display:flex;justify-content:center;align-items:center;gap:12px;font-size:26px;font-weight:600"><img src="${icon}" style="width:38px;height:38px;border-radius:10px">Finca</div>
      <div style="margin-top:44px;font:700 17px/22px -apple-system,sans-serif;letter-spacing:2.6px;color:#e3bd66">NEW: THE RECIPE LIBRARY</div>
      <div style="margin-top:14px;font-size:69px;line-height:73px;font-weight:600;letter-spacing:-2px">Brew like a<br>world champion.</div></div>` +
    phone(library, 196, 'left:34px;top:416px;transform:rotate(-7deg)') +
    phone(scale, 196, 'right:34px;top:416px;transform:rotate(7deg)') +
    phone(champion, 236, 'left:182px;top:350px'))
  // A piece of the sheet rather than a phone: the choice of cup is two thirds
  // of the way down it, and at a phone's size nobody could read it.
  await make('champion-cup', 350, 'radial-gradient(440px 320px at 50% 100%, #b45a2a 0%, #4a2413 60%, #2a160d 100%)',
    `<div style="position:absolute;left:82px;top:36px;width:436px;height:318px;border-radius:28px 28px 0 0;background:#120d0a url(${suggest}) 0 -496px/436px auto;box-shadow:0 0 0 1px #6a4a36,0 18px 50px rgba(0,0,0,.5)"></div>`)
  await make('champion-pour', 470, 'radial-gradient(440px 380px at 50% 100%, #4d83ae 0%, #1f3a50 60%, #14232f 100%)',
    phone(scale, 260, 'left:170px;top:36px'))
  await page.close()
}
