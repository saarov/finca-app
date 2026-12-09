import type { BrewSetup } from './brewSession'
import { METHODS, iceSplit, targetWaterG, type MethodId } from './methods'
import { planSteps } from './pourPlan'
import { round } from './format'

/**
 * A pour-over gone over before it is poured: its steps as rows, and, for a
 * recipe Claude designed, what each step is doing for the cup.
 *
 * Two things live here and neither draws anything. `overviewSteps` turns the
 * plan on the Brew tab into what somebody needs to read off it with a kettle
 * in the other hand: when, how much more, and what the scale should say. And
 * the guide is Claude's reasons, which arrive with a suggestion and travel
 * with the setup from then on.
 *
 * ## The notes are about one recipe, and say so when it has moved
 *
 * A reason is written for the recipe as it was suggested: "hot water,
 * because a light roast needs it" is a sentence about 96 °C. Every figure on
 * the tab stays editable, so the guide carries a key, the recipe's shape at
 * the moment it was written, and `liveGuide` only hands the notes over while
 * the setup still has that shape. Turn the kettle down and the notes are
 * withheld, with a line saying why, where showing them would have been the
 * app explaining a recipe nobody is about to brew.
 *
 * The dose and the grind are left out of the key on purpose. The reasons are
 * asked for without figures in them, so they hold for the same recipe at
 * another size, and the grind is the one number people are told to nudge.
 */

/**
 * What a reason rests on: the line of the function's reference it names
 * (`BASES` in suggest-brew/brewing.ts, which also says how each source was
 * read). The function drops a reason that names none, so every note shown
 * here has one, and these are the names the overview credits for it.
 */
export const SOURCES: Record<string, string[]> = {
  bloom: ['Barista Hustle', 'James Hoffmann', 'Scott Rao', 'Standout Coffee'],
  split: ['Tetsu Kasuya’s 4:6 method'],
  pours: ['Tetsu Kasuya’s 4:6 method', 'Barista Hustle', 'Matt Winton', 'Scott Rao'],
  strength: ['UC Davis Coffee Center research'],
  temperature: ['UC Davis Coffee Center research', 'James Hoffmann', 'Barista Hustle', 'Tetsu Kasuya’s 4:6 method', 'Perfect Daily Grind', 'World Brewers Cup recipes', 'Wonderstate Coffee'],
  grind: ['Barista Hustle'],
  drawdown: ['Barista Hustle', 'James Hoffmann'],
}

export interface GuideNote {
  text: string
  basis: string
}

export interface BrewGuide {
  /** The recipe's shape when the notes were written; see `guideKey`. */
  key: string
  /** What Claude called the recipe and said about it, as the overview's opening. */
  name: string
  summary: string
  /** By stage id: the bloom, each pour, the drawdown. */
  steps: Record<string, GuideNote>
  ratio?: GuideNote
  temp?: GuideNote
}

/** Only pour-over has a plan of pours to go over. */
export function offersOverview(method: MethodId): boolean {
  return method === 'pourover'
}

/** Whether there is a plan on the tab to go over at all. */
export function hasOverview(setup: BrewSetup): boolean {
  return offersOverview(setup.method) && setup.useStages && setup.stages.length > 0
}

/**
 * Everything a reason could have been about, as one string. Rounded the way
 * the tab rounds, so a ratio dragged away and back reads as untouched.
 */
export function guideKey(setup: BrewSetup): string {
  return JSON.stringify([
    round(setup.ratio, 1),
    setup.tempC,
    setup.targetS,
    setup.iced ? setup.icePct : null,
    setup.useStages && setup.timedStages,
    setup.stages.map((stage) => [stage.id, stage.atS, stage.waterPct === null ? null : round(stage.waterPct, 3)]),
  ])
}

/**
 * The notes to show for the setup as it stands: the guide while the recipe
 * is still the one it was written for, `stale` when it has moved on, and
 * neither for a recipe that never had notes.
 */
export function liveGuide(setup: BrewSetup): { guide: BrewGuide | null; stale: boolean } {
  const guide = setup.guide ?? null
  if (!guide) return { guide: null, stale: false }
  return guideKey(setup) === guide.key ? { guide, stale: false } : { guide: null, stale: true }
}

const note = (raw: unknown): GuideNote | null => {
  if (!raw || typeof raw !== 'object') return null
  const { why, basis } = raw as Record<string, unknown>
  if (typeof why !== 'string' || typeof basis !== 'string') return null
  const text = why.trim().slice(0, 200)
  // A basis this build does not know is one it cannot credit, so the note
  // is not shown: an uncredited reason is what the whole scheme is against.
  return text && Object.hasOwn(SOURCES, basis) ? { text, basis } : null
}

/**
 * The guide out of a suggestion, for the setup `toSetup` made of it.
 *
 * The function sends a reason on each pour and three more beside the plan
 * (`reasons`). The pours and the pouring stages are the same list in the
 * same order, since `pourStages` builds one from the other and drops the
 * plan whole if they do not line up, so a pour's reason goes to the stage in
 * its place. With no plan there is nothing to go over, and with no reason
 * that survived there is nothing to keep.
 */
export function guideFrom(
  raw: Record<string, unknown>,
  setup: BrewSetup,
  recipe: { name: string; summary: string },
): BrewGuide | null {
  if (!hasOverview(setup)) return null
  const pours = Array.isArray(raw.pours) ? (raw.pours as unknown[]) : []
  const reasons = (raw.reasons && typeof raw.reasons === 'object' ? raw.reasons : {}) as Record<string, unknown>
  const steps: Record<string, GuideNote> = {}
  const pouring = setup.stages.filter((stage) => stage.waterPct !== null)
  pouring.forEach((stage, i) => {
    const found = note(pours[i])
    if (found) steps[stage.id] = found
  })
  const draining = setup.stages.find((stage) => stage.waterPct === null)
  const drawdown = note(reasons.drawdown)
  if (draining && drawdown) steps[draining.id] = drawdown
  const ratio = note(reasons.ratio) ?? undefined
  const temp = note(reasons.temp) ?? undefined
  if (Object.keys(steps).length === 0 && !ratio && !temp) return null
  return { key: guideKey(setup), name: recipe.name, summary: recipe.summary, steps, ratio, temp }
}

/**
 * A guide read back from a saved brew, or null. The column is the phone's own
 * writing, but it is jsonb a row can hold anything in, and the overview reads
 * `steps` by stage id without asking first; a shape this build cannot read is
 * no notes rather than a broken sheet.
 */
export function asBrewGuide(raw: unknown): BrewGuide | null {
  if (!raw || typeof raw !== 'object') return null
  const { key, name, summary, steps } = raw as Record<string, unknown>
  if (typeof key !== 'string' || typeof name !== 'string' || typeof summary !== 'string') return null
  if (!steps || typeof steps !== 'object') return null
  return raw as BrewGuide
}

/** Who to credit for the notes in a guide, each once, in the order they come up. */
export function guideSources(guide: BrewGuide): string[] {
  const bases = [guide.ratio, guide.temp, ...Object.values(guide.steps)].flatMap((n) => (n ? [n.basis] : []))
  return [...new Set(bases.flatMap((basis) => SOURCES[basis] ?? []))]
}

/** One row of the overview. */
export interface OverviewStep {
  id: string
  label: string
  /** When it starts, or null in a plan poured by the scale alone. */
  atS: number | null
  /** How long until the next step (or the end), or null when untimed. */
  forS: number | null
  /** What the scale reads when this pour is done; null for a step that pours nothing. */
  pourTo: number | null
  /** How much of that this pour adds. */
  addG: number | null
  /** The water in the brewer before and after, as shares of the whole, for the bar. */
  from: number
  to: number
  /** What the hands do, from a suggested recipe (`Stage.how`). */
  how: string | null
}

export interface Overview {
  doseG: number
  /** What goes through the grounds, which is what the pours add up to. */
  brewWaterG: number
  /** Ice waiting in the carafe, or 0. */
  iceG: number
  timed: boolean
  /** The whole brew, when it is timed or has a target. */
  totalS: number | null
  steps: OverviewStep[]
}

/** The plan on the tab as rows to read down. */
export function overviewOf(setup: BrewSetup): Overview {
  const def = METHODS[setup.method]
  const iced = setup.iced && def.supportsIce
  const { iceG, brewWaterG } = iceSplit(targetWaterG(setup.doseG, setup.ratio), iced, setup.icePct)
  const timed = setup.timedStages
  let before = 0
  const steps = planSteps(setup.stages, brewWaterG, setup.targetS).map((step): OverviewStep => {
    const stage = setup.stages[step.i]
    const from = before
    before = step.level
    return {
      id: stage.id,
      label: stage.label,
      atS: timed ? step.start : null,
      forS: timed ? Math.max(0, step.end - step.start) : null,
      pourTo: step.pourTo,
      addG: step.pourTo === null ? null : Math.max(0, step.pourTo - from),
      from: brewWaterG > 0 ? from / brewWaterG : 0,
      to: brewWaterG > 0 ? step.level / brewWaterG : 0,
      how: stage.how ?? null,
    }
  })
  return {
    doseG: setup.doseG,
    brewWaterG,
    iceG,
    timed,
    totalS: timed || setup.useTarget ? setup.targetS : null,
    steps,
  }
}
