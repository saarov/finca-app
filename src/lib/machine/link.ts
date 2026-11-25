import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import {
  KEEPALIVE,
  KEY_IDENTITY,
  KEY_INFO,
  PATH_POST,
  PATH_RUNTIME,
  PATH_DOSES,
  actionPath,
  brewTempForm,
  firmwareRecentEnough,
  parseFrame,
  parseIdentity,
  parseInfo,
  powerPath,
  stopMessage,
  parseDoses,
  type ProgramDoses,
  type MachineInfo,
  type MachineReading,
  type Program,
} from './you'

/**
 * The machine's connection: the socket kept open, the HTTP asked through, and
 * the failures put into words.
 *
 * Loaded only when there is a machine to talk to — `machineSession.tsx`
 * imports it dynamically — because it brings `@capacitor/core` with it. That
 * is already the scale's lazy chunk; nothing here reaches the main bundle.
 *
 * Everything goes through Finca's own native plugin (`ios/App/App/MachinePlugin.swift`,
 * `FincaMachine`), not through `fetch` or `WebSocket`. The page is
 * https://fincacafe.casa and the machine is plain http on the local network,
 * and WebKit will not let the one reach the other; the plugin is native and
 * can. `registerPlugin` rather than `lib/native.ts`'s `callNative`, because
 * the socket's messages arrive as events and that needs `addListener`.
 */

interface FincaMachinePlugin {
  request(options: {
    host: string
    path: string
    method?: 'GET' | 'POST'
    form?: Record<string, string>
  }): Promise<{ status: number; body: string }>
  open(options: { host: string }): Promise<void>
  send(options: { data: string }): Promise<void>
  close(): Promise<void>
  addListener(event: 'frame', listener: (event: { data: string }) => void): Promise<PluginListenerHandle>
  addListener(
    event: 'state',
    listener: (event: { state: 'open' | 'closed'; reason?: string; code?: string }) => void,
  ): Promise<PluginListenerHandle>
}

const Machine = registerPlugin<FincaMachinePlugin>('FincaMachine')

/** The machine remembered on this phone. */
export interface MachineDevice {
  host: string
  name: string | null
  firmware: string | null
}

/**
 * A failure in words for the person holding the phone. URLError's codes, as
 * the plugin passes them on: -1009 is "not connected", which is also what
 * iOS answers when Local Network access for Finca is off, so that case names
 * both possibilities; -1004 is nothing answering at that address; -1001 is a
 * timeout.
 */
export function describeFailure(error: unknown): string {
  const code = (error as { code?: string } | null)?.code
  switch (code) {
    case '-1009':
      return 'Finca can’t reach the machine. Check the phone is on the same Wi-Fi as the machine, and that Local Network is on for Finca in Settings → Privacy & Security.'
    case '-1004':
    case '-1003':
      return 'Nothing answered at that address. Check the machine is switched on and the address is right.'
    case '-1001':
      return 'The machine didn’t answer in time. Check the phone is on the same Wi-Fi as the machine.'
    default:
      return 'Couldn’t reach the machine. Check the phone is on the same Wi-Fi as the machine.'
  }
}

/** Thrown when an address answers but is not a YOU new enough to talk to. */
export class NotAMachine extends Error {}

async function post(host: string, key: string): Promise<string> {
  const answer = await Machine.request({ host, path: PATH_POST, method: 'POST', form: { key } })
  if (answer.status !== 200) throw new NotAMachine(`HTTP ${answer.status}`)
  return answer.body
}

/**
 * Asks whatever is at `host` whether it is a YOU this file can talk to: its
 * name and Wi-Fi firmware (key 105), then `/api/runtime`, which only exists
 * from firmware 0.12, the version that also opened the socket.
 */
export async function probe(host: string): Promise<MachineDevice> {
  const identity = parseIdentity(await post(host, KEY_IDENTITY))
  if (!identity) throw new NotAMachine('That address answered, but not as a Sanremo machine.')
  if (!firmwareRecentEnough(identity.firmware)) {
    throw new NotAMachine(
      `The machine’s Wi-Fi firmware is ${identity.firmware}, and Finca needs 0.12 or later. Sanremo’s own app can update it.`,
    )
  }
  const runtime = await Machine.request({ host, path: PATH_RUNTIME })
  if (runtime.status !== 200) {
    throw new NotAMachine('The machine answered, but not to the commands Finca uses. Its Wi-Fi firmware may need updating.')
  }
  return { host, name: identity.name, firmware: identity.firmware }
}

export interface MachineHandlers {
  onReading: (reading: MachineReading) => void
  /**
   * `open` once messages are arriving. `closed` when the socket went and
   * will be tried again by itself; `taken` when it went quiet while open,
   * which is what another app connecting to the machine looks like (the
   * module serves one socket at a time).
   */
  onState: (state: 'open' | 'closed' | 'taken', reason?: string) => void
}

/** Keepalive cadence, and how long silence lasts before the socket counts as taken. */
const KEEPALIVE_MS = 5000
const SILENT_MS = 4000
/** Waits between attempts to reopen, growing to the last and staying there. */
const RETRY_MS = [1500, 4000, 10_000, 30_000]
/** How long the socket's stop has to show before the HTTP stop is sent too. */
const STOP_CONFIRM_MS = 600

export class MachineLink {
  private handles: PluginListenerHandle[] = []
  private keepalive: ReturnType<typeof setInterval> | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private attempts = 0
  private lastFrameAt = 0
  private opened = false
  private closedByUs = false
  private last: MachineReading | null = null

  constructor(
    readonly host: string,
    private readonly handlers: MachineHandlers,
  ) {}

  async open(): Promise<void> {
    this.closedByUs = false
    if (this.handles.length === 0) {
      const handles = await Promise.all([
        Machine.addListener('frame', ({ data }) => this.frame(data)),
        Machine.addListener('state', ({ state, reason }) => {
          if (state === 'closed') this.dropped(reason ?? 'Closed')
        }),
      ])
      // Closed while the listeners were being added (the tab changed in
      // that moment): they are not this link's to keep.
      if (this.closedByUs) {
        await Promise.all(handles.map((handle) => handle.remove()))
        return
      }
      this.handles = handles
    }
    await this.connect()
  }

  private async connect(): Promise<void> {
    if (this.closedByUs) return
    this.opened = false
    this.lastFrameAt = 0
    try {
      await Machine.open({ host: this.host })
    } catch (error) {
      this.dropped(describeFailure(error))
      return
    }
    this.startKeepalive()
  }

  private frame(data: string): void {
    const reading = parseFrame(data)
    this.lastFrameAt = Date.now()
    if (!reading) return
    if (!this.opened) {
      this.opened = true
      this.attempts = 0
      this.handlers.onState('open')
    }
    this.last = reading
    this.handlers.onReading(reading)
  }

  private startKeepalive(): void {
    this.stopKeepalive()
    const openedAt = Date.now()
    this.keepalive = setInterval(() => {
      const since = Date.now() - (this.lastFrameAt || openedAt)
      if (since >= SILENT_MS + KEEPALIVE_MS) {
        // Open, and nothing for longer than the module ever goes quiet: it
        // is talking to somebody else now. Beanconqueror reads it the same
        // way. Closed from this side, and tried again later rather than at
        // once, so as not to snatch it back from whoever has it.
        void Machine.close().catch(() => undefined)
        this.dropped('Another app is connected to the machine.', true)
        return
      }
      void Machine.send({ data: KEEPALIVE }).catch(() => undefined)
    }, KEEPALIVE_MS)
  }

  private stopKeepalive(): void {
    if (this.keepalive !== null) clearInterval(this.keepalive)
    this.keepalive = null
  }

  private dropped(reason: string, taken = false): void {
    this.stopKeepalive()
    this.opened = false
    this.last = null
    if (this.closedByUs) return
    this.handlers.onState(taken ? 'taken' : 'closed', reason)
    if (this.retry !== null) return
    const wait = RETRY_MS[Math.min(this.attempts, RETRY_MS.length - 1)] * (taken ? 3 : 1)
    this.attempts += 1
    this.retry = setTimeout(() => {
      this.retry = null
      void this.connect()
    }, wait)
  }

  async close(): Promise<void> {
    this.closedByUs = true
    this.stopKeepalive()
    if (this.retry !== null) clearTimeout(this.retry)
    this.retry = null
    const handles = this.handles
    this.handles = []
    await Promise.all(handles.map((handle) => handle.remove()))
    await Machine.close().catch(() => undefined)
  }

  /** Starts a program. Resolves once the machine has taken the command, not once the pump runs. */
  async start(program: Program): Promise<void> {
    const answer = await Machine.request({ host: this.host, path: actionPath(program, 'start') })
    if (answer.status !== 200) throw new Error(`HTTP ${answer.status}`)
  }

  /**
   * Stops the shot that is running. The socket first, because it is the
   * shorter way to the pump and every tenth of a second is a gram or more in
   * the cup; then, if the next messages do not show the group idle, the
   * HTTP stop as well, which says the same thing more slowly. Never sent
   * with nothing running: see `stopMessage`.
   */
  async stop(program: Program, group: number): Promise<void> {
    const message = stopMessage(group)
    if (message) await Machine.send({ data: message }).catch(() => undefined)
    await new Promise((resolve) => setTimeout(resolve, message ? STOP_CONFIRM_MS : 0))
    if (this.last && this.last.group === 0) return
    await Machine.request({ host: this.host, path: actionPath(program, 'stop') }).catch(() => undefined)
  }

  async power(on: boolean): Promise<void> {
    const answer = await Machine.request({ host: this.host, path: powerPath(on) })
    if (answer.status !== 200) throw new Error(`HTTP ${answer.status}`)
  }

  /** Sets the brew temperature; see `brewTempForm`. Confirmed by reading `info()` after. */
  async setBrewTemp(celsius: number): Promise<void> {
    const form = brewTempForm(celsius)
    if (!form) throw new Error(`Out of range: ${celsius}`)
    const answer = await Machine.request({ host: this.host, path: PATH_POST, method: 'POST', form })
    if (answer.status !== 200) throw new Error(`HTTP ${answer.status}`)
  }

  /** Each program's water volume, read from the machine (`GET /api/doses`). */
  async doses(): Promise<ProgramDoses | null> {
    const answer = await Machine.request({ host: this.host, path: PATH_DOSES })
    if (answer.status !== 200) return null
    try {
      return parseDoses(JSON.parse(answer.body))
    } catch {
      return null
    }
  }

  async info(): Promise<MachineInfo | null> {
    return parseInfo(await post(this.host, KEY_INFO))
  }
}
