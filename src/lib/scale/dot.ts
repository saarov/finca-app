/**
 * The Timemore Black Mirror Dot, as bytes.
 *
 * Nothing here touches Bluetooth — it is the protocol and only the protocol,
 * so it can be read, and checked by hand against a capture, without a scale
 * or a phone in the loop. `link.ts` is what moves these bytes.
 *
 * Timemore does not publish any of this. It is taken from the GaggiMate
 * project's driver for the same scale (github.com/gaggimate/esp-arduino-ble-scales,
 * src/scales/dot.cpp, MIT), which was worked out from iOS PacketLogger
 * captures of Timemore's own app and confirmed against real hardware. Where
 * that driver says it is guessing, this file says so too.
 *
 * The Dot has no screen. Whatever reads it — Timemore's app, or this one — is
 * the display, which is the whole reason it is worth integrating: without a
 * phone showing the weight, it is a coaster.
 */

/** Full 128-bit forms: the BLE plugin will not take the 16-bit shorthand. */
const uuid16 = (short: string) => `0000${short}-0000-1000-8000-00805f9b34fb`

export const DOT_SERVICE = uuid16('fff0')
/** Weight and battery frames arrive here, as notifications. */
export const DOT_NOTIFY = uuid16('fff1')
/** Commands go here. */
export const DOT_COMMAND = uuid16('fff2')

/**
 * What the picker filters on. The Dot advertises as `TIMEMORE_Dot…`; the
 * filter is the brand rather than the model so that a scale whose name is
 * not quite what the driver saw still turns up in the list, and the service
 * check after connecting is what decides whether Finca can actually read it.
 */
export const NAME_PREFIX = 'TIMEMORE'

/*
 * Every frame, both directions:
 *
 *   A5 5A | class | type | len (2, big-endian) | payload (len) | crc (2)
 *
 * so a frame is `len + 8` bytes. The two commands below are copied whole from
 * the capture, trailer included — the driver never worked out the checksum,
 * and nothing here needs to, because these are the only two frames sent.
 */
const MAGIC_0 = 0xa5
const MAGIC_1 = 0x5a
const HEADER_AND_TRAILER = 8

/**
 * A frame claiming a payload longer than this is a desynced read rather than
 * a frame. The known ones carry 9 bytes at most; without a ceiling, one
 * garbled length would leave the parser waiting forever for bytes that are
 * never coming, and the weight would freeze.
 */
const MAX_PAYLOAD = 64

/** Zero the scale. It only takes effect once `POLL` follows it. */
export const TARE = Uint8Array.of(0xa5, 0x5a, 0x02, 0x04, 0x00, 0x00, 0x9a, 0x00)

/**
 * Sent once after subscribing, and again straight after `TARE`. The driver
 * calls it the handshake; what it does as far as anyone can tell is ask for
 * status, and the scale acknowledges a tare without acting on it until it
 * arrives.
 */
export const POLL = Uint8Array.of(0xa5, 0x5a, 0x03, 0x0d, 0x00, 0x00, 0x64, 0xd1)

export type DotReading =
  | { kind: 'weight'; grams: number }
  | { kind: 'battery'; percent: number }

/**
 * Turns the notification stream into readings.
 *
 * A notification is not a frame. Two can arrive in one, or one can be split
 * across two, so the bytes are buffered and frames are cut out of the buffer
 * as they complete. Anything before a frame's magic is dropped, which is also
 * how the parser finds its feet again after a bad read.
 */
export class DotParser {
  private buffer: number[] = []

  push(chunk: Uint8Array): DotReading[] {
    for (const byte of chunk) this.buffer.push(byte)
    const out: DotReading[] = []

    for (;;) {
      const start = this.buffer.indexOf(MAGIC_0)
      if (start === -1) {
        this.buffer = []
        break
      }
      if (start > 0) this.buffer.splice(0, start)
      if (this.buffer.length < HEADER_AND_TRAILER) break
      if (this.buffer[1] !== MAGIC_1) {
        this.buffer.shift()
        continue
      }

      const len = (this.buffer[4] << 8) | this.buffer[5]
      if (len > MAX_PAYLOAD) {
        this.buffer.shift()
        continue
      }
      const frameLen = len + HEADER_AND_TRAILER
      if (this.buffer.length < frameLen) break

      const frame = this.buffer.splice(0, frameLen)
      const reading = decode(frame[2], frame[3], len, frame)
      if (reading) out.push(reading)
    }

    return out
  }
}

function decode(cls: number, type: number, len: number, frame: number[]): DotReading | null {
  if (cls === 0x01 && type === 0x01 && len === 9) {
    // Signed, big-endian, tenths of a gram. Signed matters: lift the cup
    // after taring and the scale reads below zero, and an unsigned read of
    // that is four hundred million grams. The five bytes after it are
    // probably flow, which the driver never confirmed — Finca works flow out
    // from the weights itself rather than trust a guess.
    const raw = (frame[6] << 24) | (frame[7] << 16) | (frame[8] << 8) | frame[9]
    return { kind: 'weight', grams: raw / 10 }
  }
  if (cls === 0x01 && type === 0x05 && len === 2) {
    // Roughly every thirty seconds. The first payload byte has only ever been
    // seen as 0x02; the second is the charge, 0–100.
    return { kind: 'battery', percent: Math.max(0, Math.min(100, frame[7])) }
  }
  return null
}
