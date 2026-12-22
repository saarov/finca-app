import { useAsync } from './useAsync'
import { cacheOwner } from './readCache'
import { listLibraryRecipes } from './db'
import { round } from './format'
import type { LibraryRecipe } from './types'

/**
 * The recipe library: premade recipes for whoever wants a particular one, or
 * would rather not ask the suggester (the last block of schema.sql, filled by
 * scripts/library-seed.mjs).
 *
 * A library recipe loads exactly as a saved one does (`setupFromRecipe`), and
 * the brew remembers it the same way (`brews.recipe_id`), so nothing past the
 * screens that list them needs to know which kind it has.
 */

/**
 * The kinds of cup a library recipe can be made for, in the order the filter
 * shows them. `note` is the tasting note whose colour the word wears, so
 * "Fruity" here is the same red as a raspberry on a brew. A word in the
 * database that is not here is left out of the filter and drawn in the accent.
 */
export const FLAVOURS: { name: string; note: string }[] = [
  { name: 'Floral', note: 'Lavender' },
  { name: 'Fruity', note: 'Raspberry' },
  { name: 'Bright', note: 'Lemon' },
  { name: 'Sweet', note: 'Caramel' },
  { name: 'Chocolatey', note: 'Dark chocolate' },
  { name: 'Nutty', note: 'Hazelnut' },
  { name: 'Funky', note: 'Winey' },
]

export function flavourNote(flavour: string): string {
  return FLAVOURS.find((known) => known.name === flavour)?.note ?? flavour
}

/**
 * The library as it last was, for the life of the page, for the reason
 * `recipesSeen` in SetupCard.tsx gives: the kept copy is a promise away, and
 * for those frames the recipe on the card would have no name.
 */
let seen: { owner: string | null; list: LibraryRecipe[] } | null = null

export function useLibrary(): { library: LibraryRecipe[] | null; error: string | null } {
  const { data, error } = useAsync(listLibraryRecipes)
  if (data) seen = { owner: cacheOwner(), list: data }
  return { library: data ?? (seen && seen.owner === cacheOwner() ? seen.list : null), error }
}

export interface TrackRecord {
  times: number
  /** Over the rated ones, to a tenth. Null when none was rated. */
  average: number | null
}

/** How a recipe has gone, from the brews that began as it. */
export function trackRecord(brews: readonly { rating: number | null }[]): TrackRecord {
  const rated = brews.flatMap((brew) => (brew.rating === null ? [] : [brew.rating]))
  return {
    times: brews.length,
    average: rated.length ? round(rated.reduce((sum, r) => sum + r, 0) / rated.length, 1) : null,
  }
}

export function timesBrewed(times: number): string {
  return times === 1 ? 'Brewed once' : times === 2 ? 'Brewed twice' : `Brewed ${times} times`
}
