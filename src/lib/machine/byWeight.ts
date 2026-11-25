/**
 * Stopping a shot at a weight: when to send the stop so that the cup ends up
 * at the recipe's yield.
 *
 * The scale says what is in the cup and the machine stops when told, but not
 * at once and not cleanly. After the stop goes out there is the time it takes
 * to arrive and close the valve, and then whatever is already between the
 * basket and the cup keeps falling. At two grams a second that is a gram or
 * two, which on a 36 g shot is the difference between the recipe and not. So
 * the stop is sent early, by a lag: when the weight plus the flow over the
 * lag reaches the target —
 *
 *     grams + flow × lag ≥ target
 *
 * — and the lag is learned. After every stop the cup is watched until it
 * settles, and what arrived after the stop, over the flow at the stop, is how
 * long the lag really was. The lag the next shot uses moves part of the way
 * towards it (`LEARN`), so one odd shot does not undo several good ones. Each
 * program has its own, because a profile that ramps the pressure down at the
 * end drips differently from one that holds it.
 *
 * Beanconqueror does this the same way, starting from a lag a little under a
 * second and adjusting it per button; Dialing YOU does too, with a calibration
 * pass. The starting second here is theirs, and the rest is a first guess
 * that only shots on the real machine can settle.
 *
 * Guards, each because the alternative is a stop nobody asked for:
 *
 * - **Not in the first five seconds** (`MIN_SHOT_MS`). The cup going on, a
 *   tare landing late, the scale being knocked: early readings are the ones
 *   most likely to be something other than coffee.
 * - **Only on a fresh reading** (`FRESH_MS`). A scale that has stopped
 *   reporting has stopped knowing. The session does not feed stale readings,
 *   but the check is here so it does not depend on that.
 * - **Only with something flowing** (`MIN_FLOW`). A reading over the target
 *   with no flow is not a shot reaching its weight.
 * - **Once.** After it has said stop, it says nothing more for that shot.
 *
 * Pure: no timers, no storage, no machine. `scripts/check-machine-stop.mjs`
 * feeds it shots.
 */

export const DEFAULT_LAG_S = 1
export const LAG_MIN_S = 0.3
export const LAG_MAX_S = 3
/** How far the lag moves towards what was measured, per shot. */
export const LEARN = 0.4
export const MIN_SHOT_MS = 5000
export const FRESH_MS = 1000
/** g/s. Below this nothing is really coming out. */
export const MIN_FLOW = 0.3
/** The window the flow is measured over: long enough to steady it, short enough to follow it. */
const FLOW_WINDOW_MS = 1500
/** After the stop: settled once the reading has held within SETTLE_RANGE_G for SETTLE_HOLD_MS... */
const SETTLE_HOLD_MS = 1500
const SETTLE_RANGE_G = 0.3
/** ...or, failing that, whatever it reads this long after. */
const SETTLE_GIVE_UP_MS = 6000

export function clampLag(lagS: number): number {
  if (!Number.isFinite(lagS)) return DEFAULT_LAG_S
  return Math.min(LAG_MAX_S, Math.max(LAG_MIN_S, lagS))
}

export type StopVerdict = { kind: 'wait' } | { kind: 'stop'; at: number; grams: number; flow: number }

interface Sample {
  at: number
  g: number
}

/**
 * One shot's worth of deciding. `begin` when the pump starts, `feed` every
 * scale reading; after it has said stop, `settle` is fed the readings that
 * follow until it answers with the lag it measured.
 */
export class WeightStopper {
  private target: number | null = null
  private lagS = DEFAULT_LAG_S
  private shotAt = 0
  private samples: Sample[] = []
  private fired: { at: number; grams: number; flow: number } | null = null
  private settling: Sample[] = []
  private done = false

  begin(shotAt: number, targetG: number, lagS: number): void {
    this.target = targetG > 0 ? targetG : null
    this.lagS = clampLag(lagS)
    this.shotAt = shotAt
    this.samples = []
    this.fired = null
    this.settling = []
    this.done = false
  }

  reset(): void {
    this.target = null
    this.samples = []
    this.fired = null
    this.settling = []
    this.done = false
  }

  get stoppedAt(): { at: number; grams: number; flow: number } | null {
    return this.fired
  }

  /** g/s over the trailing window, or null with too little to go on. */
  flow(): number | null {
    const first = this.samples[0]
    const last = this.samples[this.samples.length - 1]
    if (!first || !last || last.at - first.at < FLOW_WINDOW_MS / 2) return null
    return (last.g - first.g) / ((last.at - first.at) / 1000)
  }

  feed(at: number, grams: number, now = at): StopVerdict {
    if (this.target === null || this.fired) return { kind: 'wait' }
    this.samples.push({ at, g: grams })
    while (this.samples.length > 2 && this.samples[0].at < at - FLOW_WINDOW_MS) this.samples.shift()
    if (at - this.shotAt < MIN_SHOT_MS) return { kind: 'wait' }
    if (now - at > FRESH_MS) return { kind: 'wait' }
    const flow = this.flow()
    if (flow === null || flow < MIN_FLOW) return { kind: 'wait' }
    if (grams + flow * this.lagS < this.target) return { kind: 'wait' }
    this.fired = { at, grams, flow }
    return { kind: 'stop', at, grams, flow }
  }

  /**
   * The readings after the stop, until the cup has settled. Answers with the
   * lag those readings measured, once, and null until then — or for good, if
   * the stop was never this stopper's, or the cup was disturbed (a reading
   * that falls well below the weight at the stop is the cup coming off, and
   * says nothing about the lag).
   */
  settle(at: number, grams: number): number | null {
    const fired = this.fired
    if (!fired || this.done) return null
    if (grams < fired.grams - 2) {
      this.done = true
      return null
    }
    this.settling.push({ at, g: grams })
    const holdFrom = at - SETTLE_HOLD_MS
    const recent = this.settling.filter((s) => s.at >= holdFrom)
    const held =
      this.settling[0].at <= holdFrom &&
      Math.max(...recent.map((s) => s.g)) - Math.min(...recent.map((s) => s.g)) <= SETTLE_RANGE_G
    if (!held && at - fired.at < SETTLE_GIVE_UP_MS) return null
    this.done = true
    return measuredLag(fired.grams, grams, fired.flow)
  }
}

/** What a stop's after-drip says the lag was. */
export function measuredLag(gramsAtStop: number, settledG: number, flowAtStop: number): number {
  if (!(flowAtStop > 0)) return DEFAULT_LAG_S
  return clampLag(Math.max(0, settledG - gramsAtStop) / flowAtStop)
}

/** The next shot's lag: part of the way from the old one towards what was measured. */
export function learnLag(previousS: number, measuredS: number): number {
  return clampLag(previousS + LEARN * (clampLag(measuredS) - previousS))
}
