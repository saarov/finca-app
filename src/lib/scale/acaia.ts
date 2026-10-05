import type { ScaleReading } from './reading'

/**
 * Acaia scales, the Lunar and the Pearl, as bytes.
 *
 * Like `dot.ts`, this is the protocol and nothing else, so it can be read
 * against a capture without a scale in the room; `link.ts` moves the bytes.
 *
 * Acaia publishes no protocol either, but theirs is the most picked-over in
 * coffee: Decent's app, Beanconqueror and pyacaia all speak it. This follows
 * GaggiMate's driver (github.com/gaggimate/esp-arduino-ble-scales,
 * src/scales/acaia.cpp, MIT), which is maintained by people with the scales
 * on their counters.
 *
 * It is a chattier protocol than the Dot's. An Acaia sends nothing until it
 * has been told who is asking and what to send, and it stops again unless it
 * hears from the phone every couple of seconds — see `HEARTBEAT_MS`.
 */

/**
 * Three generations, three sets of UUIDs, one protocol. Which one a scale
 * has is found after connecting, from the services it actually offers.
 *
 * - `current`: the Lunar and the Pearl from 2021 on, the Pearl S, and most
 *   Acaia scales since. A Microchip transparent-UART service, with separate
 *   characteristics for readings and commands.
 * - `legacy`: older Lunars and Pearls. One characteristic does both.
 * - `umbra`: the Umbra line, which also moves the weight within its frame.
 */
export const ACAIA_SERVICES = {
  current: {
    service: '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    notify: '49535343-1e4d-4bd9-ba61-23c647249616',
    command: '49535343-8841-43f4-a8d4-ecbe34729bb3',
  },
  legacy: {
    service: '00001820-0000-1000-8000-00805f9b34fb',
    notify: '00002a80-0000-1000-8000-00805f9b34fb',
    command: '00002a80-0000-1000-8000-00805f9b34fb',
  },
  umbra: {
    service: '0000fe40-cc7a-482a-984a-7f2ed5b3e58f',
    notify: '0000fe42-8e22-4541-9d4c-21edae82ed19',
    command: '0000fe41-8e22-4541-9d4c-21edae82ed19',
  },
} as const

export type AcaiaGeneration = keyof typeof ACAIA_SERVICES

/**
 * The names a scale answers to, per model, most likely first.
 *
 * Acaia names a scale after its model rather than its maker, and has changed
 * its mind about how. A Lunar from 2021 on is `LUNAR-…`; a Pearl from 2021 on
 * is `PEARL-…` and a Pearl S `PEARLS…`, both found by `PEARL`. Before that,
 * every Acaia called itself `ACAIA…` or, on later firmware, `PROCH…`,
 * whatever the model: that is the original Pearl, the one with the FCC ID
 * ending AC1000 on its back, which is the Pearl Finca was first asked to
 * read. Decent's app sorts the same five names the same way.
 *
 * So the Pearl has three names and the picker takes one, which `link.ts`
 * works around in a different way on each side of the plugin. An old Lunar
 * shares the old names and so turns up under the Pearl; it is the same
 * protocol and reads the same. The Lunar keeps its one name because that
 * path has been tried on a real scale and a second name would put it through
 * the search below for nothing.
 */
export const ACAIA_NAMES = {
  lunar: ['LUNAR'],
  pearl: ['PEARL', 'PROCH', 'ACAIA'],
} as const satisfies Record<string, readonly string[]>

export type AcaiaModel = keyof typeof ACAIA_NAMES

/** How often the phone has to speak for the scale to keep talking. */
export const HEARTBEAT_MS = 2000

/*
 * Every message, both directions:
 *
 *   EF DD | type | payload … | checksum (2)
 *
 * where the payload's first byte is the payload's own length, itself
 * included, and the checksum is two running byte sums over the payload — one
 * of the even positions, one of the odd. Unlike the Dot's trailer, this one
 * is worked out and checked: a message that fails it is dropped rather than
 * read as a weight.
 */
const HEADER_0 = 0xef
const HEADER_1 = 0xdd

const MessageType = {
  SYSTEM: 0x00,
  TARE: 0x04,
  HANDSHAKE: 0x06,
  INFO: 0x07,
  STATUS: 0x08,
  IDENTIFY: 0x0b,
  EVENT: 0x0c,
} as const

const EventType = {
  WEIGHT: 0x05,
} as const

function checksum(payload: readonly number[]): [number, number] {
  let even = 0
  let odd = 0
  payload.forEach((byte, i) => {
    if (i % 2 === 0) even = (even + byte) & 0xff
    else odd = (odd + byte) & 0xff
  })
  return [even, odd]
}

function message(type: number, payload: readonly number[]): Uint8Array {
  return Uint8Array.of(HEADER_0, HEADER_1, type, ...payload, ...checksum(payload))
}

/** An event message: the payload is prefixed with its own length. */
function event(body: readonly number[]): Uint8Array {
  return message(MessageType.EVENT, [body.length + 1, ...body])
}

/**
 * Says who is asking. The scale does not check what — every client sends the
 * same fifteen dashes — but it will not send readings to a phone that has not
 * said something here.
 */
export const IDENTIFY = message(MessageType.IDENTIFY, Array(15).fill(0x2d))

/** Which events to send: weight, battery, timer, key presses, settings. */
export const REQUEST_EVENTS = event([0, 1, 1, 2, 2, 5, 3, 4])

/**
 * The keep-alive, as three messages: a system ping, the event request again,
 * and a handshake. Re-sending the event request every time is what the driver
 * does, and it doubles as a retry if the first request was missed.
 */
export const HEARTBEAT = [
  message(MessageType.SYSTEM, [0x02, 0x00]),
  REQUEST_EVENTS,
  message(MessageType.HANDSHAKE, [0x00]),
] as const

export const TARE = message(MessageType.TARE, [0x00])

/**
 * Turns the notification stream into readings, buffering across
 * notifications the same way the Dot's parser does and for the same reasons.
 */
export class AcaiaParser {
  private buffer: number[] = []

  constructor(private readonly generation: AcaiaGeneration) {}

  push(chunk: Uint8Array): ScaleReading[] {
    for (const byte of chunk) this.buffer.push(byte)
    const out: ScaleReading[] = []

    for (;;) {
      // Find the header; anything before it is the tail of something broken.
      let start = -1
      for (let i = 0; i + 1 < this.buffer.length; i++) {
        if (this.buffer[i] === HEADER_0 && this.buffer[i + 1] === HEADER_1) {
          start = i
          break
        }
      }
      if (start === -1) {
        // Keep a lone trailing EF: its DD may be in the next notification.
        this.buffer = this.buffer.at(-1) === HEADER_0 ? [HEADER_0] : []
        break
      }
      if (start > 0) this.buffer.splice(0, start)

      // Header, type, and at least the length byte.
      if (this.buffer.length < 4) break
      const payloadLen = this.buffer[3]
      if (payloadLen < 1) {
        this.buffer.splice(0, 2)
        continue
      }
      const total = 3 + payloadLen + 2
      if (this.buffer.length < total) break

      const frame = this.buffer.splice(0, total)
      const payload = frame.slice(3, 3 + payloadLen)
      const [even, odd] = checksum(payload)
      if (even !== frame[total - 2] || odd !== frame[total - 1]) continue

      const reading = this.decode(frame[2], payload)
      if (reading) out.push(reading)
    }

    return out
  }

  private decode(type: number, payload: number[]): ScaleReading | null {
    if (type === MessageType.EVENT && payload[1] === EventType.WEIGHT && payload.length >= 8) {
      const grams = decodeWeight(payload.slice(2), this.generation === 'umbra')
      return grams === null ? null : { kind: 'weight', grams }
    }
    if (type === MessageType.STATUS && payload.length >= 2) {
      return { kind: 'battery', percent: Math.max(0, Math.min(100, payload[1] & 0x7f)) }
    }
    // Timer, key presses, acknowledgements, info: nothing Finca reads yet. The
    // scale's own start button arrives here as a key event, if one day it
    // should start Finca's clock too.
    //
    // Info is worth a word, because the driver this follows does act on it: it
    // takes an info message to mean the handshake went wrong and reconnects,
    // except on a Pearl S, which sends one on every connection and would never
    // get past it. Finca has never reconnected on one, so a Pearl S needs no
    // exception here, only for this to stay a message that is read past.
    return null
  }
}

/**
 * Six bytes: the value, a scale (how many places to move the point), and a
 * sign bit. The value is little-endian in bytes 0–1 on most scales; the Umbra
 * puts it big-endian in bytes 2–3.
 */
function decodeWeight(w: number[], umbra: boolean): number | null {
  const value = umbra ? (w[2] << 8) | w[3] : (w[1] << 8) | w[0]
  const places = w[4]
  if (places < 1 || places > 4) return null
  const grams = value / 10 ** places
  return w[5] & 0x02 ? -grams : grams
}
