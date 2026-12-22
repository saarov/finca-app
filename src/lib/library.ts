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

const OPENED_KEY = 'finca:librarySeen'

/**
 * Whether anybody has opened the library on this phone, which is what takes
 * the "New" tag off Browse recipes. About the phone and not the account, like
 * the other one-time hints: it says nothing of who, and the worst a second
 * person misses is a tag.
 */
export function libraryOpened(): boolean {
  try {
    return localStorage.getItem(OPENED_KEY) !== null
  } catch {
    return true
  }
}

export function markLibraryOpened() {
  try {
    localStorage.setItem(OPENED_KEY, '1')
  } catch {
    // Storage refused: the tag is not shown there either.
  }
}

export function flavourNote(flavour: string): string {
  return FLAVOURS.find((known) => known.name === flavour)?.note ?? flavour
}

/**
 * A picture of the champion, on their recipe's page, by the recipe's id
 * (scripts/library/recipes.mjs).
 *
 * In the app and not in the database because each one is a licence as much as
 * a picture: it goes in only when whoever took it lets it be used, and with
 * the credit they ask for. Competition photos are not free to use; of the
 * eleven, these two were the only ones found that are (2026-12-22), and the
 * second is a frame of a video, which is worth looking for as well as photos.
 * A clip somebody has uploaded again under a free licence does not count: it
 * was not theirs to give. A new one needs the file in public/champions/ and
 * all of the fields below.
 */
export interface ChampionPhoto {
  src: string
  alt: string
  credit: string
  /** The photo's own page. */
  page: string
  licence: string
  licenceUrl: string
}

export const CHAMPION_PHOTOS: Record<string, ChampionPhoto> = {
  // Chad Wang, 2017.
  '06927993-d329-41ba-ba0d-ede6b3892c61': {
    src: '/champions/chad-wang.jpg',
    alt: 'Chad Wang pouring from two kettles at once over a row of V60s',
    credit: 'Taiwan Presidential Office',
    page: 'https://www.flickr.com/photos/40092099@N04/37372802340',
    licence: 'CC BY 2.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/2.0/',
  },
  // Shih Yuan Hsu, 2022: from 2019, the year she won Taiwan's own cup.
  '48634581-d2ba-48fe-b531-ad38e77cdd7e': {
    src: '/champions/shih-yuan-hsu.jpg',
    alt: 'Shih Yuan Hsu holding a kettle, with a red Origami dripper in front of her',
    credit: 'VVcafe',
    page: 'https://www.youtube.com/watch?v=xleUPFkzBLY',
    licence: 'CC BY 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  },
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
