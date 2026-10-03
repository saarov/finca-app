/**
 * Round 41: the Timemore Black Mirror Dot.
 *
 * There is no scale in a test browser, so this one brings its own. A fake
 * `navigator.bluetooth` stands in for Chrome's, offering one device that
 * answers exactly as `lib/scale/dot.ts` says the Dot does: weight frames as
 * signed big-endian tenths of a gram, a battery frame now and then, and a tare
 * that only takes once the poll after it arrives. Some frames are delivered
 * split across two notifications and some two to a notification, because the
 * parser has to cope with both and a real radio does both.
 *
 * Everything above the fake is the real thing — the Capacitor plugin's web
 * implementation, the provider, the screens — so this walks the path someone
 * with the scale walks on Android Chrome: connect in Settings, weigh the dose
 * off it, tare, press Start and have the pour start the clock, watch the flow,
 * stop, and find the yield already measured in the save sheet.
 *
 * It does not save. Saving a brew with a curve needs `brews.weight_curve`,
 * which reaches production by hand (schema.sql), and the dev server reads
 * production. Run it with `--save` once the column is in.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { removeNewestBrews } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const save = process.argv.includes('--save')
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['Pixel 7'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))

await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')

  const uuid = (s) => `0000${s}-0000-1000-8000-00805f9b34fb`
  const TARE = [0xa5, 0x5a, 0x02, 0x04, 0x00, 0x00, 0x9a, 0x00].join()
  const POLL = [0xa5, 0x5a, 0x03, 0x0d, 0x00, 0x00, 0x64, 0xd1].join()

  const frame = (cls, type, payload) => [
    0xa5, 0x5a, cls, type, payload.length >> 8, payload.length & 0xff, ...payload, 0x00, 0x00,
  ]
  const weightFrame = (grams) => {
    const raw = Math.round(grams * 10) | 0
    return frame(0x01, 0x01, [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255, 0, 0, 0, 0, 0])
  }

  const state = { grams: 0, offset: 0, tarePending: false, writes: [], emitting: null, tick: 0 }
  window.__dot = state

  const device = new EventTarget()
  const service = { uuid: uuid('fff0'), device }
  const characteristic = (short, extra) => {
    const c = new EventTarget()
    Object.assign(c, {
      uuid: uuid(short),
      service,
      value: null,
      properties: { notify: short === 'fff1', write: short === 'fff2', writeWithoutResponse: short === 'fff2' },
      getDescriptors: async () => [],
      ...extra,
    })
    return c
  }
  const notify = characteristic('fff1', {
    startNotifications: async () => {
      const send = (bytes) => {
        notify.value = new DataView(Uint8Array.from(bytes).buffer)
        notify.dispatchEvent(new Event('characteristicvaluechanged'))
      }
      state.emitting = setInterval(() => {
        state.tick += 1
        const w = weightFrame(state.grams - state.offset)
        if (state.tick % 7 === 0) {
          // Split across two notifications.
          send(w.slice(0, 5))
          send(w.slice(5))
        } else if (state.tick % 11 === 0) {
          // Two to one, the second a battery frame.
          send([...w, ...frame(0x01, 0x05, [0x02, 82])])
        } else {
          send(w)
        }
      }, 100)
      return notify
    },
    stopNotifications: async () => clearInterval(state.emitting),
  })
  const write = async (dv) => {
    const bytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength)).join()
    state.writes.push(bytes)
    if (bytes === TARE) state.tarePending = true
    if (bytes === POLL && state.tarePending) {
      state.tarePending = false
      state.offset = state.grams
    }
  }
  const command = characteristic('fff2', {
    writeValueWithResponse: write,
    writeValueWithoutResponse: write,
  })

  const gatt = {
    connected: false,
    device,
    connect: async () => {
      gatt.connected = true
      return gatt
    },
    disconnect: () => {
      gatt.connected = false
      clearInterval(state.emitting)
      device.dispatchEvent(new Event('gattserverdisconnected'))
    },
    getPrimaryServices: async () => [Object.assign(service, { getCharacteristics: async () => [notify, command] })],
    getPrimaryService: async () =>
      Object.assign(service, {
        getCharacteristic: async (u) => (u === uuid('fff1') ? notify : command),
      }),
  }
  Object.assign(device, { id: 'dot-test', name: 'TIMEMORE_Dot_TEST', gatt })

  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      getAvailability: async () => true,
      requestDevice: async (options) => {
        window.__requested = options
        return device
      },
      getDevices: async () => [device],
      addEventListener() {},
      removeEventListener() {},
    },
  })
})

const setGrams = (g) => page.evaluate((v) => (window.__dot.grams = v), g)
const shown = async () =>
  Number(
    (await page.locator('section[aria-label="Scale"] .font-display').first().innerText()).replace(/[^\d.-]/g, ''),
  )

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')

console.log('\nBefore any scale')
check(
  !(await page.getByRole('button', { name: /^Connect/ }).isVisible().catch(() => false)),
  'the Brew tab says nothing about scales to someone who has never connected one',
)

console.log('\nConnecting, in Settings')
await page.goto(`${base}/settings`, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Connect a scale' }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
const requested = await page.evaluate(() => window.__requested)
check(requested?.filters?.[0]?.namePrefix === 'TIMEMORE', `the chooser filters on the brand (${JSON.stringify(requested?.filters)})`)
check(
  requested?.optionalServices?.includes('0000fff0-0000-1000-8000-00805f9b34fb'),
  'and asks for the Dot service, which Chrome requires before it can be read',
)
check(await page.getByText('TIMEMORE_Dot_TEST').isVisible(), 'Settings names the scale')
await page.waitForTimeout(1500)
check(await page.getByText('82% battery').isVisible(), 'and reads the battery out of a frame that shared a notification')
const writes = await page.evaluate(() => window.__dot.writes)
check(writes.length >= 1, 'the poll goes out on connect')

console.log('\nThe dose, off the scale')
// Through the tab bar, not page.goto: a reload ends a Web Bluetooth link, and
// moving between tabs is what the connection has to survive.
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
check(true, 'the scale panel is on the Brew tab, connection kept across the navigation')
await setGrams(18.4)
await page.waitForTimeout(600)
check((await shown()) === 18.4, `the panel shows the weight (${await shown()})`)
await page.getByRole('button', { name: 'Use 18.4 g' }).click()
check(
  (await page.getByLabel('Dose').inputValue()) === '18.4',
  `"Use 18.4 g" sets the dose (${await page.getByLabel('Dose').inputValue()})`,
)

console.log('\nTare')
await setGrams(412.6) // brewer, paper, grounds
await page.waitForTimeout(500)
await page.getByRole('button', { name: 'Tare' }).click()
await page.waitForTimeout(700)
check(Math.abs(await shown()) < 0.05, `Tare zeros it (${await shown()})`)

console.log('\nStart, and the first pour')
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(400)
check(await page.getByText('Pour to start the clock').isVisible(), 'Start waits for the water instead of counting in')
check(await page.getByRole('button', { name: 'Start now' }).isVisible(), 'with a way to start by hand')
await page.waitForTimeout(1500)
check(
  !(await page.getByRole('button', { name: 'Pause' }).isVisible()),
  'and the clock stays put while nothing is poured',
)

// A bloom: 45 g over three seconds, then a rest, then the main pour.
const pourTo = async (from, to, ms) => {
  const steps = Math.max(1, Math.round(ms / 100))
  for (let i = 1; i <= steps; i++) {
    await setGrams(412.6 + from + ((to - from) * i) / steps)
    await page.waitForTimeout(100)
  }
}
await pourTo(0, 45, 3000)
check(await page.getByRole('button', { name: 'Pause' }).isVisible(), 'the pour starts the clock')
check(await page.getByText(/\d+\.\d g\/s/).isVisible(), 'and the flow shows while it runs')
await page.waitForTimeout(2000)
await pourTo(45, 250, 6000)
await page.waitForTimeout(1500)
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('scale:curve') ?? 'null'))
check(kept && kept.g.length > 10, `the curve is kept in storage as it records (${kept?.g.length ?? 0} steps)`)

console.log('\nStop, and the yield')
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForTimeout(1200)
// The sheet's summary row, not the readout under the clock behind it, which
// also says "g water" and is the recipe's figure.
const receipt = await page.locator('[role="dialog"] button[aria-expanded]').filter({ hasText: 'g water' }).first().innerText()
check(/25\d(\.\d)? g water/.test(receipt), `the save sheet starts on what the scale read ("${receipt.split('·')[0].trim()}")`)

if (save) {
  await page.getByRole('button', { name: /^Save/ }).first().click()
  await page.waitForTimeout(2500)
  await page.goto(`${base}/history`, { waitUntil: 'networkidle' })
  await page.locator('a[href^="/history/"]').first().click()
  await page.waitForTimeout(1500)
  check(await page.getByText('On the scale').isVisible(), 'the brew page draws the pour')
  if (process.env.SHOT) {
    await page.getByText('On the scale').scrollIntoViewIfNeeded()
    await page.screenshot({ path: process.env.SHOT })
  }
  await removeNewestBrews(page, base, 1)
  // Back to a tab with the Settings link. The reload drops the link, which is
  // fine: what is left to check is forgetting a scale that is remembered.
  await page.goto(base, { waitUntil: 'networkidle' })
} else {
  // The backdrop, above the sheet: the middle of it is under the sheet itself.
  await page.getByRole('button', { name: 'Close' }).click({ position: { x: 20, y: 20 } })
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Discard' }).click()
  // The confirmation unfolds on a height; tapping it mid-fold misses.
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Discard' }).last().click()
  await page.waitForTimeout(500)
  const after = await page.evaluate(() => localStorage.getItem('scale:curve'))
  check(after === null, 'discarding the brew discards its curve')
}

console.log('\nForgetting it')
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Forget scale' }).click()
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForTimeout(500)
check(
  !(await page.locator('section[aria-label="Scale"]').isVisible()) &&
    !(await page.getByRole('button', { name: /^Connect/ }).isVisible().catch(() => false)),
  'a forgotten scale leaves the Brew tab as it was',
)

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
