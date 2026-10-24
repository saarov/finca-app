/**
 * Stopping a pour-over when the dripper comes off the scale.
 *
 * Two halves. First the detector alone (src/lib/scale/autoStop.ts), fed
 * scripted readings: swirls in the bloom and after the last pour, on the
 * scale and up to four seconds long, must never stop a brew; the dripper
 * lifted off must, back-dated to the moment it came off; a pour short of
 * the plan still arms it, a lift put back inside the hold does not stop.
 *
 * Then the app, with the fake Dot from check-repeat-suggested.mjs and
 * everything above it real: start on the first pour, a bloom swirl, the last
 * pour, a four-second swirl, and the dripper off. The log opens on its own,
 * with the time back-dated and the yield the weight before the lift (the
 * live reading is the server alone by then); Keep brewing takes it back; a
 * second lift with the dripper put back inside ten seconds resumes by
 * itself; a third, left off past ten seconds, stays stopped. Then the switch
 * in Settings turns it off.
 *
 * Nothing is saved: the brew is discarded at the end. `--shots <dir>` saves
 * the log sheet as the stop opens it. What it cannot say is
 * how a real Dot reads a real swirl. The thresholds are a first guess.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { StopWatcher } from '../src/lib/scale/autoStop.ts'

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

console.log('\nThe detector, on scripted readings (240 g of water)')
const W = 240
function replay(script) {
  const watcher = new StopWatcher()
  let t = 0
  for (const [ms, fn] of script) {
    for (let i = 0; i < ms / 100; i++) {
      t += 100
      const verdict = watcher.feed(t, fn(i), W)
      if (verdict.kind === 'stop') return { at: verdict.at / 1000, seen: t / 1000, plateau: verdict.plateauG }
    }
  }
  return null
}
const pour = (from, to, ms) => [ms, (i) => from + ((to - from) * i) / (ms / 100)]
const hold = (g, ms, noise = 0.3) => [ms, (i) => g + Math.sin(i * 1.3) * noise]
// A swirl on the scale: the reading swings hard, with a sharper dip now and then.
const swirl = (g, ms, amp) => [ms, (i) => g + Math.sin(i * 2.1) * amp + (i % 7 === 0 ? -amp * 1.5 : 0)]
const off = [500, (i) => 240 - i * 80]

let r = replay([pour(0, 45, 3000), swirl(45, 4000, 40), hold(45, 20000), pour(45, 240, 30000), swirl(240, 4000, 40), hold(240, 40000)])
check(r === null, 'a bloom swirl and a four-second swirl after the last pour never stop it')
r = replay([pour(0, 240, 30000), hold(240, 10000), [4000, (i) => ((i > 5 && i < 12) || (i > 25 && i < 32) ? 150 : 240 + Math.sin(i) * 20)], hold(240, 10000)])
check(r === null, 'nor a swirl that dips ninety grams twice')
r = replay([pour(0, 240, 30000), hold(240, 10000), hold(-160, 3000, 1), hold(240, 10000)])
check(r === null, 'nor a steady lift put back inside the hold')
r = replay([pour(0, 45, 3000), hold(45, 20000), pour(45, 240, 30000), swirl(240, 4000, 40), hold(240, 30000), off, hold(-160, 8000, 1)])
check(r !== null && Math.abs(r.at - 87.2) < 0.05 && r.seen - r.at >= 4, `the dripper off stops it, back-dated to when it came off (${r?.at}s, seen at ${r?.seen}s)`)
check(r !== null && Math.abs(r.plateau - 240) < 1, `at the level it had settled at (${r?.plateau?.toFixed(1)} g)`)
r = replay([pour(0, 225, 30000), hold(225, 10000), off, hold(-160, 8000, 1)])
check(r !== null, 'a pour a little short of the plan (225 of 240 g) still arms it')
r = replay([pour(0, 45, 3000), hold(45, 10000), [500, (i) => 45 - i * 80], hold(-160, 8000, 1)])
check(r === null, 'a lift during the bloom never stops it: nothing is watched before the last pour')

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
    // A plain pour-over: 15 g at 1:16, 240 g of water, no stages.
    localStorage.setItem(
      'brew:session',
      JSON.stringify({
        setup: { method: 'pourover', doseG: 15, ratio: 16, targetS: 180, useTarget: true, tempC: 94, grind: '', useStages: false, timedStages: true, linkPours: false, iced: false, icePct: 30, stages: [], recipeId: null },
        timer: { status: 'idle' },
        savedAt: Date.now(),
      }),
    )
    localStorage.removeItem('scale:curve')
    localStorage.removeItem('scale:autoStop')
    sessionStorage.setItem('cleared', '1')
  }

  // The Dot: weight frames as soon as notifications start, tare on 03 0D.
  const state = { grams: 0, offset: 0, emitting: null }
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
const ramp = async (from, to, ms) => {
  const steps = Math.max(1, Math.round(ms / 100))
  for (let i = 1; i <= steps; i++) {
    await setGrams(400 + from + ((to - from) * i) / steps)
    await page.waitForTimeout(100)
  }
}
const wobble = async (around, ms, amp) => {
  for (let i = 0; i < ms / 100; i++) {
    await setGrams(400 + around + Math.sin(i * 2.1) * amp + (i % 7 === 0 ? -amp * 1.5 : 0))
    await page.waitForTimeout(100)
  }
}
const clock = async () => (await page.locator('section[aria-label="Scale"] .font-display').nth(1).innerText()).trim()
const sheet = page.getByRole('dialog', { name: 'Log this brew' })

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
check(
  (await page.getByRole('switch', { name: 'Stop when the dripper comes off' }).getAttribute('aria-checked')) === 'true',
  'Settings has the switch, on',
)
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })

await setGrams(400)
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(800)
await ramp(0, 45, 2000)
await wobble(45, 4000, 30) // the bloom swirl
await ramp(45, 45, 3000)
await ramp(45, 240, 6000)
await wobble(240, 4000, 40) // the swirl after the last pour
await ramp(240, 240, 4000)
check(!(await sheet.isVisible()), 'through the bloom swirl, the last pour and a four-second swirl, nothing stops')

const lift = async () => {
  const before = await clock()
  await setGrams(400 - 160) // the dripper off: the server alone
  const liftedAt = Date.now()
  await sheet.waitFor({ timeout: 8000 })
  return { before, waited: (Date.now() - liftedAt) / 1000 }
}
let lifted = await lift()
check(lifted.waited >= 3.5, `the dripper off opens the log on its own, after the hold (${lifted.waited.toFixed(1)} s)`)
// The receipt's water row, not the readout under the clock behind the sheet.
const receipt = (await sheet.locator('button[aria-expanded]').filter({ hasText: 'g water' }).first().innerText()).replace(/\s+/g, ' ')
check(/24\d(\.\d)? g water/.test(receipt), `the yield is the weight before the lift, not the server alone (${receipt.slice(0, 60)})`)
check(await sheet.getByText('The scale stopped the clock when the dripper came off.').isVisible(), 'and the sheet says the scale stopped it')
await page.waitForTimeout(700) // the sheet finishes rising
const clear = await sheet.evaluate((el) => {
  const note = [...el.querySelectorAll('p')].find((p) => p.textContent.startsWith('The scale stopped the clock'))
  const box = note.closest('div').getBoundingClientRect()
  const receipt = note.closest('div').parentElement.querySelector('section').getBoundingClientRect()
  return { gap: Math.round(receipt.top - box.bottom) }
})
check(clear.gap >= 8, `the notice sits above the receipt, not under it (${clear.gap} px between)`)
if (shots) await page.screenshot({ path: `${shots}/stopped.png` })
check(!(await page.getByRole('button', { name: 'Pause' }).isVisible()), 'the clock is stopped')

await sheet.getByRole('button', { name: 'Keep brewing' }).click()
await sheet.waitFor({ state: 'hidden', timeout: 4000 })
await setGrams(400 + 240)
await page.waitForTimeout(1200)
const t1 = await clock()
await page.waitForTimeout(1500)
const t2 = await clock()
check(await page.getByRole('button', { name: 'Pause' }).isVisible() && t1 !== t2, `Keep brewing takes it back, the clock running (${t1} → ${t2})`)

// Settle, lift, put back inside ten seconds.
await ramp(240, 240, 4000)
lifted = await lift()
await page.waitForTimeout(2000)
await setGrams(400 + 240)
await sheet.waitFor({ state: 'hidden', timeout: 4000 }).then(
  () => check(true, 'a second lift, put back inside ten seconds, closes the log and resumes'),
  () => check(false, 'a second lift, put back inside ten seconds, closes the log and resumes'),
)
check(await page.getByRole('button', { name: 'Pause' }).isVisible(), 'with the clock running again')

// Settle, lift, and leave it off past ten seconds.
await ramp(240, 240, 4000)
lifted = await lift()
await page.waitForTimeout(11000)
await setGrams(400 + 240)
await page.waitForTimeout(1500)
check(await sheet.isVisible(), 'left off past ten seconds, putting it back no longer resumes')

// Out without saving.
await page.getByRole('button', { name: 'Close' }).click({ position: { x: 20, y: 20 } })
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Discard' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Discard' }).last().click()
await page.waitForTimeout(500)

// Off in Settings: the same lift does nothing.
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('switch', { name: 'Stop when the dripper comes off' }).click()
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
await setGrams(400)
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(800)
await ramp(0, 240, 5000)
await ramp(240, 240, 4000)
await setGrams(400 - 160)
await page.waitForTimeout(6000)
check(!(await sheet.isVisible()), 'switched off, the dripper coming off stops nothing')
await page.getByRole('button', { name: 'Pause' }).click()
await page.getByRole('button', { name: 'Discard' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Discard' }).last().click()
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('switch', { name: 'Stop when the dripper comes off' }).click()
await page.getByRole('button', { name: 'Forget scale' }).click()

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
