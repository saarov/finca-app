import { BleClient } from '@capacitor-community/bluetooth-le'
import { DOT_COMMAND, DOT_NOTIFY, DOT_SERVICE, DotParser, NAME_PREFIX, POLL, TARE, type DotReading } from './dot'

/**
 * The Bluetooth half of the scale: finding it, connecting, and moving the
 * bytes `dot.ts` describes.
 *
 * Loaded only when somebody actually reaches for a scale — `lib/scale.tsx`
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
 *   place to try a change against the real scale (localhost is a secure
 *   context; the LAN address the phone uses is not, so Web Bluetooth is
 *   missing there).
 *
 * So nothing below asks which phone it is on.
 */

export interface ScaleDevice {
  id: string
  name: string
}

export interface ScaleHandlers {
  onReading: (reading: DotReading) => void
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
export class NotADot extends Error {}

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
 * Shows the system's list of nearby scales and returns the one picked.
 *
 * On the web this has to run inside the tap that asked for it — Chrome will
 * not open the chooser otherwise — so the caller does nothing slow before
 * calling it, and this does nothing slow before `requestDevice`.
 */
export async function chooseScale(): Promise<ScaleDevice> {
  await initialise()
  await BleClient.setDisplayStrings({
    scanning: 'Looking for your scale…',
    cancel: 'Cancel',
    availableDevices: 'Scales nearby',
    noDeviceFound: 'No scale found. Is it switched on?',
  }).catch(() => {})
  try {
    const device = await BleClient.requestDevice({
      namePrefix: NAME_PREFIX,
      optionalServices: [DOT_SERVICE],
    })
    return { id: device.deviceId, name: device.name ?? 'Timemore scale' }
  } catch (e: unknown) {
    // Chrome says NotFoundError for a dismissed chooser; the native picker
    // says it was cancelled. Either way the person changed their mind.
    const text = e instanceof Error ? `${e.name} ${e.message}` : String(e)
    if (/cancel|NotFoundError/i.test(text)) throw new ScaleCancelled()
    throw e
  }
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
  const onDisconnect = () => {
    if (!closing) handlers.onDrop()
  }

  // The Dot can hold its end of the last connection open for a moment after
  // it ends, and the first attempt after that fails. The driver this is based
  // on retries three times, half a second apart, and so does this.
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
  if (!services.some((s) => s.uuid.toLowerCase() === DOT_SERVICE)) {
    closing = true
    await BleClient.disconnect(device.id).catch(() => {})
    throw new NotADot()
  }

  const parser = new DotParser()
  // The Dot sends nothing until the link is encrypted. Subscribing is what
  // asks for that: the characteristic refuses an unpaired reader, and the
  // phone answers the refusal by pairing — on iOS with a system prompt the
  // first time. That prompt can sit there for as long as it takes somebody
  // to read it, hence the long timeout.
  await BleClient.startNotifications(
    device.id,
    DOT_SERVICE,
    DOT_NOTIFY,
    (value) => {
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
      for (const reading of parser.push(bytes)) handlers.onReading(reading)
    },
    { timeout: 30_000 },
  )
  await BleClient.writeWithoutResponse(device.id, DOT_SERVICE, DOT_COMMAND, view(POLL)).catch(() => {})

  return {
    device,
    tare: async () => {
      // With a response, both of them, so a write that never landed is an
      // error here rather than a scale that quietly did not zero. The poll is
      // not optional: the Dot acknowledges a tare and does nothing until it
      // arrives.
      await BleClient.write(device.id, DOT_SERVICE, DOT_COMMAND, view(TARE))
      await BleClient.write(device.id, DOT_SERVICE, DOT_COMMAND, view(POLL))
    },
    close: async () => {
      closing = true
      await BleClient.stopNotifications(device.id, DOT_SERVICE, DOT_NOTIFY).catch(() => {})
      await BleClient.disconnect(device.id).catch(() => {})
    },
  }
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}
