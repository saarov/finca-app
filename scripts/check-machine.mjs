/**
 * The espresso machine, from the page's side: a Sanremo YOU and a Timemore
 * Dot, both played by a fake `window.Capacitor` the way the iOS app's bridge
 * answers (see check-ios-native.mjs, whose Dot this borrows). `FincaMachine`
 * answers HTTP as the YOU's module does and pushes socket messages five times
 * a second; when a program is running it pours into the fake scale at
 * 2.5 g/s after four seconds of pre-infusion, and keeps dripping for a second
 * after it is stopped, which is what the lag is learned from.
 *
 * What it checks:
 *
 * - Settings: the section is there in the app, refuses an address that is
 *   not local without asking anything, and connects to a local one by
 *   asking who it is (key 105) and whether it has the commands (/api/runtime).
 * - The espresso tab: the card with the machine's figures and the program.
 * - Start runs the program and waits for the pump; the clock starts on the
 *   machine's message, there is no Pause, pressure stands under the clock.
 * - The stop goes out by weight, early by the lag, never naming group 0;
 *   the machine ending the shot opens the log; the drip teaches the lag.
 * - The save carries the shot's pressure, flow and program in the curve.
 *   The save is answered here, so nothing reaches the database.
 * - A shot started from the machine's own buttons is followed the same way.
 *
 * What it cannot say is anything about the real machine or the Swift
 * plugin. `scripts/you-sim.mjs` is the next layer down; the real machine
 * is the last.
 *
 * `--shots <dir>` saves Settings, the card, the shot and the saved shot's
 * chart in History (the brew answered here too) as screenshots.
 *
 *     node scripts/check-machine.mjs [http://localhost:5173] [--shots .shots/machine]
 */
import { chromium, devices } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { fakeRealtime } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const shotsAt = process.argv.indexOf('--shots')
const shots = shotsAt > -1 ? process.argv[shotsAt + 1] : null
const snap = async (name) => {
  if (!shots) return
  await mkdir(shots, { recursive: true })
  await page.screenshot({ path: `${shots}/${name}.png` })
}
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)

await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  localStorage.setItem('brew:startDelay', '0')

  /* The Dot ---------------------------------------------------------------- */
  const scale = { grams: 0, offset: 0, emitting: null }
  window.__scale = scale
  const DOT = '0000fff0-0000-1000-8000-00805f9b34fb'
  const NOTIFY = '0000fff1-0000-1000-8000-00805f9b34fb'
  const COMMAND = '0000fff2-0000-1000-8000-00805f9b34fb'
  const TARE = 'a55a030d000064d1'
  const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('')
  const weightFrame = (grams) => {
    const raw = Math.round(grams * 10) | 0
    const payload = [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255, 0, 0, 0, 0, 0]
    return [0xa5, 0x5a, 0x01, 0x01, 0, payload.length, ...payload, 0, 0]
  }
  const listeners = new Map()
  let nextCallback = 1
  const ble = {
    initialize: async () => ({}),
    setDisplayStrings: async () => ({}),
    requestDevice: async () => ({ deviceId: 'dot-ios', name: 'TIMEMORE_Dot_IOS' }),
    getDevices: async () => ({ devices: [{ deviceId: 'dot-ios', name: 'TIMEMORE_Dot_IOS' }] }),
    connect: async () => ({}),
    disconnect: async () => {
      clearInterval(scale.emitting)
      return {}
    },
    getServices: async () => ({
      services: [
        {
          uuid: DOT,
          characteristics: [
            { uuid: NOTIFY, properties: { notify: true } },
            { uuid: COMMAND, properties: { write: false, writeWithoutResponse: true } },
          ],
        },
      ],
    }),
    startNotifications: async (o) => {
      const key = `notification|${o.deviceId}|${o.service}|${o.characteristic}`
      clearInterval(scale.emitting)
      scale.emitting = setInterval(() => {
        listeners.get(key)?.({ value: hex(weightFrame(scale.grams - scale.offset)) })
      }, 100)
      return {}
    },
    stopNotifications: async () => {
      clearInterval(scale.emitting)
      return {}
    },
    write: async () => {
      throw new Error('Writing is not permitted.')
    },
    writeWithoutResponse: async (o) => {
      if (o.value === TARE) scale.offset = scale.grams
      return {}
    },
    removeListener: async () => ({}),
  }

  /* The YOU ---------------------------------------------------------------- */
  const PROGRAMS = ['p1', 'p2', 'p3', 'man']
  const you = {
    power: 1,
    group: 0,
    shotAt: 0,
    vol: 0,
    dripUntil: 0,
    requests: [],
    sends: [],
    socket: null,
    pour: null,
  }
  window.__you = you
  const machineListeners = new Map()
  const emit = (event, data) => machineListeners.get(event)?.(data)

  you.startShot = (group) => {
    you.group = group
    you.shotAt = Date.now()
    you.vol = 0
  }
  you.endShot = () => {
    if (you.group === 0) return
    you.group = 0
    you.dripUntil = Date.now() + 1000
  }
  // The cup: pre-infusion for four seconds, then 2.5 g/s; after a stop, a
  // second of drip at half that.
  clearInterval(you.pour)
  you.pour = setInterval(() => {
    const now = Date.now()
    if (you.group !== 0 && now - you.shotAt > 4000) scale.grams += 0.25
    else if (you.group === 0 && now < you.dripUntil) scale.grams += 0.125
  }, 100)

  const frame = () => {
    const t = (Date.now() - you.shotAt) / 1000
    const running = you.group !== 0
    const bar = running ? (t < 3 ? 3 : Math.min(9, 3 + (t - 3) * 3)) : 1
    if (running) you.vol += 0.45
    return JSON.stringify({
      status: you.power,
      description: you.power ? 'ON' : 'OFF',
      groupStatus: you.group,
      statusPhase: running ? 1 : 0,
      alarms: 0,
      warnings: 0,
      tempBoilerCoffe: 93,
      tempBolierService: 120,
      pumpServicesPress: 120,
      pumpPress: Math.round(bar * 10),
      counterVol: Math.round(you.vol * 10),
      realtimeFlow: running ? 22 : 0,
      setPressPaddle: 0,
      doses: { key1: 40, key2: 60, key3: 80, keyTea: 0 },
    })
  }

  const machine = {
    request: async ({ path, method, form }) => {
      you.requests.push({ path, method, form, at: Date.now() })
      const ok = (body) => ({ status: 200, body: JSON.stringify(body) })
      if (path === '/ajax/post' && form?.key === '105') return ok({ key: 105, name: 'YOU-TEST', fwVer: '0.14.000' })
      if (path === '/ajax/post' && form?.key === '150') {
        const status = Array(32).fill(0)
        status[12] = you.power
        status[15] = 929
        status[16] = 931
        status[18] = 120
        status[23] = 1
        return ok({ key: 150, status, settings: [1200, 930, 930, 12] })
      }
      if (path === '/api/runtime') return ok({ result: true })
      const action = path.match(/^\/api\/action\/(p1|p2|p3|man)\/(start|stop)$/)
      if (action) {
        if (action[2] === 'start') you.startShot(PROGRAMS.indexOf(action[1]) + 1)
        else you.endShot()
        return ok({ result: true })
      }
      if (path === '/api/action/on') return (you.power = 1), ok({ result: true })
      if (path === '/api/action/standby') return (you.power = 0), ok({ result: true })
      return { status: 404, body: '' }
    },
    open: async () => {
      clearInterval(you.socket)
      you.socket = setInterval(() => emit('frame', { data: frame() }), 200)
      return {}
    },
    send: async ({ data }) => {
      const message = JSON.parse(data)
      you.sends.push({ message, at: Date.now(), grams: scale.grams - scale.offset })
      if (message.key === 220 && message.value === 0 && message.id === you.group) you.endShot()
      return {}
    },
    close: async () => {
      clearInterval(you.socket)
      return {}
    },
    removeListener: async () => ({}),
  }

  const header = (name, promise, callback = []) => ({
    name,
    methods: [
      ...promise.map((m) => ({ name: m, rtype: 'promise' })),
      ...callback.map((m) => ({ name: m, rtype: 'callback' })),
    ],
  })
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } }
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'ios',
    PluginHeaders: [
      header('FincaHaptics', ['impact', 'notification']),
      header('FincaLiveActivity', ['start', 'update', 'end']),
      header('BluetoothLe', Object.keys(ble), ['addListener']),
      header('FincaMachine', ['request', 'open', 'send', 'close', 'removeListener'], ['addListener']),
    ],
    nativePromise: async (plugin, method, options) => {
      if (plugin === 'BluetoothLe') return ble[method](options)
      if (plugin === 'FincaMachine') return machine[method](options)
      return {}
    },
    nativeCallback: (plugin, method, options, callback) => {
      if (plugin === 'BluetoothLe' && method === 'addListener') listeners.set(options.eventName, callback)
      if (plugin === 'FincaMachine' && method === 'addListener') machineListeners.set(options.eventName, callback)
      return String(nextCallback++)
    },
  }
})

const you = () => page.evaluate(() => ({ ...window.__you, socket: undefined, pour: undefined }))

// The save, answered here: the row is kept for the checks and nothing is written.
let savedRow = null
await page.route('**/rest/v1/brews**', async (route) => {
  const request = route.request()
  if (request.method() !== 'POST') return route.continue()
  const body = JSON.parse(request.postData() ?? '{}')
  const row = Array.isArray(body) ? body[0] : body
  savedRow = row
  const answer = { ...row, created_at: new Date().toISOString(), bag: null }
  const single = (request.headers()['accept'] ?? '').includes('object')
  await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(single ? answer : [answer]) })
})

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')

console.log('\nSettings')
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Timemore Black Mirror Dot' }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
check(await page.locator('#machine').isVisible(), 'the app has an Espresso machine section')
const field = page.getByPlaceholder('192.168.1.40')
await field.fill('8.8.8.8')
await page.getByRole('button', { name: 'Connect', exact: true }).click()
await page.waitForTimeout(300)
check(
  await page.getByText('isn’t an address on the local network').isVisible(),
  'an address off the local network is refused',
)
check((await you()).requests.length === 0, 'without anything being sent to it')
await field.fill('http://192.168.1.40/')
await page.getByRole('button', { name: 'Connect', exact: true }).click()
await page.getByText('YOU-TEST').waitFor({ timeout: 5000 })
const asked = (await you()).requests.map((r) => r.form?.key ?? r.path)
check(asked[0] === '105' && asked[1] === '/api/runtime', `it asks who it is, then for the commands (${asked.join(', ')})`)
check(await page.getByText('192.168.1.40', { exact: true }).isVisible(), 'and keeps the address, tidied')
await page.locator('#machine').scrollIntoViewIfNeeded()
await snap('settings')

console.log('\nThe espresso tab')
await page.getByRole('link', { name: 'Brew', exact: true }).click()
await page.getByText('Espresso', { exact: true }).click()
const card = page.locator('section[aria-label="Espresso machine"]')
await card.waitFor({ timeout: 5000 })
await card.getByText('Group').waitFor({ timeout: 5000 })
check(await card.getByText('92.9°').isVisible().catch(() => false), 'the card shows the group temperature')
check(await card.getByText('1.2 bar').isVisible().catch(() => false), 'and the steam pressure')
check(await card.getByRole('button', { name: 'P1' }).isVisible(), 'and the program to run')
check(!(await page.getByText('Start will only time the shot').isVisible().catch(() => false)), 'and is ready')
await card.scrollIntoViewIfNeeded()
await snap('card')
await page.evaluate(() => window.scrollTo(0, 0))

console.log('\nStart, and the shot')
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(150)
const started = (await you()).requests.find((r) => r.path === '/api/action/p1/start')
check(Boolean(started), 'Start runs P1 on the machine')
await page.getByRole('button', { name: 'Stop', exact: true }).waitFor({ timeout: 4000 })
check(!(await page.getByRole('button', { name: 'Pause' }).isVisible()), 'the clock runs on the pump, with no Pause')
check(!(await card.isVisible()), 'the card folds away')
await page.waitForTimeout(3500)
const shotText = await page.getByRole('group', { name: 'Shot' }).innerText().catch(() => '')
check(/bar/.test(shotText), `pressure stands under the clock (${shotText.replace(/\s+/g, ' ')})`)
await snap('shot')

console.log('\nStopped by weight')
await page.getByRole('heading', { name: 'Log this brew' }).waitFor({ timeout: 30_000 })
const stops = (await you()).sends.filter((s) => s.message.key === 220)
check(stops.length === 1, `one stop was sent (${stops.length})`)
check(stops.every((s) => s.message.id !== 0 && s.message.value === 0), 'naming the running group, never 0')
const atStop = stops[0]?.grams ?? 0
check(atStop > 33 && atStop < 35, `a second early, at ${atStop.toFixed(1)} g of 36 g, flowing at 2.5 g/s`)
check(await page.getByRole('heading', { name: 'Log this brew' }).isVisible(), 'the machine ending the shot opens the log')
await page.waitForTimeout(4000)
const lag = await page.evaluate(() => JSON.parse(localStorage.getItem('machine:lag') ?? '{}'))
// 1.25 g came after a stop at 2.5 g/s: a lag of half a second, and the
// next shot's moves from 1.0 part of the way there, to 0.8.
check(typeof lag.p1 === 'number' && Math.abs(lag.p1 - 0.8) < 0.08, `the drip after it teaches the lag (p1: 1.00 → ${lag.p1?.toFixed(2)} s)`)

console.log('\nThe save')
await page.getByRole('button', { name: 'Save brew' }).click()
await page.waitForTimeout(1500)
const curve = savedRow?.weight_curve
check(Boolean(curve), 'a curve is saved')
check(curve?.prog === 'p1', `with the program (${curve?.prog})`)
check(Array.isArray(curve?.bar) && Math.max(...curve.bar.map((v) => v ?? 0)) >= 8.9, 'the pressure, up to nine bar')
check(Array.isArray(curve?.mf) && curve.mf.length === curve.bar.length, 'and the flow, step for step')
check(Array.isArray(curve?.g) && curve.g.some((v) => v !== null), 'beside the weights')

if (shots && savedRow) {
  // The saved shot, opened in History: the brew is answered from the row
  // that was saved, so this is the chart a real save would draw.
  await page.route(`**/rest/v1/brews?*id=eq.${savedRow.id}*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...savedRow, user_id: 'x', created_at: new Date().toISOString(), bag: null }),
    }),
  )
  await page.goto(`${base}/history/${savedRow.id}`, { waitUntil: 'networkidle' })
  await page.getByText('Shot', { exact: true }).first().waitFor({ timeout: 8000 }).catch(() => undefined)
  await page.waitForTimeout(800)
  const chart = page.locator('svg[role="img"]').first()
  if (await chart.isVisible().catch(() => false)) {
    await chart.scrollIntoViewIfNeeded()
    await page.evaluate(() => window.scrollBy(0, 120))
  }
  check(await chart.isVisible().catch(() => false), 'the saved shot opens in History with its chart')
  await snap('history')
}

console.log('\nA shot from the machine’s own buttons')
await page.getByRole('link', { name: 'Brew', exact: true }).click()
await page.waitForTimeout(800)
const stopsBefore = (await you()).sends.filter((s) => s.message.key === 220).length
await page.evaluate(() => window.__you.startShot(4))
await page.getByRole('button', { name: 'Stop', exact: true }).waitFor({ timeout: 3000 })
check(true, 'the clock starts when the machine starts')
await page.waitForTimeout(1500)
await page.evaluate(() => window.__you.endShot())
await page.getByRole('heading', { name: 'Log this brew' }).waitFor({ timeout: 3000 })
check(true, 'and stops, with the log open, when the machine stops')
const manualStops = (await you()).sends.filter((s) => s.message.key === 220).length - stopsBefore
check(manualStops === 0, `with no stop of its own sent for a shot under the target (${manualStops})`)

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
