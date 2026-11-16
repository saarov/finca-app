/**
 * The scale taring itself when the bean cup goes on.
 *
 * Two halves, as check-auto-stop.mjs. First the detector alone
 * (src/lib/scale/cupWatch.ts), fed scripted readings: the cup landing with a
 * bounce tares once it settles; on a scale that was not at zero too; a scoop
 * of beans weighing what the cup does, in the cup, never; the cup off and
 * back on tares again; a brewer, a cup a gram and a half off, or beans
 * trickling in never do; and a Tare pressed with the cup off is not taken
 * for the cup going on.
 *
 * Then the app, with the fake Dot and everything above it real: the cup
 * weighed in Settings, put on the scale on the Brew tab and tared with "Cup
 * tared" beside Tare, the beans weighed and offered as the dose, the cup off
 * and back on, nothing while Start is waiting for water, and nothing with the
 * switch off. Nothing is saved; the cup is forgotten at the end (it lives in
 * this browser's storage only).
 *
 * `--shots <dir>` saves the scale face as "Cup tared" shows, and the
 * Settings row. What it cannot say is how a real cup lands on a real scale:
 * the settle and the tolerance are a first guess.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { CupWatcher } from '../src/lib/scale/cupWatch.ts'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shotsAt = process.argv.indexOf('--shots')
const shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

/* The detector ------------------------------------------------------------- */

const CUP = 38.4
console.log(`\nThe detector, on scripted readings (a ${CUP} g cup)`)

/**
 * Plays a script of [ms, fn(i)] at ten readings a second. A tare in the
 * script ('tare') zeroes the fake scale and tells the watcher, as the
 * session's tare() does. Answers the times, in seconds, at which it tared.
 */
function replay(script, cup = CUP) {
  const watcher = new CupWatcher()
  let t = 0
  let offset = 0
  let last = 0
  const tares = []
  for (const step of script) {
    if (step === 'tare') {
      watcher.tared(t)
      offset = last
      continue
    }
    const [ms, fn] = step
    for (let i = 0; i < ms / 100; i++) {
      t += 100
      last = fn(i)
      const g = Math.round((last - offset) * 10) / 10
      if (watcher.feed(t, g, cup)) {
        tares.push(t / 1000)
        watcher.tared(t)
        offset = last
      }
    }
  }
  return tares
}
const hold = (g, ms, noise = 0.05) => [ms, (i) => g + Math.sin(i * 1.7) * noise]
// A cup put down: over by a few grams as it lands, a wobble, then still.
const land = (from, to) => [600, (i) => (i < 2 ? from + (to - from) * 0.5 : to + [4, -2.5, 1.2, -0.4][i - 2] || to)]
const ramp = (from, to, ms) => [ms, (i) => from + ((to - from) * i) / (ms / 100)]

let tares = replay([hold(0, 2000), land(0, CUP), hold(CUP, 3000)])
check(tares.length === 1 && tares[0] > 2.6 && tares[0] < 3.6, `the cup landing with a bounce tares once it settles (${tares.join(', ')} s)`)
tares = replay([hold(0.3, 2000), land(0.3, 0.3 + CUP), hold(0.3 + CUP, 3000)])
check(tares.length === 1, 'and on a scale reading 0.3 g, not zero')
tares = replay([hold(212, 2000), land(212, 212 + CUP), hold(212 + CUP, 3000)])
check(tares.length === 1, 'and on top of an empty server')
tares = replay([hold(0, 2000), land(0, CUP + 0.4), hold(CUP + 0.4, 3000)])
check(tares.length === 1, 'a cup 0.4 g heavier than it was (chaff, a damp rinse) is still the cup')
tares = replay([hold(0, 2000), land(0, CUP + 1.5), hold(CUP + 1.5, 3000)])
check(tares.length === 0, 'one 1.5 g off is not')
tares = replay([hold(0, 2000), land(0, 310), hold(310, 3000)])
check(tares.length === 0, 'nor a brewer')
tares = replay([hold(0, 2000), land(0, CUP), hold(CUP, 2000), hold(CUP, 2000), ramp(CUP, CUP + CUP, 600), hold(2 * CUP, 3000)])
check(tares.length === 1, 'a scoop of beans weighing what the cup does, into the cup, is never zeroed away')
tares = replay([hold(0, 2000), land(0, CUP), hold(CUP, 2000), ramp(CUP, CUP + 18, 4000), hold(CUP + 18, 2000), land(CUP + 18, 0), hold(0, 3000), land(0, CUP), hold(CUP, 3000)])
check(tares.length === 2, `the cup off with its beans and back on empty tares it again (${tares.join(', ')} s)`)
tares = replay([hold(0, 2000), [8000, (i) => (i * 0.6) % 3 < 1.5 ? i * 0.05 : i * 0.05]])
check(tares.length === 0, 'beans trickling in on an empty scale never do')
tares = replay([hold(0, 2000), land(0, -CUP), hold(-CUP, 2000), 'tare', hold(-CUP, 3000)])
check(tares.length === 0, 'a Tare pressed with the cup off is not taken for the cup going on')

/* The app ------------------------------------------------------------------- */

console.log('\nIn the app, with the fake Dot')
const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['Pixel 7'], viewport: { width: 412, height: 915 } })
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)
await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  if (!sessionStorage.getItem('cleared')) {
    localStorage.setItem(
      'brew:session',
      JSON.stringify({
        setup: { method: 'pourover', doseG: 15, ratio: 16, targetS: 180, useTarget: true, tempC: 94, grind: '', useStages: false, timedStages: true, linkPours: false, iced: false, icePct: 30, stages: [], recipeId: null },
        timer: { status: 'idle' },
        savedAt: Date.now(),
      }),
    )
    localStorage.removeItem('scale:curve')
    localStorage.removeItem('scale:cup')
    sessionStorage.setItem('cleared', '1')
  }

  // The Dot: weight frames as soon as notifications start, tare on 03 0D.
  const state = { grams: 0, offset: 0, emitting: null, tares: 0 }
  window.__scale = state
  const device = new EventTarget()
  const service = { device, uuid: '0000fff0-0000-1000-8000-00805f9b34fb' }
  const characteristic = (uuid, properties, extra = {}) =>
    Object.assign(new EventTarget(), { uuid, service, value: null, properties, getDescriptors: async () => [], ...extra })
  const frame = (cls, type, payload) => [0xa5, 0x5a, cls, type, payload.length >> 8, payload.length & 0xff, ...payload, 0, 0]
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
  const write = async (dv) => {
    const bytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength))
    if (bytes[2] === 0x03 && bytes[3] === 0x0d) {
      state.offset = state.grams
      state.tares += 1
      send(frame(0x03, 0x0d, [0x01]))
    }
  }
  const command = characteristic(
    '0000fff2-0000-1000-8000-00805f9b34fb',
    { write: false, writeWithoutResponse: true },
    { writeValueWithResponse: async () => { throw new DOMException('no', 'NotSupportedError') }, writeValueWithoutResponse: write },
  )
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
    getPrimaryService: async () =>
      Object.assign(service, { getCharacteristic: async (u) => (u === notify.uuid ? notify : command) }),
  }
  Object.assign(device, { id: 'dot-test', name: 'TIMEMORE_Dot_TEST', gatt })
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      getAvailability: async () => true,
      requestDevice: async () => device,
      getDevices: async () => [device],
      addEventListener() {},
      removeEventListener() {},
    },
  })
})

const setGrams = (g) => page.evaluate((v) => (window.__scale.grams = v), g)
const taresSent = () => page.evaluate(() => window.__scale.tares)
// The cup landing on the plate, a few grams over and back, then still.
const putDown = async (from, to) => {
  for (const g of [from + (to - from) * 0.5, to + 4, to - 2.5, to + 1.2, to - 0.4, to]) {
    await setGrams(g)
    await page.waitForTimeout(100)
  }
}
const reading = async () =>
  parseFloat((await page.locator('section[aria-label="Scale"] .font-display').first().innerText()).replace(/[^\d.-]/g, ''))
const cupNote = page.locator('section[aria-label="Scale"] [role="status"]')

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Timemore Black Mirror Dot' }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })

// Weighing the cup: something left on the scale, tared away, then the cup.
await setGrams(0)
await page.waitForTimeout(400)
check(await page.getByRole('button', { name: 'Put the cup on' }).isDisabled(), 'Settings asks for the cup, and will not remember 0 g')
await setGrams(3)
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Tare', exact: true }).click()
await page.waitForTimeout(400)
await putDown(3, 3 + CUP)
await page.waitForTimeout(400)
const remember = page.getByRole('button', { name: `Remember ${CUP} g` })
check(await remember.isVisible(), `the button carries the cup's weight after a tare (Remember ${CUP} g)`)
await remember.click()
const cupSwitch = page.getByRole('switch', { name: 'Tare when the bean cup goes on' })
check((await cupSwitch.getAttribute('aria-checked')) === 'true', 'remembered, with the switch on')
check(await page.getByText(`Your cup weighs ${CUP} g.`).isVisible(), 'and Settings says what it weighs')
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('scale:cup')))
check(stored?.grams === CUP && stored?.tare === true, `kept in scale:cup (${JSON.stringify(stored)})`)
if (shots) await page.locator('text=Tare when the bean cup goes on').locator('xpath=ancestor::div[2]').screenshot({ path: `${shots}/settings.png` })

// Off the scale, over to the Brew tab.
await setGrams(3)
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
await page.getByRole('button', { name: 'Tare', exact: true }).click()
await page.waitForTimeout(1200)

let before = await taresSent()
await putDown(3, 3 + CUP)
await cupNote.getByText('Cup tared').waitFor({ timeout: 3000 }).catch(() => {})
check((await taresSent()) === before + 1, 'the cup going on sends one tare')
check(await cupNote.getByText('Cup tared').isVisible(), '"Cup tared" shows beside Tare')
check(Math.abs(await reading()) < 0.2, `and the scale reads zero (${await reading()} g)`)
if (shots) await page.locator('section[aria-label="Scale"]').screenshot({ path: `${shots}/cup-tared.png` })

// The beans: 18 g in two scoops, and the dose read off them.
await setGrams(3 + CUP + 9)
await page.waitForTimeout(1200)
await setGrams(3 + CUP + 18)
await page.waitForTimeout(1200)
check(await page.getByRole('button', { name: 'Use 18 g' }).isVisible(), 'the beans alone are offered as the dose (Use 18 g)')
check(!(await cupNote.getByText('Cup tared').isVisible()), '"Cup tared" has gone a couple of seconds later')
// A scoop weighing what the cup does, on top (a big batch).
await setGrams(3 + CUP + 18 + CUP)
await page.waitForTimeout(1500)
check((await taresSent()) === before + 1, 'a scoop of beans weighing what the cup does is not zeroed away')

// Off with the beans, back on empty: tared again.
await putDown(3 + CUP + 18 + CUP, 3)
await page.waitForTimeout(1200)
before = await taresSent()
await putDown(3, 3 + CUP)
await page.waitForTimeout(1500)
check((await taresSent()) === before + 1, 'the cup off with its beans and back on empty is tared again')

// Start waiting for water: the cup is not looked for.
await putDown(3 + CUP, 3)
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(1200)
before = await taresSent()
await putDown(3, 3 + CUP)
await page.waitForTimeout(1500)
check((await taresSent()) === before, 'with Start waiting for the water, the cup is left alone (it starts the clock instead)')
// That started a brew; out without saving.
await page.getByRole('button', { name: 'Pause' }).click()
await page.getByRole('button', { name: 'Discard' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Discard' }).last().click()
await page.waitForTimeout(600)

// The switch off: nothing.
await page.getByRole('link', { name: 'Settings' }).click()
await cupSwitch.click()
check((await cupSwitch.getAttribute('aria-checked')) === 'false', 'the switch turns it off')
await putDown(3 + CUP, 3)
await page.waitForTimeout(1200)
before = await taresSent()
await putDown(3, 3 + CUP)
await page.waitForTimeout(1500)
check((await taresSent()) === before, 'and with it off, the cup going on is left alone')

await page.getByRole('button', { name: 'Weigh it again' }).click()
await page.waitForTimeout(300)
check(await page.getByText('Bean cup', { exact: true }).isVisible(), 'Weigh it again forgets the cup and asks for it afresh')
check((await page.evaluate(() => localStorage.getItem('scale:cup'))) === null, 'and scale:cup is cleared')

await page.getByRole('button', { name: 'Forget scale' }).click()
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
