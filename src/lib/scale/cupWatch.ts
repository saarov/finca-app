/**
 * The bean cup, recognised as it goes on the scale, so the scale can be tared
 * under it without anyone touching Tare.
 *
 * A scale knows nothing but a weight, so "recognised" means the reading
 * stepping up by what the cup weighs, which the owner tells Settings once
 * (`scale:cup`). It is the step that counts, not where the reading ends up:
 * the cup put down on a scale that was showing 0.3 g, or with the empty
 * server still on it, is the same step, and a scale that was never zeroed
 * still recognises its cup.
 *
 * - **Settled, both sides.** A level is a reading that has held within
 *   `SETTLE_RANGE_G` for `SETTLE_MS`. A cup bounces as it lands and the
 *   scale's own filter takes a few readings to catch up, so nothing is
 *   judged in between, and a scoop of beans being poured is not a level
 *   until the scooping stops.
 * - **Close to the cup's weight.** Within `TOLERANCE_G`, or a share of the
 *   cup for a heavy one. Chaff and a damp rinse move a cup by a tenth or two;
 *   anything further off is something else being put down.
 * - **Once per time it goes on.** After a tare for the cup, nothing else is
 *   taken for it until the reading falls by about a cup again, which is the
 *   cup (with its beans, or without) coming off. Without that, a scoop of
 *   beans that happened to weigh what the cup does would be zeroed away in
 *   the middle of weighing them. Taking the empty cup off and putting it back
 *   tares it again, which is the right answer and costs nothing.
 * - **Any tare starts the watching over.** Whoever sent it, this one or the
 *   Tare button, the reading falls to zero a moment later, and that fall is
 *   the tare, not the cup coming off. So for `TARE_WAIT_MS` after one only a
 *   reading near zero is taken as the new level.
 *
 * The session only feeds it while the timer is idle and Start has not armed
 * the scale (Start tares on its own), so nothing here can touch a brew.
 *
 * What it can mistake for the cup is anything else that weighs the same,
 * put down on the scale before a brew: a dose of grounds tipped into the
 * brewer, for a cup that weighs about a dose. That tare costs a reading, and
 * Start tares again anyway. The numbers are a first guess, tried against
 * scripted readings in scripts/check-cup-tare.mjs; the owner's real cup and
 * scale are what can say whether they hold.
 */

/** How long a reading must hold still to be a level. */
const SETTLE_MS = 700
/** How still: the whole spread of readings over SETTLE_MS. */
const SETTLE_RANGE_G = 0.3
/** Smaller moves than this are the same level drifting, not something put down. */
const CHANGE_G = 0.4
/** How near the cup's weight a step must be. */
const TOLERANCE_G = 0.6
/** Or this share of it, for a heavy cup, whichever is more. */
const TOLERANCE_SHARE = 0.02
/** How near zero a level is the tare having taken. */
const ZERO_G = 0.5
/** How long after a tare the reading is given to come to zero. */
const TARE_WAIT_MS = 3000

/** The lightest and heaviest a cup can be remembered as. */
export const CUP_MIN_G = 2
export const CUP_MAX_G = 1000

export function cupTolerance(cupG: number): number {
  return Math.max(TOLERANCE_G, cupG * TOLERANCE_SHARE)
}

interface Sample {
  at: number
  g: number
}

/**
 * Fed every reading while the scale is free to be tared, in order; answers
 * `true` on the reading at which the cup has gone on and should be tared.
 */
export class CupWatcher {
  private recent: Sample[] = []
  private base: number | null = null
  private placed = false
  private tareUntil: number | null = null

  /** Forget the level and the cup: the scale is in someone else's hands. */
  reset(): void {
    this.recent = []
    this.base = null
    this.placed = false
    this.tareUntil = null
  }

  /** A tare was sent, by anyone. The fall to zero that follows is that. */
  tared(at: number): void {
    this.recent = []
    this.base = null
    this.tareUntil = at + TARE_WAIT_MS
  }

  feed(at: number, g: number, cupG: number): boolean {
    const recent = this.recent
    recent.push({ at, g })
    while (recent.length > 0 && at - recent[0].at > SETTLE_MS) recent.shift()
    if (recent.length < 3 || at - recent[0].at < SETTLE_MS - 150) return false

    const values = recent.map((s) => s.g)
    if (Math.max(...values) - Math.min(...values) > SETTLE_RANGE_G) return false
    const level = median(values)

    // Waiting on a tare: only zero is its answer. Past the wait, the tare
    // did not take (or the scale was already at zero and said nothing new),
    // and whatever it has settled at is the level from here.
    if (this.tareUntil !== null) {
      if (Math.abs(level) > ZERO_G && at <= this.tareUntil) return false
      this.tareUntil = null
      this.base = level
      return false
    }

    if (this.base === null || Math.abs(level - this.base) < CHANGE_G) {
      this.base = level
      return false
    }

    const step = level - this.base
    this.base = level
    const tolerance = cupTolerance(cupG)

    // Down by a cup or more: the cup is off, beans and all.
    if (step <= -(cupG - tolerance)) {
      this.placed = false
      return false
    }
    if (this.placed || Math.abs(step - cupG) > tolerance) return false

    this.placed = true
    return true
  }
}

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
