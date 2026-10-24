/**
 * What the scale read over the course of a brew, kept with the brew.
 *
 * Stored as weights at a fixed step of brew time rather than as timestamped
 * pairs: half the size, and the step is the only time information there is to
 * keep. "Brew time" is the timer's elapsed time, pauses taken out, so the
 * curve lines up with the clock the brew was run against and with any stage
 * plan saved beside it.
 *
 * Half a second a step. The Dot reports several times a second, and nothing
 * anybody would read off a pour — when a pour started, how fast it went, where
 * it levelled — needs finer than that; a four-minute pour-over comes to about
 * 480 numbers, a couple of kilobytes. `null` is a step with no reading, which
 * is what a scale dropping out mid-brew leaves behind, and drawing a line
 * through it would claim a reading nobody took.
 */
export interface WeightCurve {
  v: 1
  /** Seconds of brew time between consecutive entries in `g`. */
  stepS: number
  /** Grams, to a tenth, one per step from the start of the brew. */
  g: (number | null)[]
}

export const CURVE_STEP_S = 0.5

/**
 * A missed notification or two should not punch a hole in the line, so a gap
 * this short is filled with the reading before it. Anything longer is the
 * scale actually being gone, and stays a gap.
 */
const BRIDGE_STEPS = 2

export class CurveRecorder {
  private g: (number | null)[] = []

  /** Keeps the latest reading in each step. */
  record(elapsedMs: number, grams: number): void {
    const index = Math.floor(elapsedMs / (CURVE_STEP_S * 1000))
    if (index < 0 || index > 20_000) return
    const previous = this.g.length > 0 ? this.g[this.g.length - 1] : null
    const bridge = previous !== null && index - this.g.length <= BRIDGE_STEPS
    while (this.g.length < index) this.g.push(bridge ? previous : null)
    this.g[index] = Math.round(grams * 10) / 10
  }

  reset(): void {
    this.g = []
  }

  /**
   * Drops everything recorded from `elapsedMs` on. A stop the scale back-dates
   * leaves its few seconds of making sure in the curve otherwise, and those
   * are the reading with the dripper off: not part of the brew.
   */
  trimTo(elapsedMs: number): void {
    const index = Math.ceil(elapsedMs / (CURVE_STEP_S * 1000))
    if (index < this.g.length) this.g.length = Math.max(0, index)
  }

  load(g: (number | null)[]): void {
    this.g = g.slice()
  }

  /** The steps so far, for persisting and for drawing live. */
  get steps(): readonly (number | null)[] {
    return this.g
  }

  /** The curve to save, or null when there is nothing worth saving. */
  curve(): WeightCurve | null {
    const readings = this.g.filter((v) => v !== null).length
    return readings >= 2 ? { v: 1, stepS: CURVE_STEP_S, g: this.g.slice() } : null
  }
}

/** The last thing the scale read, which is what ended up in the cup. */
export function finalGrams(curve: WeightCurve | null | undefined): number | null {
  if (!curve) return null
  for (let i = curve.g.length - 1; i >= 0; i--) {
    const v = curve.g[i]
    if (v !== null) return v
  }
  return null
}

/**
 * A curve read back from the database or from storage, checked rather than
 * trusted: it is jsonb, and a row from some later version, or a hand-edited
 * one, should draw nothing rather than draw nonsense.
 */
export function asWeightCurve(value: unknown): WeightCurve | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<WeightCurve>
  if (raw.v !== 1 || typeof raw.stepS !== 'number' || !(raw.stepS > 0) || !Array.isArray(raw.g)) {
    return null
  }
  if (!raw.g.every((v) => v === null || typeof v === 'number')) return null
  return { v: 1, stepS: raw.stepS, g: raw.g }
}

/**
 * The curve as runs of points, split wherever there is no reading, so a
 * drawn line stops at a dropout instead of bridging it.
 */
export function curveRuns(
  g: readonly (number | null)[],
  stepS: number = CURVE_STEP_S,
): { s: number; g: number }[][] {
  const runs: { s: number; g: number }[][] = []
  let run: { s: number; g: number }[] = []
  g.forEach((v, i) => {
    if (v === null) {
      if (run.length) runs.push(run)
      run = []
    } else {
      run.push({ s: i * stepS, g: v })
    }
  })
  if (run.length) runs.push(run)
  return runs
}
