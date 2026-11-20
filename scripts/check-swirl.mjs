/**
 * Swirls, read off the scale: the bloom's and the one after the last pour.
 *
 * Three parts. The detector alone (src/lib/scale/swirl.ts) on scripted
 * readings: a wobble of a few grams or of forty is a swirl, in the bloom or
 * at the end and named for which; the brewer lifted off and put back is one
 * too; a pour, a pulsed pour, a knock of the counter and the dripper coming
 * off for good are not, and a wobble between the two windows is not one of
 * the two. Then the two pure pieces beside it: the curve drawn straight
 * through a swirl and keeping it through storage, and when a plan asks for a
 * nudge (src/lib/swirlNudge.ts).
 *
 * Then the app, with the fake Dot and everything above it real, on a short
 * suggested-style plan whose bloom and drawdown both say to swirl. One brew
 * swirled as told: the tab says which swirl it saw while it is still going,
 * the flow holds at zero through it, the graph gets a mark for each, the
 * curve in storage is level where the reading was thrown about, and nothing
 * nudges. One brew not swirled: the nudge comes in the bloom, a lift put
 * back answers it, and the nudge in the drawdown comes and goes by itself.
 *
 * Nothing is saved: both brews are discarded. `--shots <dir>` keeps a picture
 * of each state. What it cannot say is how a real scale reads a real swirl;
 * the fake one swings exactly as told. The thresholds are a first guess.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'
import { SwirlWatcher, swirlKind, swirlWindows } from '../src/lib/scale/swirl.ts'
import { CurveRecorder, asWeightCurve } from '../src/lib/scale/curve.ts'
import { afterPours, pourSettledS, swirlNudges } from '../src/lib/swirlNudge.ts'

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

console.log('\nThe detector, on scripted readings (240 g of water: bloom to 45, then 140, then 240)')
const windows = swirlWindows([45, 140, 240], 240)
function replay(script) {
  const watcher = new SwirlWatcher()
  const out = { seen: [], swirls: [] }
  let t = 0
  for (const [ms, fn] of script) {
    for (let i = 0; i < ms / 100; i++) {
      t += 100
      const v = watcher.feed(t, fn(i))
      if (v.kind === 'swirling' && v.fresh) out.seen.push({ at: t / 1000, kind: swirlKind(v.levelG, windows) })
      if (v.kind === 'swirl') {
        out.swirls.push({ s: v.startAt / 1000, e: v.endAt / 1000, kind: swirlKind(v.levelG, windows), told: v.told, at: t / 1000 })
      }
    }
  }
  return out
}
const pour = (from, to, ms) => [ms, (i) => from + ((to - from) * i) / (ms / 100)]
const hold = (g, ms, noise = 0.3) => [ms, (i) => g + Math.sin(i * 1.3) * noise]
// A swirl on the scale, as check-auto-stop.mjs has it: the reading swings, with a sharper dip now and then.
const swirl = (g, ms, amp) => [ms, (i) => g + Math.sin(i * 2.1) * amp + (i % 7 === 0 ? -amp * 1.5 : 0)]
// A pour in pulses: a second of water, a second of none, with the stream's own jitter.
const pulsed = (from, to, ms) => [ms, (i) => from + ((to - from) * Math.floor(i / 10)) / (ms / 1000) + Math.sin(i * 1.7) * 0.6]
const kinds = (r) => r.swirls.map((w) => w.kind).join(',')
// Swirled with the brewer in the hand, still resting on the scale: the hand takes weight, so the reading only ever dips.
const held = (g, ms, depth) => [ms, (i) => g - depth * (0.6 + 0.4 * Math.sin(i * 2.1))]

let r = replay([pour(0, 45, 3000), swirl(45, 4000, 40), hold(45, 20000), pour(45, 140, 15000), hold(140, 15000), pour(140, 240, 15000), swirl(240, 4000, 40), hold(240, 40000)])
check(kinds(r) === 'bloom,final', `a hard swirl straight after the bloom pour and one after the last: one of each (${kinds(r)})`)
check(r.seen.length === 2 && r.seen[0].at - 3 < 1.2, `said while it is still going, ${(r.seen[0]?.at - 3).toFixed(1)} s in`)
check(Math.abs(r.swirls[0].s - 3) < 0.3 && Math.abs(r.swirls[0].e - 7) < 0.5, `from where it began to where it ended (${r.swirls[0]?.s}–${r.swirls[0]?.e} s for 3–7)`)
r = replay([pour(0, 45, 3000), hold(45, 3000), swirl(45, 3000, 4), hold(45, 20000), pour(45, 240, 30000), hold(240, 5000), swirl(240, 3000, 4), hold(240, 20000)])
check(kinds(r) === 'bloom,final', `a gentle one, four grams either way, on a settled bed (${kinds(r)})`)
r = replay([pour(0, 45, 3000), swirl(45, 3000, 10), pour(45, 140, 10000), hold(140, 5000)])
check(kinds(r) === 'bloom' && r.swirls[0].e < 7.5, `a bloom swirl run straight into the next pour ends where the pour starts (${r.swirls[0]?.e} s)`)
r = replay([pour(0, 45, 3000), hold(45, 5000), hold(-150, 3000, 0.2), hold(45, 10000)])
check(kinds(r) === 'bloom' && !r.swirls[0].told && Math.abs(r.swirls[0].e - r.swirls[0].s - 3) < 0.3, 'lifted off for three seconds in the bloom and put back: a swirl, known once it is back')
r = replay([pour(0, 240, 30000), hold(240, 5000), hold(-150, 3000, 0.2), hold(240, 10000)])
check(kinds(r) === 'final', 'and the same after the last pour is the final one')

// The owner's bloom: swirled the instant the kettle lifts, water still standing in the cone.
r = replay([pour(0, 45, 4000), hold(-150, 2500, 0.2), hold(45, 20000)])
check(kinds(r) === 'bloom', `lifted off the moment the bloom pour ends, with nothing yet held still: still the bloom swirl (${kinds(r) || 'missed'})`)
r = replay([pour(0, 45, 4000), held(45, 3000, 90), hold(45, 20000)])
check(kinds(r) === 'bloom' && r.seen.length === 1 && r.seen[0].at - 4 < 1, `swirled in the hand the moment it ends, the reading dipping 90 g: the bloom swirl, said ${(r.seen[0]?.at - 4).toFixed(1)} s in (${kinds(r) || 'missed'})`)
r = replay([pour(0, 240, 30000), hold(240, 3000), held(240, 3000, 40), hold(240, 20000)])
check(kinds(r) === 'final' && r.seen.length === 1, 'and in the hand at the end, said while it is going rather than once it is put down')
r = replay([pour(0, 45, 3000), hold(45, 27000), pour(45, 140, 15000), hold(140, 15000), pulsed(140, 240, 15000), hold(240, 60000)])
check(r.seen.length === 0 && r.swirls.length === 0, 'a whole brew with no swirl, the last pour in pulses: nothing')
r = replay([pour(0, 45, 3000), hold(45, 5000), [300, (i) => 45 + [30, -20, 5][i]], hold(45, 20000)])
check(r.seen.length === 0 && r.swirls.length === 0, 'a knock of the counter: nothing')
r = replay([pour(0, 240, 30000), hold(240, 5000), hold(-150, 20000, 0.2)])
check(r.swirls.length === 0, 'the dripper off and left off: not a swirl')
r = replay([pour(0, 45, 3000), hold(45, 20000), pour(45, 140, 10000), swirl(140, 3000, 10), hold(140, 10000)])
check(r.swirls.length === 1 && r.swirls[0].kind === null, 'a wobble between the two, at 140 g, is neither the bloom swirl nor the final one')
const unstaged = swirlWindows([], 240)
check(swirlKind(45, unstaged) === 'bloom' && swirlKind(120, unstaged) === null && swirlKind(236, unstaged) === 'final' && swirlKind(3, unstaged) === null, 'with no plan the windows come from the brew water: under 35% and over 90%')

/* The curve and the nudge --------------------------------------------------- */

console.log('\nThe curve through a swirl, and when a plan nudges')
const rec = new CurveRecorder()
for (let ms = 0; ms <= 12000; ms += 100) {
  const g = ms < 3000 ? (45 * ms) / 3000 : ms < 7000 ? 45 + Math.sin(ms / 48) * 30 : 45
  rec.record(ms, g)
}
const wild = rec.steps.slice(6, 14)
rec.swirl(3000, 7000, 'bloom')
const levelled = rec.steps.slice(6, 14)
check(Math.max(...wild) - Math.min(...wild) > 20 && Math.max(...levelled) - Math.min(...levelled) <= 1.5, `the line is drawn straight through it (a spread of ${(Math.max(...wild) - Math.min(...wild)).toFixed(0)} g becomes ${(Math.max(...levelled) - Math.min(...levelled)).toFixed(1)} g)`)
const kept = asWeightCurve(JSON.parse(JSON.stringify(rec.curve())))
check(kept?.swirls?.length === 1 && kept.swirls[0].s === 3 && kept.swirls[0].e === 7 && kept.swirls[0].k === 'bloom', 'and the swirl is kept with the curve, through storage and back')
check(asWeightCurve({ v: 1, stepS: 0.5, g: [0, 1], swirls: [{ s: 5, e: 2, k: 'bloom' }, { s: 1, e: 2, k: 'spin' }, 'x'] })?.swirls === undefined, 'a swirl that makes no sense is dropped, the curve kept')
rec.trimTo(2000)
check(rec.swirls.length === 0, 'a curve trimmed back to before a swirl loses it')

const st = (id, atS, waterPct, how) => ({ id, label: id, atS, waterPct, ...(how ? { how } : {}) })
let n = swirlNudges([st('bloom', 0, 0.19, 'Swirl hard, then rest'), st('p1', 45, 0.6), st('p2', 75, 1, 'Gentle spin after'), st('dd', 105, null)], 180)
check(n.length === 2 && n[0].kind === 'bloom' && n[0].dueS === 15 && n[1].kind === 'final' && n[1].dueS === 115, `a bloom that says swirl nudges 15 s in; a spin asked for on the last pour, 10 s into the drawdown (${n.map((x) => x.dueS)})`)
n = swirlNudges([st('bloom', 0, 0.19), st('p1', 45, 0.6, 'Gentle spin after'), st('p2', 75, 1), st('dd', 105, null)], 180)
check(n.length === 0, 'a plan that asks for no swirl at the bloom or the end is never nudged, a spin on a middle pour included')
n = swirlNudges([st('bloom', 0, 0.19, 'Swirl'), st('p1', null, 1)], 180)
check(n.length === 0, 'nor a plan with no times')
// A curve at half-second steps: the bloom poured to 45 g over four seconds, then still.
const bloomCurve = [...Array.from({ length: 9 }, (_, i) => i * 5.6), ...Array(30).fill(45)]
check(pourSettledS(bloomCurve, 0.5, 45) === 5.5, `the bloom pour is over once it has stood still a second and a half (${pourSettledS(bloomCurve, 0.5, 45)} s)`)
check(pourSettledS(bloomCurve.slice(0, 10), 0.5, 45) === null, 'and not before')
n = afterPours(swirlNudges([st('bloom', 0, 0.19, 'Swirl hard'), st('p1', 45, 1), st('dd', 75, null, 'Swirl')], 120), bloomCurve, 0.5, { bloom: 45, final: 240 })
check(n[0].dueS === 8 && n[1].dueS === 85, `so the bloom nudge comes 8 s in, not 15; the final one keeps its time until its pour is in (${n.map((x) => x.dueS)})`)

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
    // A short pour-over as a suggestion would write it: 15 g at 1:16, a
    // bloom to 45 g that says to swirl, one pour to 240 g at 0:20, and a
    // drawdown from 0:30 that says to swirl again. Forty-eight seconds in
    // all, the bloom long enough that a nudge after the pour (about 0:06)
    // and the latest one allowed (0:10) are told apart.
    const stage = (id, label, atS, waterPct, more = {}) => ({ id, label, atS, waterPct, ...more })
    localStorage.setItem(
      'brew:session',
      JSON.stringify({
        setup: {
          method: 'pourover', doseG: 15, ratio: 16, targetS: 48, useTarget: true, tempC: 94, grind: '',
          useStages: true, timedStages: true, linkPours: false, iced: false, icePct: 30, recipeId: null,
          stages: [
            stage('bloom', 'Bloom', 0, 0.1875, { countdown: true, how: 'Swirl hard, then rest' }),
            stage('pour1', 'First pour', 20, 1),
            stage('drawdown', 'Drawdown', 30, null, { how: 'Gentle swirl to level the bed' }),
          ],
        },
        timer: { status: 'idle' },
        savedAt: Date.now(),
      }),
    )
    localStorage.removeItem('scale:curve')
    localStorage.removeItem('brew:planView')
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
const face = page.locator('section[aria-label="Scale"]')
const flowNow = async () => parseFloat(await face.locator('.font-display').nth(2).innerText())
// The clock reads "41.2" under a minute and "1:01.2" over.
const elapsed = async () => {
  const parts = (await face.locator('.font-display').nth(1).innerText()).trim().split(':')
  return parts.length === 2 ? Number(parts[0]) * 60 + parseFloat(parts[1]) : parseFloat(parts[0])
}
/** Swings the reading about, and reports the fastest flow shown once the swirl has had time to be seen. */
const wobble = async (around, ms, amp) => {
  let fastest = 0
  for (let i = 0; i < ms / 100; i++) {
    await setGrams(400 + around + Math.sin(i * 2.1) * amp + (i % 7 === 0 ? -amp * 1.5 : 0))
    await page.waitForTimeout(100)
    if (i >= 12) fastest = Math.max(fastest, await flowNow())
  }
  await setGrams(400 + around)
  return fastest
}
const until = async (s) => {
  while ((await elapsed()) < s) await page.waitForTimeout(100)
}
const note = (text) => face.getByRole('status').filter({ hasText: text })
const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('scale:curve') ?? 'null'))
const discard = async () => {
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.getByRole('button', { name: 'Discard' }).click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Discard' }).last().click()
  await page.waitForTimeout(600)
}
const begin = async () => {
  await setGrams(400)
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForTimeout(800)
}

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
await page.getByRole('link', { name: 'Brew' }).click()
await face.waitFor({ timeout: 15000 })

/* A brew swirled as the recipe says. */
let nudged = false
const watchNudge = setInterval(async () => {
  if (await note('Give it a swirl').isVisible().catch(() => false)) nudged = true
}, 250)
await begin()
await ramp(0, 45, 2000)
let fastest = await wobble(45, 3000, 6)
check(await note('Bloom swirl').isVisible(), 'a swirl in the bloom: the tab says "Bloom swirl" while the brewer is still moving')
check(fastest <= 1, `and the flow holds still through it (${fastest} g/s at most, on a reading swinging 15 g)`)
if (shots) await page.screenshot({ path: `${shots}/bloom-swirl.png` })
check(/First pour in \d+s/.test(await face.innerText()), 'with the countdown to the pour still beside it')
await page.waitForTimeout(5200)
check(!(await note('Bloom swirl').isVisible()) && (await face.getByText('Swirl hard, then rest').isVisible()), 'five seconds on, the line is the step again')
await until(20)
await ramp(45, 240, 5000)
await page.waitForTimeout(1000)
fastest = await wobble(240, 3000, 6)
check(await note('Final swirl').isVisible(), 'a swirl after the last pour: "Final swirl"')
await page.waitForTimeout(2200)
const marks = await page.locator('.swirl-mark').count()
check(marks === 2, `the graph has a mark for each (${marks})`)
if (shots) await page.screenshot({ path: `${shots}/two-swirls.png` })
let kept2 = await stored()
check(kept2?.swirls?.map((w) => w.k).join(',') === 'bloom,final', `both are in storage with the curve (${JSON.stringify(kept2?.swirls)})`)
const through = (w) => kept2.g.slice(Math.ceil(w.s / 0.5), Math.floor(w.e / 0.5) + 1).filter((v) => v !== null)
// Straight, not flat: the bloom swirl here begins as the pour ends, so the
// line through it carries the last of the pour up to the level. What it must
// never do is come back down, which is all the swinging reading did.
const dips = (values) => Math.max(0, ...values.slice(1).map((v, i) => values[i] - v))
check(dips(through(kept2.swirls[0])) <= 0.5 && dips(through(kept2.swirls[1])) <= 0.5, `and the curve runs straight through each, never dipping (${dips(through(kept2.swirls[0])).toFixed(1)} g and ${dips(through(kept2.swirls[1])).toFixed(1)} g, where the reading swung 15 g)`)
await page.reload({ waitUntil: 'networkidle' })
await page.waitForSelector('.swirl-mark', { timeout: 15000 }).catch(() => {})
check((await page.locator('.swirl-mark').count()) === 2, 'a reload keeps the marks')
clearInterval(watchNudge)
check(!nudged, 'swirled both times, it never asked for one')
// A reload drops a Web Bluetooth link; the brew goes, and the scale is connected again.
await page.getByRole('button', { name: 'Pause' }).click().catch(() => {})
await page.getByRole('button', { name: 'Discard' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Discard' }).last().click()
await page.waitForTimeout(600)
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Connect', exact: true }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
await page.getByRole('link', { name: 'Brew' }).click()
await face.waitFor({ timeout: 15000 })

/* A brew not swirled. */
await begin()
await ramp(0, 45, 2000)
await note('Give it a swirl').waitFor({ timeout: 12000 }).then(
  async () => check(Math.abs((await elapsed()) - 6) < 1.5, `no swirl in the bloom: "Give it a swirl" a moment after the pour stops, ${(await elapsed()).toFixed(1)} s in (about 6, where it used to wait for 10)`),
  () => check(false, 'no swirl in the bloom: "Give it a swirl"'),
)
if (shots) await page.screenshot({ path: `${shots}/nudge.png` })
// Answered in the hand: the brewer off the scale for two and a half seconds, and back.
await setGrams(400 - 160)
await page.waitForTimeout(2500)
await setGrams(400 + 45)
await note('Bloom swirl').waitFor({ timeout: 3000 }).then(
  () => check(true, 'lifted off, swirled in the hand and put back: "Bloom swirl", and the nudge is gone'),
  () => check(false, 'lifted off, swirled in the hand and put back: "Bloom swirl"'),
)
await until(20)
await ramp(45, 240, 5000)
await ramp(240, 240, 1000)
await note('Give it a swirl').waitFor({ timeout: 20000 }).then(
  async () => check(Math.abs((await elapsed()) - 29) < 1.5, `none after the last pour: asked again a moment after it stops, ${(await elapsed()).toFixed(1)} s in (about 29, where it used to wait for 40)`),
  () => check(false, 'none after the last pour: asked again'),
)
await note('Give it a swirl').waitFor({ state: 'hidden', timeout: 10000 }).then(
  async () => check((await elapsed()) < 39, 'and left alone, it goes by itself after eight seconds'),
  () => check(false, 'and left alone, it goes by itself'),
)
kept2 = await stored()
check(kept2?.swirls?.length === 1 && kept2.swirls[0].k === 'bloom', 'only the one that happened is kept')
await discard()

await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Forget scale' }).click()

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
