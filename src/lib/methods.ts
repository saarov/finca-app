import { formatClock, formatElapsed, formatRatio } from './format'

/**
 * The brewing engine.
 *
 * Every method is a row in this table; the Brew screen renders from the row
 * rather than branching on method name. Adding a method means adding a record
 * here, not touching the UI.
 */

// Order is the order of the tabs. Pour-over leads because it is the one with
// a plan to follow — the others are a timer and a number.
export const METHOD_IDS = ['pourover', 'espresso', 'aeropress', 'frenchpress'] as const
export type MethodId = (typeof METHOD_IDS)[number]

export interface Stage {
  id: string
  label: string
  /**
   * One or two characters naming this stage inside a bar segment, where the
   * full label will not fit. Set explicitly rather than derived, because no
   * rule gives sensible initials across a bloom, numbered pours and a
   * drawdown at once.
   */
  short?: string
  /**
   * Seconds from the start of the brew at which this stage begins, or null
   * for an untimed stage.
   *
   * An untimed stage never triggers and never dims — it stands in the list
   * purely as a weight to pour to. That is the honest model for a pour you
   * judge on the scale rather than the clock.
   */
  atS: number | null
  /**
   * Cumulative water target at the end of this stage, as a fraction of the
   * brew's total water. `null` means the stage involves no pouring.
   */
  waterPct: number | null
  /**
   * Show a countdown to the next stage while this one is running.
   *
   * Off for most stages: during a pour you are watching the scale, not the
   * clock, and a ticking number for every stage is noise. It earns its place
   * where the duration itself is the instruction — a bloom, or a steep.
   */
  countdown?: boolean
  hint?: string
}

export interface MethodDef {
  id: MethodId
  label: string
  blurb: string
  defaultDoseG: number
  /** Parts of water (or liquid yield) per part of dose. */
  defaultRatio: number
  defaultTargetS: number
  /**
   * A suggestion, not a default: water temperature starts unset and is only
   * recorded if it is actually entered. This is the placeholder and the value
   * the steppers start from.
   */
  suggestedTempC: number
  /**
   * Half a gram everywhere. Espresso is dialled in finer than that and French
   * press coarser, but a stepper is for nudging: an exact dose is typed into
   * the field, which still keeps a decimal place whatever the step is.
   */
  doseStep: number
  ratioStep: number
  grindHint: string
  /**
   * `weight` — the thing measured at the end is liquid out of the basket
   * (espresso). `water` — the thing measured is water in.
   */
  yieldMode: 'weight' | 'water'
  yieldLabel: string
  /** What the counter passing the target actually means for this method. */
  overrunLabel: string
  /**
   * How the target time is entered. A shot is a number of seconds; anything
   * measured in minutes is easier to read and set as `m:ss`.
   */
  timeFormat: 'seconds' | 'clock'
  /** Whether brewing onto ice makes sense for this method. */
  supportsIce: boolean
  stages: Stage[]
}

export const METHODS: Record<MethodId, MethodDef> = {
  espresso: {
    id: 'espresso',
    label: 'Espresso',
    blurb: 'Shot timer with live ratio',
    defaultDoseG: 18,
    defaultRatio: 2,
    defaultTargetS: 27,
    suggestedTempC: 93,
    doseStep: 0.5,
    ratioStep: 0.1,
    grindHint: 'Fine',
    yieldMode: 'weight',
    yieldLabel: 'Yield in cup',
    overrunLabel: 'over target',
    timeFormat: 'seconds',
    supportsIce: false,
    stages: [],
  },
  pourover: {
    id: 'pourover',
    label: 'Pour-over',
    blurb: 'V60 · staged pours',
    defaultDoseG: 15,
    defaultRatio: 16,
    defaultTargetS: 180,
    suggestedTempC: 94,
    doseStep: 0.5,
    ratioStep: 0.5,
    grindHint: 'Medium-fine',
    yieldMode: 'water',
    yieldLabel: 'Water poured',
    overrunLabel: 'past drawdown',
    timeFormat: 'clock',
    supportsIce: true,
    stages: [
      // Only the bloom is timed. The pours are poured to a weight on the
      // scale, so a countdown for each of them would be telling you to watch
      // the wrong thing.
      {
        id: 'bloom',
        label: 'Bloom',
        short: 'B',
        atS: 0,
        waterPct: 0.125,
        countdown: true,
        hint: 'Saturate the bed, swirl',
      },
      // A minute on the bloom, and the remaining two split evenly across the
      // three phases that follow. The target stays at 3:00: a longer bloom is
      // a different way to spend the same brew, not a longer one.
      { id: 'pour1', label: 'First pour', short: '1', atS: 60, waterPct: 0.6, hint: 'Steady spiral' },
      { id: 'pour2', label: 'Second pour', short: '2', atS: 100, waterPct: 1, hint: 'Finish to full weight' },
      // Drawdown pours nothing; it is the tail of the bar between the last
      // pour and the target time.
      { id: 'drawdown', label: 'Drawdown', short: 'D', atS: 140, waterPct: null, hint: 'Let the bed drain' },
    ],
  },
  aeropress: {
    id: 'aeropress',
    label: 'AeroPress',
    blurb: 'Steep and press',
    defaultDoseG: 15,
    defaultRatio: 14,
    defaultTargetS: 120,
    suggestedTempC: 85,
    doseStep: 0.5,
    ratioStep: 0.5,
    grindHint: 'Medium',
    yieldMode: 'water',
    yieldLabel: 'Water poured',
    overrunLabel: 'past press',
    timeFormat: 'clock',
    supportsIce: false,
    stages: [
      { id: 'pour', label: 'Pour', short: 'P', atS: 0, waterPct: 1, hint: 'All water, then stir once' },
      // The steep is a duration, so it counts down to the press.
      { id: 'steep', label: 'Steep', short: 'S', atS: 20, waterPct: null, countdown: true, hint: 'Cap and wait' },
      { id: 'press', label: 'Press', short: 'Pr', atS: 90, waterPct: null, hint: 'Press slowly, about 30s' },
    ],
  },
  frenchpress: {
    id: 'frenchpress',
    label: 'French press',
    blurb: 'Full immersion',
    defaultDoseG: 30,
    defaultRatio: 15,
    defaultTargetS: 300,
    suggestedTempC: 95,
    doseStep: 0.5,
    ratioStep: 0.5,
    grindHint: 'Coarse',
    yieldMode: 'water',
    yieldLabel: 'Water poured',
    overrunLabel: 'past plunge',
    timeFormat: 'clock',
    supportsIce: false,
    stages: [
      { id: 'pour', label: 'Pour', short: 'P', atS: 0, waterPct: 1, hint: 'All water, stir to wet the grounds' },
      {
        id: 'steep',
        label: 'Steep',
        short: 'S',
        atS: 30,
        waterPct: null,
        countdown: true,
        hint: 'Lid on, plunger up',
      },
      { id: 'crust', label: 'Break crust', short: 'C', atS: 240, waterPct: null, hint: 'Stir, skim the foam' },
    ],
  },
}

/** What a new session opens on, and the fallback for a method no longer known. */
export const DEFAULT_METHOD: MethodId = 'pourover'

export const METHOD_LIST: MethodDef[] = METHOD_IDS.map((id) => METHODS[id])

export function isMethodId(value: string): value is MethodId {
  return (METHOD_IDS as readonly string[]).includes(value)
}

/**
 * A brew's time as a record rather than as a reading.
 *
 * The tenth belongs on the timer, where it is the thing still moving, and on
 * a shot, where a tenth of a second is a real difference between two
 * espressos. On a saved pour-over it is noise: nobody chases 3:20.4, and a
 * trailing .0 down a column of history is a decimal point pretending to be
 * precision. Clock methods therefore round to the second, and the second
 * hand keeps its decimal in the timer face where it earns it.
 */
export function formatBrewTime(seconds: number, method: string): string {
  const def = isMethodId(method) ? METHODS[method] : null
  return def?.timeFormat === 'clock' ? formatClock(seconds) : formatElapsed(seconds * 1000)
}

/**
 * The whole recipe a saved brew was built on, ice included.
 *
 * `yield_g` records what actually went over the grounds, which with ice in the
 * vessel is not the recipe that was chosen: a 1:16 pour with 30% ice saves
 * 168 g against a 15 g dose and reads back as 1:11.2, a ratio nobody set. The
 * ice is recoverable from `ice_pct`, so the number the user picked can be the
 * number they are shown.
 */
export function recipeWaterG(brew: {
  yield_g: number | null
  is_iced: boolean
  ice_pct: number | null
}): number {
  const poured = brew.yield_g ?? 0
  if (!brew.is_iced || !brew.ice_pct) return poured
  const share = Math.min(99, Math.max(0, brew.ice_pct)) / 100
  return poured / (1 - share)
}

/** A saved brew's ratio, as it was set rather than as it was poured. */
export function formatBrewRatio(brew: {
  dose_g: number | null
  yield_g: number | null
  is_iced: boolean
  ice_pct: number | null
}): string {
  return formatRatio(brew.dose_g ?? 0, recipeWaterG(brew))
}

export function methodLabel(id: string): string {
  return isMethodId(id) ? METHODS[id].label : id
}

/** Total water (pour-over family) or target liquid yield (espresso). */
export function targetWaterG(doseG: number, ratio: number): number {
  return Math.round(doseG * ratio * 10) / 10
}

export const DEFAULT_ICE_PCT = 30
export const MIN_ICE_PCT = 10
export const MAX_ICE_PCT = 70

/**
 * Splits the recipe's water between ice in the vessel and water poured over
 * the grounds.
 *
 * Japanese iced brewing keeps the dose-to-total-liquid ratio intact and takes
 * the ice out of the water you pour: 240 g of water at 40% ice means 96 g of
 * ice waiting in the carafe and 144 g brewed through the bed. Every stage
 * weight is therefore a share of the brew water, not of the recipe total.
 *
 * The two parts are rounded to sum exactly, so the numbers on the scale add up.
 */
export function iceSplit(
  totalWaterG: number,
  iced: boolean,
  icePct: number,
): { iceG: number; brewWaterG: number } {
  const total = Math.round(totalWaterG)
  if (!iced) return { iceG: 0, brewWaterG: total }
  const iceG = Math.round(total * (icePct / 100))
  return { iceG, brewWaterG: Math.max(0, total - iceG) }
}

export function stageWaterG(stage: Stage, totalWaterG: number): number | null {
  if (stage.waterPct === null) return null
  return Math.round(stage.waterPct * totalWaterG)
}

/** Minimum a stage may be squeezed to when the bar is dragged or rescaled. */
export const MIN_STAGE_S = 5

/**
 * Splits everything after the first pouring stage equally between the pours
 * that follow it.
 *
 * The common recipe fixes the bloom at a multiple of the dose and then pours
 * the rest in even amounts — 10 g of coffee, 160 g of water, a 20 g bloom and
 * two 70 g pours. Linking keeps that true as the bloom or the ratio moves,
 * rather than leaving it to be re-dragged each time.
 */
export function linkPourWeights(stages: Stage[]): Stage[] {
  const pouring = stages.filter((s) => s.waterPct !== null)
  if (pouring.length < 3) return stages

  const bloomPct = pouring[0].waterPct ?? 0
  const share = (1 - bloomPct) / (pouring.length - 1)

  let seen = 0
  return stages.map((stage) => {
    if (stage.waterPct === null) return stage
    seen += 1
    if (seen === 1) return stage
    // The last pour lands exactly on the full weight rather than on the sum
    // of rounded shares.
    const isLast = seen === pouring.length
    return { ...stage, waterPct: isLast ? 1 : bloomPct + share * (seen - 1) }
  })
}

/**
 * Stretches or squashes a staged plan onto a new target time, keeping each
 * stage's share of the whole.
 *
 * The target is set first and the stages divide it, so changing the target has
 * to carry the split with it — otherwise a shorter target would leave stages
 * hanging off the end of the bar.
 */
export function rescaleStages(stages: Stage[], fromTargetS: number, toTargetS: number): Stage[] {
  if (fromTargetS <= 0 || toTargetS <= 0 || stages.length === 0) return stages

  const factor = toTargetS / fromTargetS
  let previous = -Infinity

  return stages.map((stage, i) => {
    if (stage.atS === null) return stage
    const scaled = Math.round(stage.atS * factor)
    // Keep the order strict even when rounding collapses two boundaries, and
    // leave room for every stage still to come.
    const ceiling = toTargetS - MIN_STAGE_S * (stages.length - i)
    const atS = Math.max(i === 0 ? 0 : previous + MIN_STAGE_S, Math.min(scaled, ceiling))
    previous = atS
    return { ...stage, atS }
  })
}

/**
 * The same plan with its clock removed, for a brew run by the scale alone.
 *
 * A saved brew is a record of how it was actually made, so a plan that never
 * counted down to anything should not come back claiming it did. `atS: null`
 * already means "untimed" everywhere that reads a stage, so nothing else has
 * to learn a new shape.
 */
export function stripStageTimes(stages: Stage[]): Stage[] {
  return stages.map((stage) => ({ ...stage, atS: null, countdown: false }))
}

/**
 * The timed stage in effect at `elapsedS`, plus the next timed one.
 *
 * Untimed stages are skipped rather than filtered out, so the returned index
 * still points into the caller's array and can be used to highlight a row.
 * The scan runs the whole array instead of stopping at the first future
 * stage, which also makes it correct for a list edited out of order.
 */
export function stageAt(
  stages: Stage[],
  elapsedS: number,
): { current: Stage | null; currentIndex: number; next: Stage | null } {
  let index = -1
  for (let i = 0; i < stages.length; i++) {
    const at = stages[i].atS
    if (at !== null && elapsedS >= at) index = i
  }

  let next: Stage | null = null
  for (let i = index + 1; i < stages.length; i++) {
    if (stages[i].atS !== null) {
      next = stages[i]
      break
    }
  }

  return { current: index >= 0 ? stages[index] : null, currentIndex: index, next }
}
