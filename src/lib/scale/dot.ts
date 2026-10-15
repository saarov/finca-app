import type { ScaleReading } from './reading'

/**
 * The Timemore Black Mirror Dot, as bytes.
 *
 * Nothing here touches Bluetooth — it is the protocol and only the protocol,
 * so it can be read, and checked by hand against a capture, without a scale
 * or a phone in the loop. `link.ts` is what moves these bytes.
 *
 * Timemore publishes it now: the Black Mirror scale BLE protocol, v1.0.3
 * (github.com/TIMEMORE-COFFEE/open-scale-protocol). This file was first
 * written before that existed, from the GaggiMate project's driver for the
 * same scale (github.com/gaggimate/esp-arduino-ble-scales, src/scales/dot.cpp,
 * MIT), which was worked out from packet captures of Timemore's own app. The
 * capture was read correctly and labelled wrongly — the frame it called the
 * tare is a query, and the one it called a status poll is the tare — and
 * GaggiMate has since fixed its driver to match the published document. The
 * weight and battery frames were right all along. Where Timemore's document
 * and anything older disagree, the document wins.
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
/**
 * Commands go here, and only without a response: by Timemore's own table the
 * characteristic is write-without-response and nothing else. A write that asks
 * for a response is refused by the phone before it leaves, on iOS and in
 * Chrome alike, which is how Tare once did nothing at all — the app asked for
 * a response, the phone said no, and the scale never heard.
 */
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
 *   A5 5A | opcode | cmd | len (2, big-endian) | payload (len) | crc (2, big-endian)
 *
 * so a frame is `len + 8` bytes. The opcode is 01 for something the scale
 * reports by itself, 02 to read a setting and 03 to change one. The checksum
 * is CRC-16 (Timemore names it IBM, polynomial 8005, starting at FFFF, which
 * with the bits reflected as here is the variant usually called MODBUS) over
 * everything before it. Building frames rather than copying them is checked
 * by reproducing both frames from the original capture byte for byte:
 * `03 0D` → `64 D1`, `02 04` → `9A 00`.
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

function crc16(bytes: ArrayLike<number>): number {
  let crc = 0xffff
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1
  }
  return crc
}

function frame(opcode: number, cmd: number, payload: number[] = []): Uint8Array {
  const head = [MAGIC_0, MAGIC_1, opcode, cmd, payload.length >> 8, payload.length & 0xff, ...payload]
  const crc = crc16(head)
  return Uint8Array.of(...head, crc >> 8, crc & 0xff)
}

const WRITE = 0x03

/** Zero the scale. One frame; the scale answers it with success or failure. */
export const TARE = frame(WRITE, 0x0d)

/**
 * Weigh in grams. Sent once after subscribing. The Dot has no screen and so
 * no button for its unit: whichever app last set it decides, and a Dot left
 * in ounces by Timemore's app would otherwise report ounces here, read as
 * grams, a twenty-eighth of the water. This replaced a frame sent at the same
 * moment that, it turned out, was the tare — so connecting used to zero the
 * scale as a side effect, and no longer does.
 */
export const GRAMS = frame(WRITE, 0x06, [0x00])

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

  push(chunk: Uint8Array): ScaleReading[] {
    for (const byte of chunk) this.buffer.push(byte)
    const out: ScaleReading[] = []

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

function decode(cls: number, type: number, len: number, frame: number[]): ScaleReading | null {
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
