/**
 * Round 41: the Timemore Black Mirror Dot, the Acaia Lunar (`--lunar`) and the
 * Acaia Pearl: `--pearl` for the original, `--pearl-s` for a Pearl S.
 *
 * There is no scale in a test browser, so this one brings its own. A fake
 * `navigator.bluetooth` stands in for Chrome's, offering one device that
 * answers the way `lib/scale/dot.ts` or `lib/scale/acaia.ts` says the real
 * one does — down to the Lunar going quiet without its heartbeat, and
 * sending the occasional message with a bad checksum that must be thrown
 * away. Some messages are delivered split across two notifications and some
 * two to a notification, because the parsers have to cope with both and a
 * real radio does both.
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
const model =
  ['pearl-s', 'pearl', 'lunar'].find((m) => process.argv.includes(`--${m}`))?.replace('-s', 's') ?? 'dot'
// The Lunar and the Pearls speak one protocol. What differs is the name, the
// service an old one offers, and one message from a Pearl S.
const acaia = model !== 'dot'
const CURRENT = '49535343-fe7d-4ae5-8fa9-9fafd205e455'
const LEGACY = '00001820-0000-1000-8000-00805f9b34fb'
const MODEL = {
  dot: { label: 'Timemore Black Mirror Dot', name: 'TIMEMORE_Dot_TEST', prefix: 'TIMEMORE', service: '0000fff0-0000-1000-8000-00805f9b34fb' },
  lunar: { label: 'Acaia Lunar', name: 'LUNAR-TEST01', prefix: 'LUNAR', service: CURRENT },
  pearl: { label: 'Acaia Pearl', name: 'PROCH-TEST01', prefix: 'PEARL', service: LEGACY },
  pearls: { label: 'Acaia Pearl', name: 'PEARLS-TEST01', prefix: 'PEARL', service: CURRENT },
}[model]
console.log(`Scale: ${MODEL.label}`)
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

await page.addInitScript((model) => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')

  const state = { grams: 0, offset: 0, writes: [], emitting: null, tick: 0, beats: 0, infos: 0 }
  window.__scale = state

  const device = new EventTarget()
  const service = { device }
  const characteristic = (uuid, properties, extra = {}) => {
    const c = new EventTarget()
    Object.assign(c, { uuid, service, value: null, properties, getDescriptors: async () => [], ...extra })
    return c
  }
  let notify
  const send = (bytes) => {
    notify.value = new DataView(Uint8Array.from(bytes).buffer)
    notify.dispatchEvent(new Event('characteristicvaluechanged'))
  }
  // Every so often a reading arrives in two halves, or two arrive together:
  // a real radio does both, and the parsers have to put them back together.
  const deliver = (message, extra) => {
    state.tick += 1
    if (state.tick % 7 === 0) {
      send(message.slice(0, 5))
      send(message.slice(5))
    } else if (state.tick % 11 === 0) {
      send([...message, ...extra()])
    } else {
      send(message)
    }
  }
  const startEmitting = (emit) => {
    clearInterval(state.emitting)
    state.emitting = setInterval(emit, 100)
  }

  let name, commandCharacteristic

  if (model !== 'dot') {
    /*
     * An Acaia: silent until it has been identified and asked for events,
     * and silent again five seconds after the last heartbeat. Every message
     * carries a checksum, and every ninth weight goes out with a wrong one
     * and a weight of 999.9 g, which must never reach the screen.
     *
     * Two Pearls, because they differ from the Lunar in different ways. The
     * original (`pearl`) goes by a name with no "Pearl" in it, as every Acaia
     * did before 2021, and offers the old service, where one characteristic
     * both notifies and takes commands. A Pearl S (`pearls`) is a Lunar under
     * another name, except that it sends an info message as soon as it is
     * identified, which the driver Finca follows has to be told to ignore.
     */
    const legacy = model === 'pearl'
    name = { lunar: 'LUNAR-TEST01', pearl: 'PROCH-TEST01', pearls: 'PEARLS-TEST01' }[model]
    service.uuid = legacy ? '00001820-0000-1000-8000-00805f9b34fb' : '49535343-fe7d-4ae5-8fa9-9fafd205e455'
    const sum = (payload) => {
      let even = 0, odd = 0
      payload.forEach((b, i) => (i % 2 === 0 ? (even = (even + b) & 255) : (odd = (odd + b) & 255)))
      return [even, odd]
    }
    const msg = (type, payload) => [0xef, 0xdd, type, ...payload, ...sum(payload)]
    const weightMsg = (grams) => {
      const raw = Math.round(Math.abs(grams) * 10)
      return msg(0x0c, [8, 0x05, raw & 255, (raw >> 8) & 255, 0, 0, 1, grams < 0 ? 0x02 : 0])
    }
    const statusMsg = () => msg(0x08, [7, 82, 2, 0, 0, 0, 1])
    let identified = false
    let lastBeat = 0
    notify = characteristic(
      legacy ? '00002a80-0000-1000-8000-00805f9b34fb' : '49535343-1e4d-4bd9-ba61-23c647249616',
      legacy ? { notify: true, write: true, writeWithoutResponse: true } : { notify: true },
    )
    Object.assign(notify, { startNotifications: async () => notify, stopNotifications: async () => {} })
    const write = async (dv) => {
      const bytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength))
      state.writes.push(bytes.join())
      const type = bytes[2]
      if (type === 0x0b) {
        if (model === 'pearls' && !identified) {
          state.infos += 1
          send(msg(0x07, [9, 1, 2, 3, 4, 5, 6, 7, 8]))
        }
        identified = true
      }
      if (type === 0x0c && identified) {
        lastBeat = Date.now()
        startEmitting(() => {
          if (Date.now() - lastBeat > 5000) return
          if (state.tick % 9 === 4) {
            const bad = weightMsg(999.9)
            bad[bad.length - 1] ^= 0xff
            state.tick += 1
            send(bad)
            return
          }
          deliver(weightMsg(state.grams - state.offset), statusMsg)
        })
      }
      if (type === 0x00) {
        state.beats += 1
        lastBeat = Date.now()
      }
      if (type === 0x04) state.offset = state.grams
    }
    if (legacy) {
      commandCharacteristic = Object.assign(notify, { writeValueWithResponse: write, writeValueWithoutResponse: write })
    } else {
      commandCharacteristic = characteristic(
        '49535343-8841-43f4-a8d4-ecbe34729bb3',
        { write: true, writeWithoutResponse: true, notify: false },
        { writeValueWithResponse: write, writeValueWithoutResponse: write },
      )
    }
  } else {
    /*
     * The Dot, as Timemore's published protocol describes it: weight frames as
     * signed big-endian tenths of a gram as soon as notifications start, a
     * battery frame now and then, a tare that is one `03 0D` frame answered
     * with a success frame, and a command characteristic that takes writes
     * without a response and refuses the other kind, as Chrome does for a
     * characteristic that does not list it. That refusal is the point: the
     * fake used to take both, and so never noticed Tare asking for a response
     * the real scale cannot give.
     */
    name = 'TIMEMORE_Dot_TEST'
    service.uuid = '0000fff0-0000-1000-8000-00805f9b34fb'
    const frame = (cls, type, payload) => [
      0xa5, 0x5a, cls, type, payload.length >> 8, payload.length & 0xff, ...payload, 0x00, 0x00,
    ]
    const weightFrame = (grams) => {
      const raw = Math.round(grams * 10) | 0
      return frame(0x01, 0x01, [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255, 0, 0, 0, 0, 0])
    }
    notify = characteristic('0000fff1-0000-1000-8000-00805f9b34fb', { notify: true })
    Object.assign(notify, {
      startNotifications: async () => {
        startEmitting(() => deliver(weightFrame(state.grams - state.offset), () => frame(0x01, 0x05, [0x02, 82])))
        return notify
      },
      stopNotifications: async () => clearInterval(state.emitting),
    })
    const write = async (dv) => {
      const bytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength))
      state.writes.push(bytes.join())
      const [, , opcode, cmd] = bytes
      if (opcode === 0x03 && cmd === 0x0d) {
        state.offset = state.grams
        send(frame(0x03, 0x0d, [0x01]))
      }
      if (opcode === 0x03 && cmd === 0x06) state.unit = bytes[6]
    }
    const refuse = async () => {
      state.refused = (state.refused ?? 0) + 1
      throw new DOMException('GATT operation not permitted.', 'NotSupportedError')
    }
    commandCharacteristic = characteristic(
      '0000fff2-0000-1000-8000-00805f9b34fb',
      { write: false, writeWithoutResponse: true },
      { writeValueWithResponse: refuse, writeValueWithoutResponse: write },
    )
  }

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
    getPrimaryServices: async () => [
      Object.assign(service, { getCharacteristics: async () => [...new Set([notify, commandCharacteristic])] }),
    ],
    getPrimaryService: async () =>
      Object.assign(service, {
        getCharacteristic: async (u) => (u === notify.uuid ? notify : commandCharacteristic),
      }),
  }
  Object.assign(device, { id: `${model}-test`, name, gatt })

  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: {
      getAvailability: async () => true,
      // Chrome lists a device only if one of the filters fits its name, and a
      // chooser with nothing in it can only be dismissed.
      requestDevice: async (options) => {
        window.__requested = options
        if (!options?.filters?.some((f) => f.namePrefix && name.startsWith(f.namePrefix))) {
          throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError')
        }
        return device
      },
      getDevices: async () => [device],
      addEventListener() {},
      removeEventListener() {},
    },
  })
}, model)

const setGrams = (g) => page.evaluate((v) => (window.__scale.grams = v), g)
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
await page.getByRole('button', { name: MODEL.label }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
const requested = await page.evaluate(() => window.__requested)
check(requested?.filters?.[0]?.namePrefix === MODEL.prefix, `the chooser filters on the model's name (${JSON.stringify(requested?.filters)})`)
check(
  requested?.optionalServices?.includes(MODEL.service),
  'and asks for its service, which Chrome requires before it can be read',
)
check(await page.getByText(MODEL.name).isVisible(), 'Settings names the scale')
await page.waitForTimeout(1500)
check(await page.getByText('82% battery').isVisible(), 'and reads the battery out of a frame that shared a notification')
const writes = await page.evaluate(() => window.__scale.writes)
check(
  acaia
    ? writes.some((w) => w.split(',')[2] === '11') && writes.some((w) => w.split(',')[2] === '12')
    : writes.length === 1 && writes[0] === [0xa5, 0x5a, 0x03, 0x06, 0x00, 0x01, 0x00, 0xe8, 0xa7].join(),
  acaia ? 'it identifies itself and asks for weights' : 'it asks for grams on connect, and does not tare',
)
if (model.startsWith('pearl')) {
  const asked = requested?.filters?.map((f) => f.namePrefix).join(', ')
  check(asked === 'PEARL, PROCH, ACAIA', `a Pearl is asked for under every name one has gone by (${asked})`)
}
if (model === 'pearl') {
  check(
    writes.every((w) => w.startsWith('239,221')),
    'and an original Pearl is spoken to on its one characteristic, which answers there too',
  )
}
if (model === 'pearls') {
  const infos = await page.evaluate(() => window.__scale.infos)
  check(infos === 1, `and stays connected through the info message a Pearl S opens with (${infos} sent)`)
}

console.log('\nThe dose, off the scale')
// Through the tab bar, not page.goto: a reload ends a Web Bluetooth link, and
// moving between tabs is what the connection has to survive.
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
check(true, 'the scale panel is on the Brew tab, connection kept across the navigation')
await setGrams(18.4)
await page.waitForTimeout(600)
check((await shown()) === 18.4, `the panel shows the weight (${await shown()})`)
// Sampled for two seconds. On an Acaia a corrupted 999.9 g goes out every
// ninth message; one slipping past the checksum would show up here.
const samples = []
for (let i = 0; i < 20; i++) {
  samples.push(await shown())
  await page.waitForTimeout(100)
}
check(samples.every((v) => v === 18.4), `and only that, read after read (${[...new Set(samples)].join(', ')})`)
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
if (!acaia) {
  const { writes, refused } = await page.evaluate(() => window.__scale)
  check(
    !refused && writes.at(-1) === [0xa5, 0x5a, 0x03, 0x0d, 0x00, 0x00, 0x64, 0xd1].join(),
    `as one 03 0D frame, written without a response (${refused ?? 0} refused)`,
  )
}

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
if (acaia) {
  const beats = await page.evaluate(() => window.__scale.beats)
  check(beats >= 5, `the heartbeat keeps the ${model === 'lunar' ? 'Lunar' : 'Pearl'} talking (${beats} beats)`)
}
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
