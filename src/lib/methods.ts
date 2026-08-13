/**
 * The brewing engine.
 *
 * Every method is a row in this table; the Brew screen renders from the row
 * rather than branching on method name. Adding a method means adding a record
 * here, not touching the UI.
 */

export const METHOD_IDS = ['espresso', 'pourover', 'aeropress', 'frenchpress'] as const
export type MethodId = (typeof METHOD_IDS)[number]

export interface Stage {
  id: string
  label: string
  /** Seconds from the start of the brew at which this stage begins. */
  atS: number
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
    doseStep: 0.1,
    ratioStep: 0.1,
    grindHint: 'Fine',
    yieldMode: 'weight',
    yieldLabel: 'Yield in cup',
    overrunLabel: 'over target',
    timeFormat: 'seconds',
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
    stages: [
      // Only the bloom is timed. The pours are poured to a weight on the
      // scale, so a countdown for each of them would be telling you to watch
      // the wrong thing.
      {
        id: 'bloom',
        label: 'Bloom',
        atS: 0,
        waterPct: 0.125,
        countdown: true,
        hint: 'Saturate the bed, swirl',
      },
      { id: 'pour1', label: 'First pour', atS: 45, waterPct: 0.6, hint: 'Steady spiral' },
      { id: 'pour2', label: 'Second pour', atS: 90, waterPct: 1, hint: 'Finish to full weight' },
      { id: 'drawdown', label: 'Drawdown', atS: 135, waterPct: null, hint: 'Let the bed drain' },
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
    stages: [
      { id: 'pour', label: 'Pour', atS: 0, waterPct: 1, hint: 'All water, then stir once' },
      // The steep is a duration, so it counts down to the press.
      { id: 'steep', label: 'Steep', atS: 20, waterPct: null, countdown: true, hint: 'Cap and wait' },
      { id: 'press', label: 'Press', atS: 90, waterPct: null, hint: 'Press slowly, about 30s' },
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
    doseStep: 1,
    ratioStep: 0.5,
    grindHint: 'Coarse',
    yieldMode: 'water',
    yieldLabel: 'Water poured',
    overrunLabel: 'past plunge',
    timeFormat: 'clock',
    stages: [
      { id: 'pour', label: 'Pour', atS: 0, waterPct: 1, hint: 'All water, stir to wet the grounds' },
      {
        id: 'steep',
        label: 'Steep',
        atS: 30,
        waterPct: null,
        countdown: true,
        hint: 'Lid on, plunger up',
      },
      { id: 'crust', label: 'Break crust', atS: 240, waterPct: null, hint: 'Stir, skim the foam' },
    ],
  },
}

export const METHOD_LIST: MethodDef[] = METHOD_IDS.map((id) => METHODS[id])

export function isMethodId(value: string): value is MethodId {
  return (METHOD_IDS as readonly string[]).includes(value)
}

export function methodLabel(id: string): string {
  return isMethodId(id) ? METHODS[id].label : id
}

/** Total water (pour-over family) or target liquid yield (espresso). */
export function targetWaterG(doseG: number, ratio: number): number {
  return Math.round(doseG * ratio * 10) / 10
}

export function stageWaterG(stage: Stage, totalWaterG: number): number | null {
  if (stage.waterPct === null) return null
  return Math.round(stage.waterPct * totalWaterG)
}

/** The stage in effect at `elapsedS`, plus the one after it. */
export function stageAt(
  stages: Stage[],
  elapsedS: number,
): { current: Stage | null; currentIndex: number; next: Stage | null } {
  if (stages.length === 0) return { current: null, currentIndex: -1, next: null }
  let index = -1
  for (let i = 0; i < stages.length; i++) {
    if (elapsedS >= stages[i].atS) index = i
    else break
  }
  return {
    current: index >= 0 ? stages[index] : null,
    currentIndex: index,
    next: stages[index + 1] ?? null,
  }
}
