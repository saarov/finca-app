/**
 * The end of a pour-over, read off the scale: the dripper lifted off the
 * server.
 *
 * Not the end of the drawdown, which the scale cannot see. With the dripper
 * standing on the server and both on the scale, draining only moves water
 * from one to the other, and the reading holds still from the end of the
 * last pour to the last drip. What the scale does see is the dripper coming
 * off: the reading falls by the dripper, its paper and the wet grounds,
 * usually to below zero, and stays there. That is also the moment a brewer
 * would call the brew done, so it is the honest time to stop at.
 *
 * The owner swirls the brewer twice a brew, during the bloom and after the
 * last pour, on the scale, for no more than four seconds. A swirl moves the
 * reading about but never far below where it was for long, and never
 * steadily. So:
 *
 * - **Armed only after the last pour.** Nothing is watched until the reading
 *   has reached nine tenths of the brew water (`ARM_SHARE`: a pour a little
 *   short of the plan still counts, the pour before the last never does on
 *   any usual plan) and then held
 *   still (`SETTLE_MS`, within `SETTLE_RANGE_G`). The bloom swirl is long
 *   past by then, and a swirl straight after the last pour only delays the
 *   arming until it is over. The level it settles at is the plateau.
 * - **A drop, held, and steady.** The reading has to fall well below the
 *   plateau (`dropG`: at least `MIN_DROP_G`, more on a big brew), stay
 *   below it without once coming back for `HOLD_MS`, and be steady over the
 *   last `STEADY_MS` of that. A swirl that pushes the reading down comes back
 *   within its four seconds, and is not steady while it lasts.
 * - **Back-dated.** The stop is put at the first reading below the line, so
 *   the four seconds of making sure are not counted as brewing, the same way
 *   the start is put at the first pour.
 *
 * What it gets wrong is put right by putting the dripper back: the session
 * watches for the reading to return to the plateau for `PUT_BACK_MS` after a
 * stop, and takes that as the brew carrying on (see scaleSession.tsx).
 *
 * The numbers are a starting point. They are tuned against the fake Dot in
 * scripts/check-auto-stop.mjs, which is a script, and only real brews on the
 * real scale can say whether four seconds and sixty grams are right.
 */

/** Share of the brew water that has to be reached before anything is watched. */
const ARM_SHARE = 0.9
/** How long the reading must hold still for the pour to count as over. */
const SETTLE_MS = 2500
/** How still: the whole spread of readings over SETTLE_MS. */
const SETTLE_RANGE_G = 4
/** The least drop that can be the dripper: a light plastic one with wet grounds is well over this. */
const MIN_DROP_G = 60
/** On a bigger brew, a bigger share of the water: the grounds and what they hold grow with it. */
const DROP_SHARE = 0.3
/** How long the reading must stay down. Longer than the owner's longest swirl. */
export const HOLD_MS = 4000
/** And steady over the end of that, as a reading with nothing moving on the scale is. */
const STEADY_MS = 2000
const STEADY_RANGE_G = 8
/** After a stop, this long to put the dripper back and carry on. */
export const PUT_BACK_MS = 10_000

export type StopVerdict =
  | { kind: 'idle' }
  | { kind: 'armed'; plateauG: number }
  | { kind: 'stop'; at: number; plateauG: number; dropG: number }

interface Sample {
  at: number
  g: number
}

export function dropFor(brewWaterG: number): number {
  return Math.max(MIN_DROP_G, brewWaterG * DROP_SHARE)
}

/**
 * Fed every reading of a running brew, in order; answers with what it makes
 * of the brew so far. One per brew: `reset` when a new one starts.
 */
export class StopWatcher {
  private recent: Sample[] = []
  private plateau: number | null = null
  private below: Sample[] = []
  private done = false

  reset(): void {
    this.recent = []
    this.plateau = null
    this.below = []
    this.done = false
  }

  /**
   * `at` is wall-clock milliseconds, `g` the reading, `brewWaterG` what the
   * pours add up to (ice not included: it is not poured).
   */
  feed(at: number, g: number, brewWaterG: number): StopVerdict {
    if (this.done || brewWaterG <= 0) return { kind: 'idle' }

    const recent = this.recent
    recent.push({ at, g })
    while (recent.length > 0 && at - recent[0].at > SETTLE_MS) recent.shift()

    // Settled near the full weight: armed, at that level. Kept up to date
    // while it stays settled, so a late top-up moves the plateau with it.
    if (recent.length >= 3 && at - recent[0].at >= SETTLE_MS - 200) {
      const values = recent.map((s) => s.g)
      const spread = Math.max(...values) - Math.min(...values)
      const level = median(values)
      if (spread <= SETTLE_RANGE_G && level >= brewWaterG * ARM_SHARE) this.plateau = level
    }
    if (this.plateau === null) return { kind: 'idle' }

    const dropG = dropFor(brewWaterG)
    const line = this.plateau - dropG
    if (g >= line) {
      // Back above the line: whatever that was, it was not the dripper
      // coming off. A swirl ends here.
      this.below = []
      return { kind: 'armed', plateauG: this.plateau }
    }

    this.below.push({ at, g })
    const first = this.below[0]
    if (at - first.at < HOLD_MS) return { kind: 'armed', plateauG: this.plateau }

    const tail = this.below.filter((s) => at - s.at <= STEADY_MS).map((s) => s.g)
    const steady = tail.length >= 3 && Math.max(...tail) - Math.min(...tail) <= STEADY_RANGE_G
    if (!steady) return { kind: 'armed', plateauG: this.plateau }

    this.done = true
    return { kind: 'stop', at: first.at, plateauG: this.plateau, dropG }
  }
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
