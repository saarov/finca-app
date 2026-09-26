/**
 * What a coffee bag's label says, as a tool schema.
 *
 * Shared by `scan-bag`, which fills the new-coffee form from it, and
 * `suggest-brew`, which reads the same label to design a recipe and hands
 * the fields back so the bag can go onto the shelf without a second photo.
 */

// Kept in step with PROCESSES and ROAST_LEVELS in src/lib/tastingNotes.ts:
// the form's selects only hold these, so anything else would be dropped.
export const PROCESSES = ['Washed', 'Natural', 'Honey', 'Anaerobic', 'Carbonic maceration', 'Other']
export const ROAST_LEVELS = ['Light', 'Medium', 'Dark']

const nullableString = (description: string) => ({ type: ['string', 'null'], description })

export const LABEL_PROPERTIES = {
  name: nullableString(
    'The coffee as the bag names it, usually origin plus farm, lot or region, e.g. "Ethiopia Guji" or "Finca El Paraiso". Not the roaster.',
  ),
  roaster: nullableString('The roastery that sells it.'),
  region: nullableString('Where it was grown: region and/or country, e.g. "Guji, Ethiopia".'),
  process: {
    type: ['string', 'null'],
    enum: [...PROCESSES, null],
    description: 'Processing method, mapped to the closest option. Null if not printed.',
  },
  variety: nullableString('Variety or varieties, e.g. "Heirloom" or "Caturra, Bourbon".'),
  roast_level: {
    type: ['string', 'null'],
    enum: [...ROAST_LEVELS, null],
    description:
      'Only if the label states it (e.g. "light roast", "filter roast" is Light, "espresso roast" is Medium or Dark as printed). Null if not stated.',
  },
  notes: nullableString('The tasting notes as printed, comma-separated, e.g. "Peach, jasmine, honey".'),
  roast_date: nullableString(
    'The roast date as YYYY-MM-DD, only if a roast date is printed. Never a best-before date.',
  ),
}

export const LABEL_KEYS = Object.keys(LABEL_PROPERTIES)

// English whatever the label's language: the app is in English, and the
// generated covers colour a coffee by matching its notes against an English
// vocabulary of tasting notes, so "קרמל" would leave a bag grey where
// "Caramel" gives it a colour.
export const LABEL_RULES = `Only record what is actually printed on the label. If a field is not on the label, use null rather than guessing. Write every field in English: translate a label in another language, and transliterate names into their usual English spelling (a Hebrew label's טארזו is Tarrazú, קוסטה ריקה is Costa Rica). For English labels keep the label's own spelling, in normal capitalisation rather than all caps. Today is {today}; if a roast date has no year, assume the most recent one that is not in the future.`
