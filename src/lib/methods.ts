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
  /**
   * The method's own words for the stage. Shown only on a recipe's page, and
   * only for a method whose stages are not pours (`RecipePlan`): "Cap and
   * wait" stays true of a steep, where a pour-over's hints go stale as soon
   * as a pour is added.
   */
  hint?: string
  /**
   * What the hands do at this stage, from a suggested recipe: "Swirl hard,
   * then rest". Shown under the stage's name while it runs and in the
   * overview. Only Claude writes it (`pourPlan`), so a plan built by hand
   * says nothing rather than the generic `hint`, which on a pour that has
   * since stopped being the last would say "Finish to full weight" wrongly.
   * Kept through edits: a spin after a pour is still right when the pour's
   * weight moves, and a pour added by hand has none.
   */
  how?: string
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
  /**
   * How many pouring stages the plan may be built from, when the count is the
   * user's to choose. `null` for a method whose stages are not a sequence of
   * pours and so cannot sensibly gain another.
   *
   * Only pour-over has one. Its stages are repetitions of a single act —
   * water onto the bed — so one more or one fewer is a recipe decision
   * somebody makes on the day: a small dose is often three pours and a big
   * one is often five. The other methods are not built that way. An AeroPress
   * steep is not a second pour, and offering to add one there would not be
   * adding a stage but inventing a step.
   *
   * The floor is one rather than zero because zero stages is exactly what the
   * Staged pours switch already says, and two controls saying the same thing
   * is one too many. The ceiling is five because past that the bar stops
   * being readable on a phone and the plan stops being a plan.
   */
  pourRange: { min: number; max: number } | null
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
    pourRange: null,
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
    pourRange: { min: 1, max: 5 },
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
    pourRange: null,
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
    pourRange: null,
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
 * Minimum water a pouring stage may be squeezed to.
 *
 * Lives here beside its sibling rather than in the component that draws the
 * bar, because adding a pour has to know whether there is room for one before
 * it offers the button.
 */
export const MIN_STAGE_G = 5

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
 * The names a pour wears, by its place in the plan.
 *
 * The bloom is not in this list: it is the first pouring stage and keeps the
 * name it was given, because what makes it a bloom is that a little water goes
 * on first and sits, not where it comes in the order. Everything after it is
 * counted.
 */
const POUR_LABELS = ['First pour', 'Second pour', 'Third pour', 'Fourth pour']

const POUR_HINT = 'Steady spiral'
const FINAL_POUR_HINT = 'Finish to full weight'

/**
 * A pour-over plan built from scratch: the bloom, then each pour to its
 * cumulative share of the water, then the drawdown.
 *
 * For a plan that arrives whole rather than being edited into shape — the
 * recipe suggester's. The bloom and drawdown are the method's own, so a
 * suggested plan wears the same names and hints as one built by hand, and
 * the pours are counted with the same labels `addPour` gives them. The last
 * pour lands on the full weight whatever the share it was given.
 */
export function pourPlan(
  pours: { atS: number; waterPct: number; how?: string }[],
  drawdownAtS: number,
  drawdownHow?: string,
): Stage[] {
  const own = METHODS.pourover.stages
  const bloom = own.find((s) => s.id === 'bloom')!
  const drawdown = own.find((s) => s.id === 'drawdown')!
  const stages: Stage[] = pours.map((pour, i) => {
    const waterPct = i === pours.length - 1 ? 1 : pour.waterPct
    const how = pour.how ? { how: pour.how } : {}
    if (i === 0) return { ...bloom, atS: pour.atS, waterPct, ...how }
    const last = i === pours.length - 1
    return {
      id: `pour${i}`,
      label: POUR_LABELS[i - 1],
      short: String(i),
      atS: pour.atS,
      waterPct,
      hint: last ? FINAL_POUR_HINT : POUR_HINT,
      ...how,
    }
  })
  stages.push({ ...drawdown, atS: drawdownAtS, ...(drawdownHow ? { how: drawdownHow } : {}) })
  return stages
}

/** The positions in `stages` of the stages that actually pour. */
function pourIndices(stages: Stage[]): number[] {
  const found: number[] = []
  stages.forEach((stage, i) => {
    if (stage.waterPct !== null) found.push(i)
  })
  return found
}

/**
 * How many of the stages actually pour.
 *
 * This is the number somebody is choosing when they add or remove one, and it
 * is deliberately not `stages.length`: a drawdown is a stage on the bar and a
 * row in the list, but nobody calls it a pour, and a plan described as four
 * pours when one of them pours nothing would be counting the wrong thing.
 */
export function pourCount(stages: Stage[]): number {
  return stages.filter((s) => s.waterPct !== null).length
}

/**
 * An id no other stage in the plan is using.
 *
 * Ids key the rows and go into the saved brew, so a plan that lost its third
 * pour and gained another must not end up with two stages that have both
 * answered to `pour3`.
 */
function freshPourId(stages: Stage[]): string {
  const used = new Set(stages.map((s) => s.id))
  for (let n = 1; ; n += 1) if (!used.has(`pour${n}`)) return `pour${n}`
}

/**
 * Whether the bloom is held still while the rest of the plan re-divides.
 *
 * It is, whenever there will be at least one pour after it on both sides of
 * the change. How long the coffee sits before the real pouring starts, and how
 * much water it sits under, are decisions of their own — a bloom is two or
 * three times the dose and about that long whatever else happens — and neither
 * has any business moving because a fourth pour was added at the far end.
 *
 * The exception is a plan stripped back to the bloom alone. There is nothing
 * else left to divide there, so a pour added to it has to come out of the
 * bloom, and a plan that comes back down to it has to give it everything.
 */
function bloomHeld(before: number, after: number): boolean {
  return Math.min(before, after) >= 2
}

/** Start points for consecutive durations laid end to end from `from`. */
function startsFrom(from: number, durations: number[]): number[] {
  const starts: number[] = []
  let at = from
  for (const duration of durations) {
    starts.push(Math.round(at))
    at += duration
  }
  return starts
}

/** Whether every stage laid out from `starts` to `to` is long enough to keep. */
function spansClear(starts: number[], to: number, min: number): boolean {
  return starts.every((at, i) => (i === starts.length - 1 ? to : starts[i + 1]) - at >= min)
}

/**
 * The plan with one more pour in it, or `null` when there is no room for one.
 *
 * The pours after the bloom share out the span they already occupy — on the
 * clock and on the scale both — and the new one comes in on an equal share of
 * it. Everything keeps its proportions: a plan whose second pour was twice its
 * third still has a second pour twice its third afterwards, only with all of
 * them a little smaller to make room. That matters more than it sounds like it
 * should, because the alternative — halving the last pour to make space — puts
 * the new stage in as ten seconds hanging off the end of a three-minute brew,
 * which is not a plan anybody would have written and has to be dragged
 * straight afterwards.
 *
 * `removePour` gives the departing share back the same way, so adding a pour
 * and taking it away again returns the plan you started from — exactly on the
 * scale, and within a second on the clock, where whole seconds have to be
 * rounded to. That is what makes the two buttons safe to press while thinking.
 *
 * The reverse trip is not symmetrical, and cannot be: removing a pour merges
 * it into its neighbours and the split it had is gone, so adding one back
 * divides what is there evenly rather than restoring a 114 g pour followed by
 * a 96 g one. Merging loses something; that is what merging is.
 *
 * `null` rather than a squeezed plan when a share would come out smaller than
 * a stage is allowed to be. The caller disables the control rather than
 * offering a button that quietly does nothing.
 */
export function addPour(stages: Stage[], targetS: number, totalWaterG: number): Stage[] | null {
  const pours = pourIndices(stages)
  if (pours.length === 0) return null

  const held = bloomHeld(pours.length, pours.length + 1) ? 1 : 0
  const moving = pours.slice(held)
  const n = moving.length
  const lastPour = pours[pours.length - 1]

  // --- the clock ------------------------------------------------------------
  // An untimed plan has no span to divide, so the new pour is untimed with the
  // rest of them and there is nothing here that can refuse.
  const timedPlan = stages[pours[0]].atS !== null
  let starts: number[] | null = null

  if (timedPlan) {
    const from = stages[moving[0]].atS ?? 0
    const to =
      lastPour === stages.length - 1 ? targetS : (stages[lastPour + 1].atS ?? targetS)
    const durations = moving.map((index, i) => {
      const ends = i === n - 1 ? to : (stages[moving[i + 1]].atS ?? to)
      return ends - (stages[index].atS ?? 0)
    })
    const scale = n / (n + 1)
    starts = startsFrom(from, [...durations.map((d) => d * scale), (to - from) / (n + 1)])
    if (!spansClear(starts, to, MIN_STAGE_S)) return null
  }

  // --- the water ------------------------------------------------------------
  // Cumulative fractions on the way in and out; the shares between them are
  // what actually gets re-divided.
  const fromPct = held === 0 ? 0 : (stages[pours[held - 1]].waterPct ?? 0)
  const shares = moving.map((index, i) => {
    const previous = i === 0 ? fromPct : (stages[moving[i - 1]].waterPct ?? 0)
    return (stages[index].waterPct ?? 0) - previous
  })
  const scale = n / (n + 1)
  const nextShares = [...shares.map((share) => share * scale), (1 - fromPct) / (n + 1)]
  if (nextShares.some((share) => share * totalWaterG < MIN_STAGE_G)) return null

  let running = fromPct
  const pcts = nextShares.map((share) => (running += share))
  // The last pour reaches the full weight exactly, rather than the sum of a
  // handful of fractions that ought to come to one.
  pcts[pcts.length - 1] = 1

  // Its place after the bloom, which is the count as it stands: three pouring
  // stages already means a bloom and two pours, so the next one is the third.
  const ordinal = pours.length
  const added: Stage = {
    id: freshPourId(stages),
    label: POUR_LABELS[ordinal - 1] ?? `Pour ${ordinal}`,
    short: String(ordinal),
    atS: starts ? starts[n] : null,
    waterPct: 1,
    hint: FINAL_POUR_HINT,
  }

  const next = stages.map((stage, index) => {
    const place = moving.indexOf(index)
    if (place === -1) return stage
    return {
      ...stage,
      atS: starts ? starts[place] : stage.atS,
      waterPct: pcts[place],
      // Only the last pour finishes to the full weight, and it is no longer
      // this one, so it should stop saying so.
      hint: stage.hint === FINAL_POUR_HINT ? POUR_HINT : stage.hint,
    }
  })

  return [...next.slice(0, lastPour + 1), added, ...next.slice(lastPour + 1)]
}

/**
 * The plan with its last pour taken out of it, or `null` when there is only
 * one left to keep.
 *
 * The share it was holding — of the clock and of the water both — goes back to
 * the pours it came from in the proportions they already have, which is
 * `addPour` run backwards: a pour that was just added leaves the plan as it
 * found it. Reaching the full weight is a job the departing stage was doing,
 * so that is handed on too.
 *
 * The floor of one is the whole reason this returns `null` rather than an
 * empty plan. A pour-over with no stages at all is something the app can
 * already say, with the Staged pours switch, and it should go on saying it in
 * one place only.
 */
export function removePour(stages: Stage[], targetS: number): Stage[] | null {
  const pours = pourIndices(stages)
  if (pours.length <= 1) return null

  const held = bloomHeld(pours.length, pours.length - 1) ? 1 : 0
  const moving = pours.slice(held)
  const dropped = pours[pours.length - 1]
  const kept = moving.slice(0, -1)
  const lastKept = kept[kept.length - 1]

  // --- the clock ------------------------------------------------------------
  const timedPlan = stages[pours[0]].atS !== null
  let starts: number[] | null = null

  if (timedPlan) {
    const from = stages[moving[0]].atS ?? 0
    const to =
      dropped === stages.length - 1 ? targetS : (stages[dropped + 1].atS ?? targetS)
    const durations = kept.map((index, i) => (stages[moving[i + 1]].atS ?? 0) - (stages[index].atS ?? 0))
    const occupied = durations.reduce((sum, d) => sum + d, 0)
    // Every kept pour grows by the same factor, so the span closes exactly and
    // the shape of what is left is the shape it had.
    const scale = occupied > 0 ? (to - from) / occupied : 1
    starts = startsFrom(from, durations.map((d) => d * scale))
  }

  // --- the water ------------------------------------------------------------
  const fromPct = held === 0 ? 0 : (stages[pours[held - 1]].waterPct ?? 0)
  const shares = kept.map((index, i) => {
    const previous = i === 0 ? fromPct : (stages[kept[i - 1]].waterPct ?? 0)
    return (stages[index].waterPct ?? 0) - previous
  })
  const total = shares.reduce((sum, share) => sum + share, 0)
  const scale = total > 0 ? (1 - fromPct) / total : 1
  let running = fromPct
  const pcts = shares.map((share) => (running += share * scale))
  pcts[pcts.length - 1] = 1

  return stages
    .filter((_, index) => index !== dropped)
    .map((stage, index) => {
      // The filter shifted everything after the removed pour down by one, and
      // every index gathered above was taken before that happened.
      const original = index < dropped ? index : index + 1
      const place = kept.indexOf(original)
      if (place === -1) return stage
      return {
        ...stage,
        atS: starts ? starts[place] : stage.atS,
        waterPct: pcts[place],
        // A bloom left on its own keeps its own instruction: it is the whole
        // pour now, but saturating the bed is still what you do with it.
        hint: original === lastKept && original !== pours[0] ? FINAL_POUR_HINT : stage.hint,
      }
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
