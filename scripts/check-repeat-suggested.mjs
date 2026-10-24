/**
 * A suggested recipe, brewed with a scale, saved, and brewed again.
 *
 * Repeating used to read the ratio back from the yield, and with a scale the
 * yield is what the scale read, a few grams either side of the plan: 243 g
 * against a 15 g dose came back as 1:16.2 where Claude had said 1:16, every
 * pour's weight moved with it, and the notes, which only show while the
 * recipe is the one they were written for, were put away. The brew row now
 * keeps the ratio as set (`brews.ratio`) and the notes (`brews.guide`), and
 * the name Claude gave it (`brews.suggested_name`), which History marks.
 *
 * The suggester is answered here, as in check-overview.mjs, and the scale is
 * the Dot from check-round41-scale.mjs, cut down to weights and tare. It
 * pours deliberately past the plan, to 243 g, so the yield and the recipe
 * disagree the way they do on a real scale.
 *
 * It saves one brew on the e2e account and deletes it at the end through the
 * app's own multi-select.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'
import { fakeRealtime, removeNewestBrews } from './support.mjs'

const base = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5173'
const raw = await readFile('/path/to/finca/.e2e.local', 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const RECIPE = {
  name: 'Clean Guji V60',
  summary: 'A light, clean cup that keeps the peach and jasmine apart.',
  dose_g: 15,
  ratio: 16,
  target_s: 170,
  temp_c: 96,
  grind: 'Medium-fine',
  grind_note: 'No grinder is set in Settings, so this is a general grind.',
  iced: false,
  ice_pct: null,
  pours: [
    { at_s: 0, water_g: 45, why: 'A long bloom lets the gas out of a fresh light roast, so the rest extracts evenly.', basis: 'bloom' },
    { at_s: 45, water_g: 140, why: 'A bigger share early leans the cup towards its acidity.', basis: 'split' },
    { at_s: 85, water_g: 240, why: 'The last pour finishes the water in one steady go.', basis: 'pours' },
  ],
  drawdown_at_s: 115,
  reasons: {
    ratio: { why: 'More water to the gram keeps it light, sweet and tea-like.', basis: 'strength' },
    temp: { why: 'Hot, because a light roast needs it to give up its sweetness.', basis: 'temperature' },
    drawdown: { why: 'A level bed here means the water went through evenly.', basis: 'drawdown' },
  },
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['Pixel 7'], viewport: { width: 412, height: 915 } })
page.on('pageerror', (e) => console.log('  pageerror: ' + e.message))
await fakeRealtime(page)

await page.addInitScript(() => {
  localStorage.setItem('finca:installHintSeen', '1')
  localStorage.setItem('finca:grinderHintSeen', '1')
  if (!sessionStorage.getItem('cleared')) {
    localStorage.removeItem('brew:session')
    localStorage.removeItem('scale:curve')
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

await page.route('**/functions/v1/suggest-brew', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ suggestion: RECIPE, grinder_scale: null }),
  }),
)

const setGrams = (g) => page.evaluate((v) => (window.__scale.grams = v), g)
const pourTo = async (from, to, ms) => {
  const steps = Math.max(1, Math.round(ms / 100))
  for (let i = 1; i <= steps; i++) {
    await setGrams(400 + from + ((to - from) * i) / steps)
    await page.waitForTimeout(100)
  }
}

const tile = page.getByRole('button', { name: /Go over the steps/ })
const sheet = page.getByRole('dialog', { name: 'Brew overview' })
// What somebody reads off the overview: each step's time, weight and note.
const readOverview = async () => {
  await tile.click()
  await sheet.waitFor({ timeout: 4000 })
  await page.waitForTimeout(700)
  const rows = await sheet.locator('ol > li').allInnerTexts()
  const text = await sheet.innerText()
  await sheet.getByRole('button', { name: 'Back', exact: true }).click()
  await sheet.waitFor({ state: 'hidden', timeout: 4000 })
  return { rows: rows.map((r) => r.replace(/\s+/g, ' ').trim()), text }
}

await page.goto(base, { waitUntil: 'networkidle' })
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
await page.waitForSelector('text=Target time')

// Suggested brews already on the account, so the one saved here can be told
// apart from them by count.
await page.getByRole('link', { name: 'History' }).click()
await page.waitForTimeout(1500)
const markedBefore = await page.locator('a[href^="/history/"] span[title^="Claude"]').count()
await page.getByRole('link', { name: 'Brew' }).click()

console.log('\nConnecting the scale')
await page.getByRole('link', { name: 'Settings' }).click()
await page.getByRole('button', { name: 'Timemore Black Mirror Dot' }).click()
await page.getByRole('button', { name: 'Disconnect' }).waitFor({ timeout: 15000 })
await page.getByRole('link', { name: 'Brew' }).click()
await page.waitForSelector('section[aria-label="Scale"]', { timeout: 15000 })
check(true, 'connected, and the Brew tab shows the scale')

console.log('\nThe suggestion')
await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
const suggest = page.getByRole('dialog')
await page.waitForTimeout(700)
await suggest.locator('textarea').fill('A washed Guji, light roast, peach and jasmine.')
await suggest.getByRole('button', { name: /Suggest a recipe/ }).click()
await suggest.getByRole('button', { name: 'Use this recipe' }).click()
await suggest.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
await page.waitForTimeout(3500) // the toast over the tile
check(/With Claude’s notes on each step/.test(await tile.innerText()), 'the tile says Claude’s notes are inside')
const before = await readOverview()
check(before.rows.length === 4 && /lets the gas out/.test(before.text), `four steps, with their notes (${before.rows.length})`)
const ratioBefore = await page.getByLabel('Ratio').inputValue()

console.log('\nBrewing past the plan, by the scale')
await setGrams(400)
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Tare' }).click()
await page.waitForTimeout(700)
await page.getByRole('button', { name: 'Start', exact: true }).click()
await page.waitForTimeout(400)
await pourTo(0, 45, 2000)
await page.waitForTimeout(1000)
await pourTo(45, 243, 4000)
await page.waitForTimeout(1200)
await page.getByRole('button', { name: 'Stop' }).click()
await page.waitForTimeout(1200)
const receipt = await page.locator('[role="dialog"] button[aria-expanded]').filter({ hasText: 'g water' }).first().innerText()
check(/24[2-4](\.\d)? g water/.test(receipt), `the save sheet starts on what the scale read ("${receipt.split('·')[0].trim()}")`)

console.log('\nSaved, and brewed again')
await page.getByRole('button', { name: /^Save/ }).first().click()
await page.waitForTimeout(2500)
await page.getByRole('link', { name: 'History' }).click()
await page.waitForTimeout(1200)
const newest = page.locator('a[href^="/history/"]').first()
const chips = page.locator('a[href^="/history/"] span[title^="Claude"]')
check(
  (await newest.locator('span[title^="Claude"]').innerText()).trim() === 'Suggested',
  'History marks the newest brew as Suggested',
)
check(
  (await chips.count()) === markedBefore + 1,
  `one more marked than before, so no other brew was (${markedBefore} → ${await chips.count()})`,
)
await newest.click()
await page.getByText('Recipe', { exact: true }).waitFor({ timeout: 4000 }).catch(() => {})
const named = await page.getByText(/, from Claude$/).innerText().catch(() => '')
check(named === 'Clean Guji V60, from Claude', `its page names the recipe ("${named}")`)
await page.getByRole('button', { name: 'Brew this again' }).click()
await page.waitForSelector('text=Target time')
await page.waitForTimeout(800)

const ratioAfter = await page.getByLabel('Ratio').inputValue()
check(ratioAfter === ratioBefore, `the ratio is the one Claude set, not the one poured (${ratioBefore} → ${ratioAfter})`)
check(/With Claude’s notes on each step/.test(await tile.innerText()), 'the tile still says Claude’s notes are inside')
const after = await readOverview()
check(
  JSON.stringify(after.rows) === JSON.stringify(before.rows),
  'every step comes back as suggested: its time, its weight and its note',
)
if (JSON.stringify(after.rows) !== JSON.stringify(before.rows)) {
  console.log('    before: ' + before.rows.join('\n            '))
  console.log('    after:  ' + after.rows.join('\n            '))
}
check(/Clean Guji V60/.test(after.text) && /Claude’s notes draw on/.test(after.text), 'with the recipe’s name and its sources')

await removeNewestBrews(page, base, 1)
await page.goto(`${base}/settings`, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Forget scale' }).click().catch(() => {})

await browser.close()
console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
