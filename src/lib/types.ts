import type { MethodId, Stage } from './methods'
import type { WeightCurve } from './scale/curve'
import type { BrewGuide } from './brewGuide'

/**
 * A coffee is what the beans are; a bag is one purchase of it.
 *
 * Everything that describes the beans — roaster, origin, process, the
 * photograph — belongs to the coffee and is entered once. A bag carries only
 * its roast date, so buying the same coffee again is a date rather than a
 * second copy of everything already known about it.
 */
export interface Coffee {
  id: string
  user_id: string
  name: string
  roaster: string | null
  region: string | null
  process: string | null
  variety: string | null
  roast_level: string | null
  photo_path: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface Bag {
  id: string
  user_id: string
  coffee_id: string | null
  roast_date: string | null
  /** When the bag came off the shelf. Null while it is still being brewed. */
  finished_at: string | null
  created_at: string
  updated_at: string
}

/** The shape the pickers and the Beans grid work with. */
export interface CoffeeWithBags extends Coffee {
  bags: Bag[]
}

export interface Brew {
  id: string
  user_id: string
  bag_id: string | null
  method: MethodId | string
  dose_g: number | null
  yield_g: number | null
  water_temp_c: number | null
  grind_setting: string | null
  /** A note left for the next brew: 'finer' | 'perfect' | 'coarser'. */
  grind_advice: string | null
  /** Unused: a free-text grinder name from before grinders were rows. */
  grinder: string | null
  /** The grinder it was ground on. Null for a brew from before, or one logged with none. */
  grinder_id: string | null
  target_time_s: number | null
  actual_time_s: number | null
  stages: Stage[]
  rating: number | null
  tasting_notes: string[]
  notes: string | null
  photo_path: string | null
  is_iced: boolean
  /** Ice as a percentage of the recipe's total water. Null unless iced. */
  ice_pct: number | null
  /**
   * What the scale read through the brew, when one was connected. Optional
   * as well as nullable: a brew queued offline by a version from before the
   * column, or a row read before it existed, simply has no key. Read it
   * through `asWeightCurve`, never as-is.
   */
  weight_curve?: WeightCurve | null
  /**
   * The ratio the Brew tab was set to, ice included. Not derivable from
   * `yield_g` once a scale has filled that in: the scale records what was
   * poured, a few grams either side of the plan, and a repeat that read the
   * ratio back from it came back on a recipe nobody set. Optional for the
   * same reason as the curve; absent, the ratio is read from the yield.
   */
  ratio?: number | null
  /**
   * Claude's notes on a suggested recipe, kept with the brew so that
   * repeating it brings the overview's reasons back. Read it through
   * `asBrewGuide`, never as-is.
   */
  guide?: BrewGuide | null
  /**
   * What Claude called the recipe, when the brew began as one of its
   * suggestions; History marks those. Optional like the two above.
   */
  suggested_name?: string | null
  /**
   * The recipe the brew was started from, one of the person's own or one of
   * the library's. May name a recipe that has since been deleted. Optional
   * like the three above.
   */
  recipe_id?: string | null
  brewed_at: string
  created_at: string
}

/** A brew joined through its bag to the coffee it was made from. */
export interface BrewWithBag extends Brew {
  bag:
    | (Pick<Bag, 'id' | 'roast_date'> & {
        /** Roast level and notes ride along for the colour the coffee wears. */
        coffee: Pick<
          Coffee,
          'id' | 'name' | 'roaster' | 'photo_path' | 'roast_level' | 'notes'
        > | null
      })
    | null
}

/**
 * A named setup for the Brew tab — "Morning V60", "Iced weekend".
 *
 * `setup` is the Brew tab's own session shape, minus the method (which has a
 * column) and minus which recipe it came from (which is this row). Typed
 * loosely on purpose: a recipe saved before the tab learned a new field simply
 * lacks it, and `applyRecipe` fills the gap from the method's defaults.
 */
export interface Recipe {
  id: string
  user_id: string
  name: string
  method: MethodId | string
  setup: Record<string, unknown>
  created_at: string
  updated_at: string
}

/**
 * A recipe from the shared library (`library_recipes` in schema.sql): the
 * same setup as a saved one, plus what it is and which coffees it is for.
 */
export interface LibraryRecipe {
  id: string
  name: string
  method: MethodId | string
  setup: Record<string, unknown>
  summary: string
  /** The kind of coffee it was made for, "Washed Ethiopian"; never one bag. */
  suits: string | null
  /** From FLAVOURS in lib/library.ts. */
  flavours: string[]
  /** What it won, "World Brewers Cup 2025". Having one puts it under Champions. */
  award?: string | null
  /** The page its figures were read from. */
  source?: string | null
}

export type GrindFormat = 'numbers' | 'words'

/**
 * A grinder someone owns. See the grinders section of schema.sql, and
 * `lib/grinders.ts` for how the Brew tab picks one.
 */
export interface Grinder {
  id: string
  user_id: string
  name: string
  /** The methods it is normally used for. Empty: whatever no other grinder claims. */
  methods: string[]
  /** How it is adjusted, as suggest-brew looked it up. Null until then. */
  scale: GrinderScale | null
  /** Set when removed; its brews keep pointing at it. */
  retired_at: string | null
  created_at: string
  updated_at: string
}

/** The shape suggest-brew writes into `grinders.scale`; see its grinder.ts. */
export interface GrinderScale {
  grinder: string
  found: boolean
  mechanism: 'clicks' | 'numbered_dial' | 'rotation_dial' | 'stepless' | 'unknown'
  how: string
  example: string | null
  ranges: Record<string, string | null>
  checked: string
}

export interface Profile {
  user_id: string
  units: 'metric' | 'imperial'
  default_grinder: string | null
  /** How grind settings are written. See `lib/grindFormat.ts`. */
  grind_format: GrindFormat
  created_at: string
  updated_at: string
}

export type CoffeeInput = Omit<Coffee, 'id' | 'user_id' | 'created_at' | 'updated_at'>
/** Opening a bag never marks it finished, so `finished_at` is not an input. */
export type BagInput = Omit<Bag, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'finished_at'>
export type BrewInput = Omit<Brew, 'id' | 'user_id' | 'created_at'>

/** Bags still on the shelf, freshest first. */
export function activeBags(bags: Bag[]): Bag[] {
  return bags.filter((bag) => !bag.finished_at)
}

/**
 * The bag a brew should attach to: the most recently roasted one still open.
 *
 * Finished bags are only considered when every bag of the coffee is finished.
 * Falling back rather than returning null matters for the shelf, which uses
 * this to label "Freshest bag" — a coffee you have drunk all of still has a
 * freshest bag, and blanking the row would read as data having gone missing.
 */
export function newestBag(bags: Bag[]): Bag | null {
  const open = activeBags(bags)
  return sortByFreshness(open.length > 0 ? open : bags)
}

function sortByFreshness(bags: Bag[]): Bag | null {
  if (bags.length === 0) return null
  return [...bags].sort((a, b) => {
    // A bag with no roast date sorts below one that has a date, since it
    // says less about freshness than any actual date does.
    if (a.roast_date && b.roast_date) return b.roast_date.localeCompare(a.roast_date)
    if (a.roast_date) return -1
    if (b.roast_date) return 1
    return b.created_at.localeCompare(a.created_at)
  })[0]
}
