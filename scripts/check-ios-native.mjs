/**
 * The iOS app's native extras — haptics, the Live Activity, and the scale
 * kept talking — from the page's side.
 *
 * Chromium is not the iOS app, so this stands in for the app's half: a fake
 * `window.Capacitor` that answers the way the injected bridge does, with
 * `FincaHaptics` and `FincaLiveActivity` recording every call made to them,
 * and `BluetoothLe` played by a fake Timemore Dot. `window.webkit`'s bridge
 * handler is there too, because that is how `@capacitor/core` decides it is
 * on iOS — so unlike `check-round41-scale.mjs`, which walks Chrome's Web
 * Bluetooth, the scale here goes through the plugin's native path: hex
 * strings in and out, listeners by callback id.
 *
 * What it cannot see is the native code itself. Whether the activity looks
 * right is `ios/App/BrewWidget/`, built and drawn by Xcode; whether a locked
 * iPhone keeps the page awake is a phone and a scale. This checks that the
 * page asks for the right things at the right moments, which is everything
 * that changes with a deploy.
 *
 * Time is Playwright's clock, so a minute of bloom passes in a moment.
 *
 * `--pearl` is a shorter run with a different scale: an original Acaia Pearl,
 * which goes by a name the app cannot know in advance. The native picker
 * takes one name, so the app listens for scales first and asks the picker
 * for the name it heard; this checks that it does, on the path only the app
 * takes, and that the Pearl is then read over the same hex.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const pearl = process.argv.includes('--pearl')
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
await page.clock.install()

await page.addInitScript((pearl) => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  // No count-in, so Start-by-hand runs straight away.
  localStorage.setItem('brew:startDelay', '0')

  const calls = []
  window.__calls = calls
  const scale = { grams: 0, offset: 0, emitting: null }
  window.__scale = scale

  const DOT = '0000fff0-0000-1000-8000-00805f9b34fb'
  const NOTIFY = '0000fff1-0000-1000-8000-00805f9b34fb'
  const COMMAND = '0000fff2-0000-1000-8000-00805f9b34fb'
  // The tare, the one frame Timemore's protocol gives for it.
  const TARE = 'a55a030d000064d1'
  const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('')
  const weightFrame = (grams) => {
    const raw = Math.round(grams * 10) | 0
    const payload = [(raw >>> 24) & 255, (raw >>> 16) & 255, (raw >>> 8) & 255, raw & 255, 0, 0, 0, 0, 0]
    return [0xa5, 0x5a, 0x01, 0x01, 0, payload.length, ...payload, 0, 0]
  }

  // Listeners registered through `addListener`, by event name.
  const listeners = new Map()
  let nextCallback = 1

  const ble = {
    initialize: async () => ({}),
    setDisplayStrings: async () => ({}),
    requestDevice: async (o) => {
      window.__requested = o
      return { deviceId: 'dot-ios', name: 'TIMEMORE_Dot_IOS' }
    },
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
    // The Dot's command characteristic takes writes without a response and
    // nothing else; Core Bluetooth refuses the other kind before it leaves
    // the phone, and so does this.
    write: async (o) => {
      if (o.characteristic === COMMAND) {
        scale.refused = (scale.refused ?? 0) + 1
        throw new Error('Writing is not permitted.')
      }
      return {}
    },
    writeWithoutResponse: async (o) => {
      if (o.value === TARE) scale.offset = scale.grams
      return {}
    },
    removeListener: async () => ({}),
  }

  if (pearl) {
    /*
     * An original Pearl: named as every Acaia was before 2021, on the old
     * service, where one characteristic notifies and takes commands. Silent
     * until identified and asked. The scan hears a neighbour's kettle first,
     * and the picker behaves as the plugin's does: it will not open while a
     * scan is running, and lists only what fits the one name it is given.
     */
    const NAME = 'PROCH-IOS01'
    const SERVICE = '00001820-0000-1000-8000-00805f9b34fb'
    const CHARACTERISTIC = '00002a80-0000-1000-8000-00805f9b34fb'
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
    let identified = false
    let scanning = false
    const written = async (o) => {
      const type = parseInt(o.value.slice(4, 6), 16)
      if (type === 0x0b) identified = true
      if (type === 0x0c && identified && !scale.emitting) {
        const key = `notification|${o.deviceId}|${SERVICE}|${CHARACTERISTIC}`
        scale.emitting = setInterval(() => {
          listeners.get(key)?.({ value: hex(weightMsg(scale.grams - scale.offset)) })
        }, 100)
      }
      if (type === 0x04) scale.offset = scale.grams
      return {}
    }
    Object.assign(scale, { scans: 0, heard: [] })
    Object.assign(ble, {
      requestLEScan: async () => {
        scanning = true
        scale.scans += 1
        const hear = (deviceId, name) => {
          if (!scanning) return
          scale.heard.push(name)
          listeners.get('onScanResult')?.({ device: { deviceId, name }, localName: name, rssi: -60 })
        }
        setTimeout(() => hear('kettle', 'Stagg EKG'), 100)
        setTimeout(() => hear('pearl-ios', NAME), 300)
        return {}
      },
      stopLEScan: async () => {
        scanning = false
        return {}
      },
      requestDevice: async (o) => {
        window.__requested = o
        if (scanning) throw new Error('Already scanning. Stopping now.')
        if (!NAME.startsWith(o.namePrefix)) throw new Error('requestDevice cancelled.')
        return { deviceId: 'pearl-ios', name: NAME }
      },
      getDevices: async () => ({ devices: [{ deviceId: 'pearl-ios', name: NAME }] }),
      getServices: async () => ({
        services: [
          {
            uuid: SERVICE,
            characteristics: [
              { uuid: CHARACTERISTIC, properties: { notify: true, write: true, writeWithoutResponse: true } },
            ],
          },
        ],
      }),
      startNotifications: async () => ({}),
      stopNotifications: async () => {
        clearInterval(scale.emitting)
        return {}
      },
      write: written,
      writeWithoutResponse: written,
    })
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
    ],
    nativePromise: async (plugin, method, options) => {
      if (plugin === 'BluetoothLe') return ble[method](options)
      calls.push({ plugin, method, options: JSON.parse(JSON.stringify(options ?? {})), at: Date.now() })
      return {}
    },
    nativeCallback: (plugin, method, options, callback) => {
      if (plugin === 'BluetoothLe' && method === 'addListener') listeners.set(options.eventName, callback)
      return String(nextCallback++)
    },
  }
}, pearl)

const calls = (plugin, method) =>
  page.evaluate(
    ([p, m]) => window.__calls.filter((c) => c.plugin === p && (!m || c.method === m)),
    [plugin, method],
  )
const setGrams = (g) => page.evaluate((v) => (window.__scale.grams = v), g)
const pourTo = async (from, to, ms) => {
  const steps = Math.max(1, Math.round(ms / 100))
  for (let i = 1; i <= steps; i++) {
    await setGrams(from + ((to - from) * i) / steps)
    await page.waitForTimeout(100)
  }
}

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')
await page.waitForTimeout(500)

console.log('\nAt launch')
check((await calls('FincaLiveActivity', 'end')).length >= 1, 'with no brew running, a leftover activity is cleared')
check((await calls('FincaLiveActivity', 'start')).length === 0, 'and none is started')

if (pearl) {
  console.log('\nAn original Pearl, through the iOS plugin')
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Acaia Pearl' }).click()
  await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
  const heard = await page.evaluate(() => window.__scale)
  check(heard.scans === 1, `the app listens for scales before opening the picker (${heard.heard.join(', ')})`)
  const asked = await page.evaluate(() => window.__requested?.namePrefix)
  check(asked === 'PROCH', `and asks the picker for the name it heard, with the scan stopped first ("${asked}")`)
  check(await page.getByText('PROCH-IOS01').isVisible(), 'Settings names the scale')
  await page.getByRole('link', { name: 'Brew' }).click()
  await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
  await setGrams(380)
  await page.waitForTimeout(600)
  check(await page.getByText('380.0').first().isVisible().catch(() => false), 'the reading arrives as hex and reaches the screen')
  await page.getByRole('button', { name: 'Tare' }).click()
  await page.waitForTimeout(600)
  check(
    await page.locator('section[aria-label="Scale"] .font-display').first().innerText().then((t) => /^0\.0/.test(t)),
    'and Tare zeros it',
  )
  await browser.close()
  console.log(failures ? `\n${failures} failed` : '\nAll good')
  process.exit(failures ? 1 : 0)
}

console.log('\nThe scale, through the iOS plugin')
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Timemore Black Mirror Dot' }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
check((await page.evaluate(() => window.__requested?.namePrefix)) === 'TIMEMORE', 'the picker asks for a Timemore')
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
await setGrams(380)
await page.waitForTimeout(500)
check(await page.getByText('380.0').first().isVisible().catch(() => false), 'the reading arrives as hex and reaches the screen')

console.log('\nTare, and the beep the Dot cannot make')
const rigid = async () => (await calls('FincaHaptics', 'impact')).filter((c) => c.options.style === 'rigid').length
await page.getByRole('button', { name: 'Tare' }).click()
await page.waitForTimeout(600)
check(
  await page.locator('section[aria-label="Scale"] .font-display').first().innerText().then((t) => /^0\.0/.test(t)),
  'Tare zeros it',
)
check((await rigid()) === 1, `and the phone confirms it with one crisp tap once it reads zero (${await rigid()})`)
await page.waitForTimeout(3200)
await setGrams(0) // the brewer lifted off: a zero of sorts, long after the tare
await page.waitForTimeout(400)
await setGrams(380)
await page.waitForTimeout(400)
check((await rigid()) === 1, `and nothing for the brewer going back on later (${await rigid()})`)

// Staged pours on, so there is a stage to put on the Lock Screen.
await page.getByRole('switch', { name: 'Staged pours' }).click()
await page.waitForTimeout(400)

console.log('\nThe first pour starts the clock, and the activity')
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(800)
await pourTo(380, 420, 2000)
check(await page.getByRole('button', { name: 'Pause' }).isVisible(), 'the pour starts the clock')
const heavy = (await calls('FincaHaptics', 'impact')).filter((c) => c.options.style === 'heavy')
check(heavy.length === 1, `with one firm tap on the hand (${heavy.length})`)
const starts = await calls('FincaLiveActivity', 'start')
check(starts.length === 1, `one activity is started (${starts.length})`)
const first = starts[0]?.options
check(first?.method === 'Pour-over', `named for the method ("${first?.method}")`)
const shownStage = (await page.locator('.stage-in .font-display').first().innerText()).split('·')[0].trim()
check(first?.state?.stage?.label === shownStage, `on the stage the screen shows ("${first?.state?.stage?.label}" / "${shownStage}")`)
check(
  typeof first?.state?.next?.at === 'number' && first.state.next.at > first.state.clockStart,
  `with the next stage and when it falls (${first?.state?.next?.label}, +${((first?.state?.next?.at - first?.state?.clockStart) / 1000).toFixed(0)}s)`,
)
check(/g to pour$/.test(first?.state?.goal ?? ''), `and the goal in words ("${first?.state?.goal}")`)
check(!('how' in (first?.state?.stage ?? {})) && !('how' in (first?.state?.next ?? {})), 'a plan built by hand sends no instruction, the shape an older app was sent')

console.log('\nThe scale on the Lock Screen')
const before = (await calls('FincaLiveActivity', 'update')).length
const t0 = await page.evaluate(() => Date.now())
await pourTo(420, 560, 5000)
const t1 = await page.evaluate(() => Date.now())
const updates = (await calls('FincaLiveActivity', 'update')).slice(before)
const rate = updates.length / ((t1 - t0) / 1000)
check(updates.length >= 3 && rate <= 1.3, `the reading goes out about once a second (${updates.length} in ${((t1 - t0) / 1000).toFixed(1)}s)`)
const lastGrams = updates.at(-1)?.options.state.grams
check(lastGrams > 120 && lastGrams <= 180.1, `and it is the poured weight, tare taken off (${lastGrams} g)`)
check(updates.every((u) => typeof u.options.state.gramsAt === 'number'), 'each stamped with when it was read')

// Still: the weight stops changing and has to be confirmed, not dropped.
const stillFrom = (await calls('FincaLiveActivity', 'update')).length
await page.waitForTimeout(7000)
const still = (await calls('FincaLiveActivity', 'update')).slice(stillFrom)
check(still.length >= 2 && still.length <= 4, `a weight sitting still is confirmed every few seconds (${still.length} in 7s)`)

console.log('\nA stage boundary')
const stagesBefore = (await calls('FincaHaptics', 'impact')).filter((c) => c.options.style === 'medium').length
const nextLabel = first?.state?.next?.label
await page.clock.fastForward(Math.max(0, first.state.next.at - (await page.evaluate(() => Date.now()))) + 500)
await page.waitForTimeout(800)
const afterStage = (await calls('FincaLiveActivity', 'update')).at(-1)?.options.state
check(afterStage?.stage?.label === nextLabel, `the activity moves on with the screen ("${afterStage?.stage?.label}")`)
const medium = (await calls('FincaHaptics', 'impact')).filter((c) => c.options.style === 'medium').length
check(medium === stagesBefore + 1, `and the stage cue taps once (${medium - stagesBefore})`)

console.log('\nPause and resume')
await page.getByRole('button', { name: 'Pause' }).click()
await page.waitForTimeout(300)
const paused = (await calls('FincaLiveActivity', 'update')).at(-1)?.options.state
check(typeof paused?.pausedAt === 'number', 'pausing stops the clock on the Lock Screen')
await page.waitForTimeout(4000)
await page.getByRole('button', { name: 'Resume' }).click()
await page.waitForTimeout(300)
const resumed = (await calls('FincaLiveActivity', 'update')).at(-1)?.options.state
const moved = (resumed?.clockStart ?? 0) - (paused?.clockStart ?? 0)
check(resumed?.pausedAt === null && moved >= 3900 && moved <= 4600, `resuming starts it again, later by the pause (${moved} ms)`)

console.log('\nThe target time')
const targetAt = resumed?.targetAt
check(typeof targetAt === 'number', 'the target goes with it')
await page.clock.fastForward(Math.max(0, targetAt - (await page.evaluate(() => Date.now()))) + 500)
await page.waitForTimeout(800)
const warnings = (await calls('FincaHaptics', 'notification')).filter((c) => c.options.type === 'warning')
check(warnings.length === 1, `passing it taps the warning pattern (${warnings.length})`)

console.log('\nDiscarding ends it')
const endsBefore = (await calls('FincaLiveActivity', 'end')).length
await page.getByRole('button', { name: 'Pause' }).click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Discard' }).click()
await page.waitForTimeout(600)
await page.getByRole('button', { name: 'Discard' }).last().click()
await page.waitForTimeout(600)
check((await calls('FincaLiveActivity', 'end')).length === endsBefore + 1, 'the activity ends with the brew')
const endedAt = await page.evaluate(() => Date.now())
await page.waitForTimeout(2500)
const lateUpdates = await page.evaluate(
  (since) => window.__calls.filter((c) => c.plugin === 'FincaLiveActivity' && c.at > since).length,
  endedAt,
)
check(lateUpdates === 0 && (await calls('FincaLiveActivity')).at(-1)?.method === 'end', `and nothing is sent after it (${lateUpdates})`)

console.log('\nWhat it says, brew by brew')
const described = await page.evaluate(async () => {
  const { describeBrew } = await import('/src/lib/brewActivity.tsx')
  const { setupForMethod } = await import('/src/lib/brewSession.tsx')
  const t = { status: 'running', startedAt: 1_000_000, pausedTotal: 0 }
  const espresso = describeBrew(setupForMethod('espresso'), t, null, 1_010_000)
  const iced = describeBrew({ ...setupForMethod('pourover'), iced: true, icePct: 40 }, t, null, 1_010_000)
  const byScale = describeBrew(
    { ...setupForMethod('pourover'), useStages: true, timedStages: false },
    t,
    null,
    1_010_000,
  )
  const plain = describeBrew({ ...setupForMethod('pourover'), useTarget: false }, t, null, 1_010_000)
  return { espresso, iced, byScale, plain }
})
check(/ g out$/.test(described.espresso.goal), `espresso aims at what comes out ("${described.espresso.goal}")`)
check(described.iced.goal !== described.plain.goal, `an iced brew pours less than its recipe ("${described.iced.goal}" vs "${described.plain.goal}")`)
check(
  described.byScale.stage === null && /^Pour to \d+(, \d+)* g$/.test(described.byScale.summary ?? ''),
  `a plan poured by the scale lists its weights instead of a stage ("${described.byScale.summary}")`,
)
check(described.plain.targetAt === null && described.plain.stage === null, 'and a brew with no target or plan has neither')

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
