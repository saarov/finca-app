/// <reference types="web-bluetooth" />
import { BleClient } from '@capacitor-community/bluetooth-le'
import * as Dot from './dot'
import * as Acaia from './acaia'
import type { ScaleReading } from './reading'
import type { ScaleModel } from './models'
import { nativeApp } from '../native'

export type { ScaleModel }

/**
 * The Bluetooth half of the scale: finding it, connecting, and moving the
 * bytes the model files (`dot.ts`, `acaia.ts`) describe.
 *
 * Loaded only when somebody actually reaches for a scale — `lib/scaleSession.tsx`
 * imports it dynamically — because it brings the Capacitor plugin with it,
 * and nobody without a scale should download that to open the Brew tab.
 *
 * One code path for both phones. The plugin is Capacitor's, and it answers in
 * two ways depending on where it finds itself:
 *
 * - Inside the iOS app it calls Core Bluetooth through the native bridge.
 *   Safari has no Web Bluetooth at all, which is the only reason that app
 *   exists.
 * - Anywhere else it falls through to its web implementation, which is Web
 *   Bluetooth — Chrome on Android, and Chrome on a Mac, which is the easiest
 *   place to try a change against a real scale (localhost is a secure
 *   context; the LAN address the phone uses is not, so Web Bluetooth is
 *   missing there).
 *
 * So nothing below asks which phone it is on — only which scale. The one
 * exception is `requestByName`, for a scale with more than one name.
 */


export interface ScaleDevice {
  id: string
  name: string
  /** Absent on a scale remembered before there was a second model: a Dot. */
  model?: ScaleModel
}

export interface ScaleHandlers {
  onReading: (reading: ScaleReading) => void
  /** The link went down without being asked to: out of range, switched off. */
  onDrop: () => void
}

export interface ScaleLink {
  device: ScaleDevice
  tare: () => Promise<void>
  close: () => Promise<void>
}

/** Thrown when the picker was dismissed: not a failure, and not worth a word. */
export class ScaleCancelled extends Error {}

/** Thrown when what was picked is not a scale this file can read. */
export class UnknownScale extends Error {}

/** Which generation an Acaia is cannot be known before connecting, so all three. */
const ACAIA_SERVICES = Object.values(Acaia.ACAIA_SERVICES).map((s) => s.service)

/**
 * What the picker looks for, per model: the names the scale might go by,
 * most likely first, and every service the model might turn out to have,
 * because Chrome refuses to touch a service that was not named up front.
 */
const PICKER: Record<ScaleModel, { names: readonly string[]; services: string[]; fallbackName: string }> = {
  dot: { names: [Dot.NAME_PREFIX], services: [Dot.DOT_SERVICE], fallbackName: 'Timemore scale' },
  lunar: { names: Acaia.ACAIA_NAMES.lunar, services: ACAIA_SERVICES, fallbackName: 'Acaia Lunar' },
  pearl: { names: Acaia.ACAIA_NAMES.pearl, services: ACAIA_SERVICES, fallbackName: 'Acaia Pearl' },
}

/** Whether a model speaks Acaia's protocol, which is every model that is not the Dot. */
const isAcaia = (model: ScaleModel | undefined): model is Acaia.AcaiaModel =>
  model !== undefined && model in Acaia.ACAIA_NAMES

let initialised: Promise<void> | null = null

function initialise(): Promise<void> {
  // Once per page. On iOS the first call is what asks for the Bluetooth
  // permission; asking again would only return the same answer.
  initialised ??= BleClient.initialize().catch((e: unknown) => {
    initialised = null
    throw e
  })
  return initialised
}

/**
 * Shows the system's list of nearby scales of one model, and returns the one
 * picked.
 *
 * On the web this has to run inside the tap that asked for it — Chrome will
 * not open the chooser otherwise — so the caller does nothing slow before
 * calling it, and this does nothing slow before `requestDevice`.
 */
export async function chooseScale(model: ScaleModel): Promise<ScaleDevice> {
  await initialise()
  await BleClient.setDisplayStrings({
    scanning: 'Looking for your scale…',
    cancel: 'Cancel',
    availableDevices: 'Scales nearby',
    noDeviceFound: 'No scale found. Is it switched on?',
  }).catch(() => {})
  const picker = PICKER[model]
  try {
    const device = await requestByName(picker.names, picker.services)
    return { id: device.deviceId, name: device.name ?? picker.fallbackName, model }
  } catch (e: unknown) {
    // Chrome says NotFoundError for a dismissed chooser; the native picker
    // says it was cancelled. Either way the person changed their mind.
    const text = e instanceof Error ? `${e.name} ${e.message}` : String(e)
    if (/cancel|NotFoundError/i.test(text)) throw new ScaleCancelled()
    throw e
  }
}

/**
 * The picker, for a scale that might go by any of several names.
 *
 * The plugin's picker filters on one name prefix. That is the plugin's limit
 * and not the platforms', and the two platforms are got round differently,
 * which is the one place in this file that asks where it is running:
 *
 * - In the iOS app the list of scales is the plugin's own, drawn natively,
 *   and one prefix is all it can be given. So the phone listens first, with
 *   no list on screen, for which of the names is actually in the room
 *   (`nameNearby`), and the picker is then opened for that one.
 * - Web Bluetooth's chooser takes any number of filters; the plugin's web
 *   half just never passes more than one. Its call to `requestDevice` is
 *   intercepted for the length of this one and given a filter per name. The
 *   plugin has to be the caller all the same, since a device it did not ask
 *   for itself is one it will not connect to. Nothing here may be slow: the
 *   chooser only opens inside the tap that asked for it.
 *
 * A model with one name goes straight to the plugin, as it always has.
 */
async function requestByName(names: readonly string[], services: string[]) {
  if (names.length === 1) {
    return BleClient.requestDevice({ namePrefix: names[0], optionalServices: services })
  }
  if (nativeApp()) {
    const namePrefix = await nameNearby(names)
    return BleClient.requestDevice({ namePrefix, optionalServices: services })
  }
  const bluetooth = navigator.bluetooth
  const original = bluetooth.requestDevice
  bluetooth.requestDevice = (options?: RequestDeviceOptions) =>
    original.call(bluetooth, {
      optionalServices: options?.optionalServices,
      filters: names.map((namePrefix) => ({ namePrefix })),
    })
  try {
    return await BleClient.requestDevice({ namePrefix: names[0], optionalServices: services })
  } finally {
    bluetooth.requestDevice = original
  }
}

/** How long to listen for a name before giving up and asking for the likeliest. */
const NAME_PATIENCE_MS = 5000
/** How long to keep listening, once one name is heard, for a likelier one. */
const NAME_SETTLE_MS = 800

/**
 * Listens for scales and answers with the name to ask the picker for: the
 * earliest in the list that something nearby is using.
 *
 * Earliest, not first heard, so that two scales of one model from different
 * years do not make the answer a matter of which one advertised sooner; a
 * later name waits a moment for an earlier one to turn up. With nothing heard
 * in time it is the first name, and the picker is left to say that no scale
 * was found, which it does in the words set above.
 */
function nameNearby(names: readonly string[]): Promise<string> {
  return new Promise((resolve) => {
    let best = names.length
    let settled = false
    let settle: number | undefined
    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(patience)
      window.clearTimeout(settle)
      // Stopped before the picker opens: the plugin refuses to start its own
      // scan while this one is still running.
      void BleClient.stopLEScan()
        .catch(() => {})
        .then(() => resolve(names[Math.min(best, names.length - 1)] ?? names[0]))
    }
    const patience = window.setTimeout(finish, NAME_PATIENCE_MS)
    BleClient.requestLEScan({}, (result) => {
      // The picker filters on the device's name, so that is what is matched;
      // the advertised name is a second chance at the same answer.
      const heard = [result.device.name, result.localName]
      const index = names.findIndex((name) => heard.some((h) => h?.startsWith(name)))
      if (index === -1 || index >= best) return
      best = index
      if (best === 0) finish()
      else settle ??= window.setTimeout(finish, NAME_SETTLE_MS)
    }).catch(finish)
  })
}

/**
 * Connects to a scale and starts the readings.
 *
 * `remembered` is a scale chosen on an earlier launch. iOS will reconnect to
 * one by its id without scanning, once it has been told the id again; the web
 * mostly cannot (Chrome's `getDevices` is still behind a flag on many phones),
 * which is why only the app reconnects on its own.
 */
export async function openScale(
  device: ScaleDevice,
  handlers: ScaleHandlers,
  { remembered = false }: { remembered?: boolean } = {},
): Promise<ScaleLink> {
  await initialise()
  if (remembered) {
    const known = await BleClient.getDevices([device.id]).catch(() => [])
    if (known.length === 0) throw new Error('That scale is not nearby.')
  }

  let closing = false
  let stop: (() => void) | null = null
  const onDisconnect = () => {
    stop?.()
    if (!closing) handlers.onDrop()
  }

  // The Dot can hold its end of the last connection open for a moment after
  // it ends, and the first attempt after that fails. GaggiMate's driver
  // retries three times, half a second apart, and so does this — for every
  // model, since a retry costs a scale that connects first time nothing.
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await BleClient.connect(device.id, onDisconnect, { timeout: 10_000 })
      lastError = null
      break
    } catch (e: unknown) {
      lastError = e
      await BleClient.disconnect(device.id).catch(() => {})
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  if (lastError) throw lastError

  const services = await BleClient.getServices(device.id).catch(() => [])
  const session = await (isAcaia(device.model)
    ? startAcaia(device.id, services, handlers)
    : startDot(device.id, services, handlers)
  ).catch(async (e: unknown) => {
    closing = true
    await BleClient.disconnect(device.id).catch(() => {})
    throw e
  })
  stop = session.stop

  return {
    device,
    tare: session.tare,
    close: async () => {
      closing = true
      session.stop()
      await BleClient.stopNotifications(device.id, session.service, session.notify).catch(() => {})
      await BleClient.disconnect(device.id).catch(() => {})
    },
  }
}

type Services = Awaited<ReturnType<typeof BleClient.getServices>>

/** What each model's setup hands back to `openScale`. */
interface Session {
  service: string
  notify: string
  tare: () => Promise<void>
  /** Stops anything the model runs on a timer. Safe to call twice. */
  stop: () => void
}

const hasService = (services: Services, uuid: string) =>
  services.some((s) => s.uuid.toLowerCase() === uuid)

/* -------------------------------------------------------------------------- */
/* Timemore Black Mirror Dot                                                   */
/* -------------------------------------------------------------------------- */

async function startDot(deviceId: string, services: Services, handlers: ScaleHandlers): Promise<Session> {
  if (!hasService(services, Dot.DOT_SERVICE)) throw new UnknownScale()

  const parser = new Dot.DotParser()
  // The Dot sends nothing until the link is encrypted. Subscribing is what
  // asks for that: the characteristic refuses an unpaired reader, and the
  // phone answers the refusal by pairing — on iOS with a system prompt the
  // first time. That prompt can sit there for as long as it takes somebody
  // to read it, hence the long timeout.
  await BleClient.startNotifications(
    deviceId,
    Dot.DOT_SERVICE,
    Dot.DOT_NOTIFY,
    (value) => {
      for (const reading of parser.push(bytesOf(value))) handlers.onReading(reading)
    },
    { timeout: 30_000 },
  )
  await BleClient.writeWithoutResponse(deviceId, Dot.DOT_SERVICE, Dot.DOT_COMMAND, view(Dot.POLL)).catch(() => {})

  return {
    service: Dot.DOT_SERVICE,
    notify: Dot.DOT_NOTIFY,
    tare: async () => {
      // With a response, both of them, so a write that never landed is an
      // error here rather than a scale that quietly did not zero. The poll is
      // not optional: the Dot acknowledges a tare and does nothing until it
      // arrives.
      await BleClient.write(deviceId, Dot.DOT_SERVICE, Dot.DOT_COMMAND, view(Dot.TARE))
      await BleClient.write(deviceId, Dot.DOT_SERVICE, Dot.DOT_COMMAND, view(Dot.POLL))
    },
    stop: () => {},
  }
}

/* -------------------------------------------------------------------------- */
/* Acaia: the Lunar and the Pearl                                              */
/* -------------------------------------------------------------------------- */

async function startAcaia(deviceId: string, services: Services, handlers: ScaleHandlers): Promise<Session> {
  const generation = (Object.keys(Acaia.ACAIA_SERVICES) as Acaia.AcaiaGeneration[]).find((g) =>
    hasService(services, Acaia.ACAIA_SERVICES[g].service),
  )
  if (!generation) throw new UnknownScale()
  const uuids = Acaia.ACAIA_SERVICES[generation]

  // Write without a response where the characteristic allows it, which is
  // how the driver writes; with one where it does not, rather than have the
  // write refused outright.
  const command = services
    .find((s) => s.uuid.toLowerCase() === uuids.service)
    ?.characteristics.find((c) => c.uuid.toLowerCase() === uuids.command)
  const send = (bytes: Uint8Array) =>
    command?.properties.writeWithoutResponse === false
      ? BleClient.write(deviceId, uuids.service, uuids.command, view(bytes))
      : BleClient.writeWithoutResponse(deviceId, uuids.service, uuids.command, view(bytes))

  let heardWeight = false
  let stopped = false
  let lastBeat = Date.now()
  const beat = () => {
    if (stopped) return
    lastBeat = Date.now()
    void (async () => {
      if (!heardWeight) await send(Acaia.IDENTIFY)
      for (const bytes of Acaia.HEARTBEAT) await send(bytes)
    })().catch(() => {})
  }

  const parser = new Acaia.AcaiaParser(generation)
  const deliver = (value: DataView) => {
    for (const reading of parser.push(bytesOf(value))) {
      if (reading.kind === 'weight') heardWeight = true
      handlers.onReading(reading)
    }
    // The keep-alive rides on the readings as well as on its own interval.
    // With the phone locked, the iOS app is kept running by Bluetooth
    // (`bluetooth-central` in Info.plist) and the page is woken for each
    // notification, but a page in the background cannot count on its timers
    // firing on time — and a heartbeat that slips past the Lunar's patience
    // is a scale that stops talking until the phone is picked up again. A
    // reading arriving is proof the page is awake, so it is the moment to
    // send one that is due.
    if (Date.now() - lastBeat >= Acaia.HEARTBEAT_MS) beat()
  }

  await BleClient.startNotifications(deviceId, uuids.service, uuids.notify, deliver, { timeout: 30_000 })
  // On the current generation the command characteristic can notify too, and
  // the driver listens on both; a scale that answers there should be heard.
  if (uuids.command !== uuids.notify && command?.properties.notify) {
    await BleClient.startNotifications(deviceId, uuids.service, uuids.command, deliver).catch(() => {})
  }

  await send(Acaia.IDENTIFY)
  await send(Acaia.REQUEST_EVENTS)

  // The keep-alive. Without it a Lunar goes quiet after a few seconds and
  // the weight on screen freezes, which is worse than no weight: it looks
  // like a reading. Until the first weight arrives the identification goes
  // out again with each beat, in case the first one landed before the scale
  // was listening.
  // Checked four times a beat rather than set to the beat, so the reading
  // path above and this one share a single clock and never send two at once.
  const interval = window.setInterval(() => {
    if (Date.now() - lastBeat >= Acaia.HEARTBEAT_MS * 0.75) beat()
  }, Acaia.HEARTBEAT_MS / 4)

  return {
    service: uuids.service,
    notify: uuids.notify,
    tare: () => send(Acaia.TARE),
    stop: () => {
      stopped = true
      window.clearInterval(interval)
    },
  }
}

/* -------------------------------------------------------------------------- */

function bytesOf(value: DataView): Uint8Array {
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}
