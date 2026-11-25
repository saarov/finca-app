import type { Swirl } from './swirl'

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
  /**
   * The swirls the scale saw (scale/swirl.ts), in seconds of brew time.
   * Absent on a brew with none, and on every brew from before they were
   * looked for. It rides in the curve rather than in a column of its own
   * because it is only ever read beside it, and because a version of the app
   * that does not know the key reads the curve exactly as before.
   */
  swirls?: Swirl[]
  /**
   * An espresso shot pulled by the machine Finca was connected to
   * (lib/machineSession.tsx): pump pressure in bar and the machine's own
   * flow in ml/s, at the same step as `g` and from the same start, and the
   * program it ran. Absent on everything else. In the curve for the same
   * reasons as the swirls — read beside it, ignored by a version that does
   * not know the keys — and so a shot needs no schema change. A shot pulled
   * with no scale connected has a `g` of nothing but gaps.
   */
  bar?: (number | null)[]
  mf?: (number | null)[]
  prog?: ShotProgram
  /**
   * The machine's own `statusPhase` at each step, as it reported it. Kept
   * raw, and drawn nowhere yet: what its values mean (pre-infusion,
   * infusion, a profile's post-infusion) has not been seen on the machine,
   * and the shots recorded meanwhile are what will say. The pre-infusion the
   * shot's figures report is read off the pressure instead (machine/shotFacts.ts).
   */
  ph?: (number | null)[]
}

/** The machine's program, as `lib/machine/you.ts` names it; repeated here so a curve needs no machine code to read. */
export type ShotProgram = 'p1' | 'p2' | 'p3' | 'man'
const SHOT_PROGRAMS: readonly string[] = ['p1', 'p2', 'p3', 'man']

/** A machine's half of a curve, as the machine session records it. */
export interface MachineTrace {
  bar: (number | null)[]
  mf: (number | null)[]
  ph: (number | null)[]
  prog: ShotProgram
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
  private swirled: Swirl[] = []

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
    this.swirled = []
  }

  /**
   * A swirl, from `fromMs` to `toMs` of brew time: noted, and the line drawn
   * straight through it.
   *
   * While the brewer is being spun the scale reads its weight being thrown
   * about, which is not water going in or coming out. Left in, it is a burst
   * of spikes on the graph and, worse, the steepest second of the brew, so
   * "Fastest pour" on the saved brew would report the swirl. The steps it
   * covers are redrawn as a straight run from the reading before it to the
   * reading after: level for a swirl on a settled bed, and the pour's own
   * slope for one that began as the kettle lifted. A step with no reading
   * stays one; a swirl does not invent the scale having been there.
   */
  swirl(fromMs: number, toMs: number, kind: Swirl['k']): void {
    const stepMs = CURVE_STEP_S * 1000
    const first = Math.max(0, Math.floor(fromMs / stepMs))
    const last = Math.min(this.g.length - 1, Math.ceil(toMs / stepMs))
    this.swirled = [...this.swirled, { s: Math.round(fromMs / 100) / 10, e: Math.round(toMs / 100) / 10, k: kind }]
    if (last < first) return
    let before = first - 1
    while (before >= 0 && this.g[before] === null) before--
    let after = last + 1
    while (after < this.g.length && this.g[after] === null) after++
    const from = before >= 0 ? this.g[before] : null
    const to = after < this.g.length ? this.g[after] : null
    // Nothing either side to draw between: one end is held across.
    const a = from ?? to
    const b = to ?? from
    if (a === null || b === null) return
    for (let i = first; i <= last; i++) {
      if (this.g[i] === null) continue
      const share = (i - before) / (after - before)
      this.g[i] = Math.round((a + (b - a) * share) * 10) / 10
    }
  }

  /**
   * Drops everything recorded from `elapsedMs` on. A stop the scale back-dates
   * leaves its few seconds of making sure in the curve otherwise, and those
   * are the reading with the dripper off: not part of the brew.
   */
  trimTo(elapsedMs: number): void {
    const index = Math.ceil(elapsedMs / (CURVE_STEP_S * 1000))
    if (index < this.g.length) this.g.length = Math.max(0, index)
    this.swirled = this.swirled.filter((swirl) => swirl.s * 1000 < elapsedMs)
  }

  load(g: (number | null)[], swirls: Swirl[] = []): void {
    this.g = g.slice()
    this.swirled = swirls.slice()
  }

  /** The swirls so far. A new array each time one is added, so it can be state. */
  get swirls(): readonly Swirl[] {
    return this.swirled
  }

  /** The steps so far, for persisting and for drawing live. */
  get steps(): readonly (number | null)[] {
    return this.g
  }

  /** The curve to save, or null when there is nothing worth saving. */
  curve(): WeightCurve | null {
    const readings = this.g.filter((v) => v !== null).length
    if (readings < 2) return null
    return {
      v: 1,
      stepS: CURVE_STEP_S,
      g: this.g.slice(),
      ...(this.swirled.length > 0 ? { swirls: this.swirled.slice() } : {}),
    }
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
  const swirls = asSwirls(raw.swirls)
  const steps = (value: unknown) =>
    Array.isArray(value) && value.every((v) => v === null || typeof v === 'number')
      ? (value as (number | null)[])
      : null
  // The machine's half is kept only whole: pressure that makes sense, and a
  // program it names. Anything else and the curve is the scale's alone, as
  // it would have been from a version that never knew the keys.
  const bar = steps(raw.bar)
  const mf = steps(raw.mf) ?? []
  const ph = steps(raw.ph)
  const shot = bar && typeof raw.prog === 'string' && SHOT_PROGRAMS.includes(raw.prog)
  return {
    v: 1,
    stepS: raw.stepS,
    g: raw.g,
    ...(swirls.length > 0 ? { swirls } : {}),
    ...(shot ? { bar, mf, prog: raw.prog, ...(ph ? { ph } : {}) } : {}),
  }
}

/**
 * The curve to save for a brew: the scale's, with the machine's shot laid in
 * beside it when there was one. With a shot and no scale, the curve is the
 * shot's alone, its weights all gaps. Neither: null, and nothing is saved.
 */
export function withMachine(curve: WeightCurve | null, trace: MachineTrace | null): WeightCurve | null {
  const pressured = trace ? trace.bar.filter((v) => v !== null).length : 0
  if (!trace || pressured < 2) return curve
  const base: WeightCurve = curve ?? { v: 1, stepS: CURVE_STEP_S, g: trace.bar.map(() => null) }
  return { ...base, bar: trace.bar.slice(), mf: trace.mf.slice(), ph: trace.ph.slice(), prog: trace.prog }
}

/** Whether a curve has any weight in it at all, as against being a shot's pressure alone. */
export function hasWeights(curve: WeightCurve): boolean {
  return curve.g.some((v) => v !== null)
}

/** The swirls of a stored curve, the ones that make sense; never a reason to refuse the curve. */
export function asSwirls(value: unknown): Swirl[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (w): w is Swirl =>
      !!w &&
      typeof w === 'object' &&
      typeof w.s === 'number' &&
      typeof w.e === 'number' &&
      w.s >= 0 &&
      w.e >= w.s &&
      (w.k === 'bloom' || w.k === 'final'),
  )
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
