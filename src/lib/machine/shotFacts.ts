import { finalGrams, type WeightCurve } from '../scale/curve'

/**
 * What a shot did, read off its curve: the few figures worth having beside the
 * chart when dialling in.
 *
 * - **First drops**: when the scale first read a gram. The time from the pump
 *   to the cup is the earliest sign of a grind too fine or too coarse, before
 *   the shot time says so.
 * - **Pre-infusion**: how long the pressure stayed low before the shot came
 *   up to pressure, and at what. Read off the pressure, not off the machine's
 *   own phase (`WeightCurve.ph`), whose values have not been seen on the
 *   machine yet. "Up to pressure" is the first step at four fifths of the
 *   shot's peak; anything under two seconds is the pump ramping, not a
 *   pre-infusion, and is not reported as one.
 * - **Pressure**: the mean over the shot proper, from the end of the
 *   pre-infusion to the last step still at half the peak, so the ramp down
 *   after the stop does not drag it under what the puck actually saw.
 * - **Peak flow**: the scale's, in grams a second over a second, when there
 *   was a scale; the machine's flowmeter, in ml/s, when there was not.
 *
 * Pure, and null wherever the curve cannot say: a shot with no scale has no
 * first drops, one with no pressure is not a shot.
 */
export interface ShotFacts {
  /** From the pump starting to its last reading. */
  timeS: number
  firstDropsS: number | null
  preinfusion: { s: number; bar: number } | null
  pressureBar: number | null
  peakBar: number
  yieldG: number | null
  peakFlow: { value: number; unit: 'g/s' | 'ml/s' } | null
}

const UP_TO_PRESSURE = 0.8
const STILL_PRESSED = 0.5
const MIN_PREINFUSION_S = 2
const FIRST_DROPS_G = 1

const round1 = (value: number) => Math.round(value * 10) / 10

export function shotFacts(curve: WeightCurve): ShotFacts | null {
  const bar = curve.bar
  if (!bar) return null
  const readings = bar.map((v, i) => ({ i, v })).filter((p): p is { i: number; v: number } => p.v !== null)
  if (readings.length < 2) return null
  const peakBar = Math.max(...readings.map((p) => p.v))
  if (!(peakBar > 0)) return null
  const step = curve.stepS
  const last = readings[readings.length - 1].i

  const upAt = readings.find((p) => p.v >= peakBar * UP_TO_PRESSURE)?.i ?? 0
  const before = readings.filter((p) => p.i < upAt)
  const preinfusion =
    upAt * step >= MIN_PREINFUSION_S && before.length > 0
      ? { s: Math.round(upAt * step), bar: round1(before.reduce((sum, p) => sum + p.v, 0) / before.length) }
      : null

  let lastPressed = upAt
  for (const p of readings) if (p.i >= upAt && p.v >= peakBar * STILL_PRESSED) lastPressed = p.i
  const proper = readings.filter((p) => p.i >= upAt && p.i <= lastPressed)
  const pressureBar = proper.length > 0 ? round1(proper.reduce((sum, p) => sum + p.v, 0) / proper.length) : null

  const firstDropsIndex = curve.g.findIndex((g) => g !== null && g >= FIRST_DROPS_G)
  const firstDropsS = firstDropsIndex >= 0 ? Math.round(firstDropsIndex * step) : null

  return {
    timeS: Math.round(last * step),
    firstDropsS,
    preinfusion,
    pressureBar,
    peakBar: round1(peakBar),
    yieldG: finalGrams(curve),
    peakFlow: peakFlowOf(curve),
  }
}

function peakFlowOf(curve: WeightCurve): ShotFacts['peakFlow'] {
  const span = Math.max(1, Math.round(1 / curve.stepS))
  let best: number | null = null
  for (let i = span; i < curve.g.length; i++) {
    const a = curve.g[i - span]
    const b = curve.g[i]
    if (a === null || b === null) continue
    const rate = (b - a) / (span * curve.stepS)
    if (best === null || rate > best) best = rate
  }
  if (best !== null && best > 0) return { value: round1(best), unit: 'g/s' }
  const machine = (curve.mf ?? []).filter((v): v is number => v !== null)
  const top = machine.length > 0 ? Math.max(...machine) : 0
  return top > 0 ? { value: round1(top), unit: 'ml/s' } : null
}
