/**
 * The Sanremo YOU's side of the conversation: what its messages mean and how
 * to ask it for things. No sockets here and no React — `link.ts` carries the
 * messages, `machineSession.tsx` decides what to do about them.
 *
 * Sanremo publishes nothing about this. What follows is read off three
 * projects that talk to a YOU and work: chrisfuss/ha-sanremo-you (a Home
 * Assistant integration, the most complete account of the fields),
 * AlphaJack/homeassistant-sanremo-coffee-machines (whose protocol notes are
 * the best description of the Wi-Fi module itself) and Beanconqueror (an app
 * that already stops a YOU by weight, and so the best evidence for the parts
 * that matter during a shot: the scaling, the stop message, and what not to
 * send). Where they disagree, Beanconqueror's shipping code wins for anything
 * on the socket. Until it has been tried against a real machine, every
 * number here is somebody else's reading of it.
 *
 * The module speaks two ways:
 *
 * - **A WebSocket on port 81** that pushes the machine's state about five
 *   times a second, whatever is happening. This is where the shot is seen:
 *   which program is running, pump pressure, flow, water through.
 * - **HTTP on port 80.** Commands are plain GETs under `/api/action/` (start
 *   or stop a program, power on, standby), from Wi-Fi firmware 0.12; the older
 *   `/ajax/post` endpoint, with a numbered `key`, answers the slower questions
 *   — the device's name and firmware (105), and the full status and setpoint
 *   arrays (150), which carry the group temperature and the water tank that
 *   the socket leaves out.
 */

export type Program = 'p1' | 'p2' | 'p3' | 'man'
export const PROGRAMS: readonly Program[] = ['p1', 'p2', 'p3', 'man']
export const PROGRAM_LABEL: Record<Program, string> = { p1: 'P1', p2: 'P2', p3: 'P3', man: 'M' }

/** `groupStatus` 1–4, in that order. Anything else (0, the paddle, a purge) is not a shot. */
export function programOf(group: number): Program | null {
  return PROGRAMS[group - 1] ?? null
}

/** The other way, for the stop message, which names the group by its number. */
export function groupOf(program: Program): number {
  return PROGRAMS.indexOf(program) + 1
}

export type Power = 'off' | 'on' | 'eco' | 'sleep'
const POWER: Record<number, Power> = { 0: 'off', 1: 'on', 2: 'eco', 3: 'sleep' }

/** One message off the socket, in units somebody would say out loud. */
export interface MachineReading {
  /** When it arrived on the phone. */
  at: number
  power: Power
  /** The raw `groupStatus`: 0 idle, 1–4 a program running, above that something else. */
  group: number
  /** The program running, when what is running is a shot. */
  program: Program | null
  /** The machine's `statusPhase`, as sent: 0 idle; what the rest mean is still to be seen. */
  phase: number
  /** Pump pressure at the group, bar. */
  bar: number
  /** Water through the group, ml/s, by the machine's own flowmeter. */
  flowMl: number
  /** Water through so far this shot, ml. */
  volumeMl: number
  /** The coffee boiler, °C, when the message says. */
  boilerC: number | null
  /** The steam boiler, bar. */
  steamBar: number | null
  alarms: string[]
  warnings: string[]
  /** Each program's water volume as set on the machine, when the message carries them. */
  doses: ProgramDoses | null
}

/**
 * The water each program stops at, set on the machine (its "doses", one per
 * button), in millilitres as Beanconqueror shows them. P1–P3 end themselves
 * there; Manual has none. Finca reads them and never writes them.
 */
export type ProgramDoses = Partial<Record<'p1' | 'p2' | 'p3', number>>

/** `{key1, key2, key3}`, from the socket's `doses` or from `GET /api/doses`. */
export function parseDoses(value: unknown): ProgramDoses | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const out: ProgramDoses = {}
  ;(['p1', 'p2', 'p3'] as const).forEach((program, i) => {
    const ml = num(raw[`key${i + 1}`])
    if (ml !== null && ml > 0) out[program] = Math.round(ml)
  })
  return Object.keys(out).length > 0 ? out : null
}

/**
 * About how much water a shot of this yield takes through the group. Not all
 * the water reaches the cup: the puck keeps roughly its own weight and a bit
 * more, and the flowmeter counts what fills the headspace. So a yield plus
 * about 1.2 times the dose, which puts an 18 g dose to 36 g at about 58 ml.
 * A first guess, said as one ("about") wherever it is shown, until the
 * shots recorded with the machine give the real figure.
 */
export function waterForYield(yieldG: number, doseG: number): number {
  return Math.round(yieldG + doseG * 1.2)
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * A socket message, or null for anything that is not a status broadcast (the
 * module also answers keepalives and commands on the same socket).
 *
 * The scaling is Beanconqueror's: pressure, flow and volume arrive in tenths,
 * the steam boiler in hundredths, the coffee boiler already in degrees. One
 * correction is theirs too. On the water line the pressure transducer reads
 * the mains, about a bar, with the pump off, so with no program running the
 * pressure and flow are taken as nothing rather than reported.
 */
export function parseFrame(raw: string, at = Date.now()): MachineReading | null {
  let json: Record<string, unknown>
  try {
    json = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return null
  }
  if (!json || typeof json !== 'object' || !('status' in json) || !('groupStatus' in json)) return null
  const group = num(json.groupStatus) ?? 0
  const running = group !== 0
  const tenths = (key: string) => {
    const value = num(json[key])
    return value === null ? 0 : Math.round(value) / 10
  }
  const steam = num(json.pumpServicesPress)
  return {
    at,
    power: POWER[num(json.status) ?? 0] ?? 'off',
    group,
    program: programOf(group),
    phase: num(json.statusPhase) ?? 0,
    bar: running ? tenths('pumpPress') : 0,
    flowMl: running ? tenths('realtimeFlow') : 0,
    volumeMl: tenths('counterVol'),
    boilerC: num(json.tempBoilerCoffe),
    steamBar: steam === null ? null : Math.round(steam) / 100,
    alarms: bitsToWords(num(json.alarms) ?? 0, ALARMS),
    warnings: bitsToWords(num(json.warnings) ?? 0, WARNINGS),
    doses: parseDoses(json.doses),
  }
}

/**
 * The alarm bits, in the words the card uses. The Home Assistant integration
 * has the machine's own names for them ("NTC boiler CC" and so on); those are
 * for a technician, so every probe and transducer fault is said the same way,
 * as a fault to look at on the machine, which shows the code.
 */
const SENSOR_FAULT = 'A sensor fault — the machine shows which'
const ALARMS: Record<number, string> = {
  0: 'No flow from the pump',
  1: 'The tank is empty',
  2: 'The boiler took too long to fill',
  3: 'No water tank',
  4: SENSOR_FAULT,
  5: SENSOR_FAULT,
  6: SENSOR_FAULT,
  7: SENSOR_FAULT,
  8: SENSOR_FAULT,
  9: SENSOR_FAULT,
  10: SENSOR_FAULT,
  11: SENSOR_FAULT,
  12: SENSOR_FAULT,
  13: SENSOR_FAULT,
  14: SENSOR_FAULT,
  15: SENSOR_FAULT,
}
const WARNINGS: Record<number, string> = {
  0: 'Filling the tank',
  5: 'Filling the tank for the first time',
  6: 'Filling the boiler for the first time',
  7: 'The machine is locked',
  8: 'The boiler is low on water',
}

function bitsToWords(code: number, words: Record<number, string>): string[] {
  const said = new Set<string>()
  for (let bit = 0; bit < 16; bit++) {
    if (code & (1 << bit) && words[bit]) said.add(words[bit])
  }
  return [...said]
}

/* -------------------------------------------------------------------------- */
/* The slower questions                                                        */
/* -------------------------------------------------------------------------- */

/** The device answering at an address: what it calls itself and its Wi-Fi firmware. */
export interface MachineIdentity {
  name: string | null
  firmware: string | null
}

export function parseIdentity(body: string): MachineIdentity | null {
  try {
    const json = JSON.parse(body) as Record<string, unknown>
    if (!json || typeof json !== 'object') return null
    return {
      name: typeof json.name === 'string' && json.name.trim() ? json.name.trim() : null,
      firmware: typeof json.fwVer === 'string' ? json.fwVer : null,
    }
  } catch {
    return null
  }
}

/**
 * Whether the Wi-Fi firmware has the `/api/` commands and the socket, which
 * arrived in 0.12. A version that cannot be read is given the benefit of the
 * doubt; the probe asks `/api/runtime` as well, which is the real test.
 */
export function firmwareRecentEnough(firmware: string | null): boolean {
  if (!firmware) return true
  const [major, minor] = firmware.split('.').map((part) => Number.parseInt(part, 10))
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return true
  return major > 0 || minor >= 12
}

/** What the machine card shows that the socket does not carry. */
export interface MachineInfo {
  at: number
  power: Power
  /** The group, °C: what the coffee actually meets. */
  groupC: number | null
  groupSetC: number | null
  boilerC: number | null
  /** The coffee boiler's setpoint: the brew temperature, as the machine is set. */
  boilerSetC: number | null
  steamBar: number | null
  /** False when the level sensor says the tank needs water. */
  tankOk: boolean | null
  alarms: string[]
  warnings: string[]
}

/**
 * `key=150`'s parallel arrays. The indices are ha-sanremo-you's: `status[12]`
 * the power state, 13 and 14 alarms and warnings, 15 the group and 16 the
 * coffee boiler in tenths of a degree, 18 the steam boiler in hundredths of a
 * bar, 23 the tank's level sensor (1 is fine).
 *
 * The setpoints, in tenths: `settings[1]` is the coffee boiler's, the one
 * written by `key=200` id 1, and `settings[2]` the group's (the filter
 * holder's), written by id 3. The two integrations name these differently;
 * this pairing is from which id each of chrisfuss's controls writes and which
 * index the same control reads back.
 */
export function parseInfo(body: string, at = Date.now()): MachineInfo | null {
  let json: Record<string, unknown>
  try {
    json = JSON.parse(body) as Record<string, unknown>
  } catch {
    return null
  }
  const status = Array.isArray(json?.status) ? (json.status as unknown[]) : null
  if (!status) return null
  const settings = Array.isArray(json.settings) ? (json.settings as unknown[]) : []
  const at_ = (list: unknown[], i: number) => num(list[i])
  const scaled = (value: number | null, by: number) => (value === null ? null : Math.round((value / by) * 10) / 10)
  const level = at_(status, 23)
  return {
    at,
    power: POWER[at_(status, 12) ?? 0] ?? 'off',
    groupC: scaled(at_(status, 15), 10),
    groupSetC: scaled(at_(settings, 2), 10),
    boilerC: scaled(at_(status, 16), 10),
    boilerSetC: scaled(at_(settings, 1), 10),
    steamBar: (() => {
      const raw = at_(status, 18)
      return raw === null ? null : Math.round(raw) / 100
    })(),
    tankOk: level === null ? null : level !== 0,
    alarms: bitsToWords(at_(status, 13) ?? 0, ALARMS),
    warnings: bitsToWords(at_(status, 14) ?? 0, WARNINGS),
  }
}

/* -------------------------------------------------------------------------- */
/* Asking                                                                      */
/* -------------------------------------------------------------------------- */

export const PATH_POST = '/ajax/post'
export const PATH_RUNTIME = '/api/runtime'
export const PATH_DOSES = '/api/doses'
export const KEY_IDENTITY = '105'
export const KEY_INFO = '150'
export const KEY_SET = '200'

/** The brew temperature the machine accepts, as both integrations bound it. */
export const BREW_TEMP_MIN_C = 80
export const BREW_TEMP_MAX_C = 100

/**
 * Setting the coffee boiler's temperature: `key=200`, id 1, the value in
 * tenths of a degree (the YOU takes tenths for every setpoint, where the
 * Cube takes whole degrees for the same id). Null outside the range, which
 * is not sent. The module answers `result: false` while it applies some
 * changes, so whether it took is read back from `key=150`, not from the
 * answer.
 */
export function brewTempForm(celsius: number): Record<string, string> | null {
  if (!Number.isFinite(celsius) || celsius < BREW_TEMP_MIN_C || celsius > BREW_TEMP_MAX_C) return null
  return { key: KEY_SET, id: '1', value: String(Math.round(celsius * 10)) }
}

export function actionPath(program: Program, action: 'start' | 'stop'): string {
  return `/api/action/${program}/${action}`
}

export function powerPath(on: boolean): string {
  return on ? '/api/action/on' : '/api/action/standby'
}

/**
 * The stop, as a socket message: `key` 220, the running group's number, and
 * a value of 0. It is what Beanconqueror sends to stop by weight, because it
 * is the quickest way to the pump. A group of 0 is refused here rather than
 * sent: Beanconqueror's note on this message is that 0 would switch the
 * machine off.
 */
export function stopMessage(group: number): string | null {
  if (!Number.isInteger(group) || group < 1 || group > 4) return null
  return JSON.stringify({ key: 220, id: group, value: 0 })
}

/** What keeps the socket open: an empty object every few seconds, as Beanconqueror sends. */
export const KEEPALIVE = '{}'

/**
 * An address as somebody might type it — with `http://`, a trailing slash,
 * spaces — as the bare host the plugin wants. Null for anything that is not
 * a local address, which the plugin would refuse anyway; checked here too so
 * the field can say so before anything is sent.
 */
export function normaliseHost(typed: string): string | null {
  const host = typed
    .trim()
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/\/.*$/, '')
    .toLowerCase()
  if (!host) return null
  const [name, port, extra] = host.split(':')
  if (extra !== undefined) return null
  if (port !== undefined && !/^\d{1,5}$/.test(port)) return null
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.local$/.test(name)) return host
  const octets = name.split('.')
  if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o) && Number(o) <= 255)) return null
  const [a, b] = octets.map(Number)
  const local = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
  return local ? host : null
}
