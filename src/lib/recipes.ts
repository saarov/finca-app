import { DEFAULT_METHOD, METHODS, isMethodId } from './methods'
import { formatClock, round } from './format'
import { setupForMethod, type BrewSetup } from './brewSession'
import type { Recipe } from './types'

/** What loading a recipe needs of it, which a saved one and a library one both have. */
export type LoadableRecipe = Pick<Recipe, 'id' | 'method' | 'setup'>

/**
 * Turning a Brew-tab setup into a saved recipe and back.
 *
 * A recipe stores the session's own shape so that loading one is a merge and
 * not a translation. What it leaves out is what does not belong to a recipe:
 * the method has its own column, and which recipe the setup came from is the
 * row itself.
 */

/** The fields that describe a recipe, in the order they are compared. */
const RECIPE_FIELDS = [
  'doseG',
  'ratio',
  'targetS',
  'useTarget',
  'tempC',
  'grind',
  'useStages',
  'timedStages',
  'linkPours',
  'iced',
  'icePct',
  'stages',
  // Claude's notes on a suggested recipe, so that saving one keeps what it
  // says about itself. Absent on every recipe saved before, and on any that
  // was built by hand.
  'guide',
  // The espresso machine's program (P1–P3, Manual), once one has been
  // chosen. Absent on every recipe saved before the machine.
  'program',
] as const satisfies readonly (keyof BrewSetup)[]

type RecipeSetup = Pick<BrewSetup, (typeof RECIPE_FIELDS)[number]>

export function recipeSetupOf(setup: BrewSetup): RecipeSetup {
  const out = {} as Record<string, unknown>
  for (const key of RECIPE_FIELDS) out[key] = setup[key]
  return structuredClone(out) as RecipeSetup
}

/**
 * The Brew-tab setup a recipe describes.
 *
 * Laid over the method's defaults rather than taken whole, so a recipe saved
 * before the tab learned some new field comes back with that field at its
 * default instead of undefined. A method id the app no longer knows falls back
 * to the default method — the same rule `isMethodId` enforces on a restored
 * session — rather than handing the Brew screen a row it cannot render.
 */
export function setupFromRecipe(recipe: LoadableRecipe): BrewSetup {
  const method = isMethodId(recipe.method) ? recipe.method : DEFAULT_METHOD
  const base = setupForMethod(method)
  const saved = recipe.setup as Partial<RecipeSetup>
  const merged = { ...base } as Record<string, unknown>
  for (const key of RECIPE_FIELDS) {
    if (saved[key] !== undefined) merged[key] = structuredClone(saved[key])
  }
  // An empty plan is not a plan. Taken as saved, it leaves the Stages switch
  // on over a card that says there are none; the method's own stages are what
  // turning the switch on would have produced anyway.
  if (!Array.isArray(merged.stages) || (merged.stages as unknown[]).length === 0) {
    merged.stages = base.stages
  }
  return { ...(merged as unknown as BrewSetup), method, recipeId: recipe.id }
}

/**
 * Whether the Brew tab still says what the recipe says.
 *
 * Compared by value rather than by reference: stages are arrays of objects
 * that get cloned on every edit, and a dose nudged up and back down again
 * should read as untouched, because it is.
 *
 * By value with the keys sorted, not by `JSON.stringify` alone. Postgres
 * stores jsonb with its keys in an order of its own choosing, so a recipe
 * comes back from the server with every stage's keys shuffled — and a plain
 * string comparison called a recipe "edited" the instant it was saved.
 */
export function matchesRecipe(setup: BrewSetup, recipe: LoadableRecipe): boolean {
  const target = setupFromRecipe(recipe)
  if (target.method !== setup.method) return false
  return RECIPE_FIELDS.every((key) => sameValue(setup[key], target[key]))
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => sameValue(item, b[i]))
  }
  const ra = a as Record<string, unknown>
  const rb = b as Record<string, unknown>
  // A key that is present but undefined is the same as one that is absent:
  // jsonb drops undefined on the way in.
  const keys = new Set([...Object.keys(ra), ...Object.keys(rb)])
  return [...keys].every((key) => sameValue(ra[key], rb[key]))
}

/** One figure in a setup's description, and whether it is actually set. */
export interface SetupFact {
  key: string
  text: string
  /** A value the brew would be saved without: shown, but in the faint ink. */
  unset?: boolean
}

/**
 * A setup, said as a line of figures: `15 g · 1:16 · 94 °C · 25 clicks`.
 *
 * Temperature and grind are the two a brew can be saved without, and the Brew
 * tab shows a suggestion in their fields when they are empty — a suggestion
 * set in the same place and nearly the same ink as a value. Saying "no temp"
 * outright here is the one spot on the screen where the difference is spelled
 * out rather than left to the shade of grey.
 *
 * `full` adds what the recipe sheet needs and the strip does not: the target,
 * and the stage plan and ice, which change the brew as much as a gram does.
 */
export function setupFacts(setup: BrewSetup, full = false): SetupFact[] {
  const def = METHODS[setup.method]
  const facts: SetupFact[] = [
    { key: 'dose', text: `${round(setup.doseG, 1)} g` },
    { key: 'ratio', text: `1:${round(setup.ratio, 1)}` },
    setup.tempC === null
      ? { key: 'temp', text: 'no temp', unset: true }
      : { key: 'temp', text: `${round(setup.tempC, 1)} °C` },
    setup.grind.trim()
      ? {
          key: 'grind',
          // A bare number in a row of numbers says nothing about what it is;
          // "25 clicks" and "medium-fine" already do.
          text: /^\d+(\.\d+)?$/.test(setup.grind.trim())
            ? `grind ${setup.grind.trim()}`
            : setup.grind.trim(),
        }
      : { key: 'grind', text: 'no grind', unset: true },
  ]
  if (!full) return facts

  const timed = setup.useStages && setup.timedStages
  if (timed || setup.useTarget) {
    facts.push({
      key: 'target',
      text: def.timeFormat === 'clock' ? formatClock(setup.targetS) : `${setup.targetS} s`,
    })
  }
  if (setup.useStages && setup.stages.length > 0) {
    const n = setup.stages.length
    facts.push({ key: 'stages', text: `${n} stage${n === 1 ? '' : 's'}` })
  }
  if (setup.iced && def.supportsIce) {
    facts.push({ key: 'ice', text: `iced ${round(setup.icePct, 0)}%` })
  }
  // The machine's program, on a recipe that has one, so two shots saved on
  // different programs can be told apart in the list.
  if (setup.method === 'espresso' && setup.program) {
    facts.push({ key: 'program', text: setup.program === 'man' ? 'Manual' : setup.program.toUpperCase() })
  }
  return facts
}
