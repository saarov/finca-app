/**
 * A deliberately short, curated vocabulary. The brief asked for defaults to
 * pick from "without making it too overwhelming" — five groups, twenty-six
 * notes, and a free-text field for anything else.
 */

export interface NoteGroup {
  id: string
  label: string
  notes: string[]
}

export const NOTE_GROUPS: NoteGroup[] = [
  {
    id: 'fruit',
    label: 'Fruit',
    notes: ['Berry', 'Strawberry', 'Apricot', 'Peach', 'Citrus', 'Tropical'],
  },
  {
    id: 'floral',
    label: 'Floral',
    notes: ['White flowers', 'Rose', 'Jasmine'],
  },
  {
    id: 'sweet',
    label: 'Sweet',
    notes: ['Chocolate', 'Caramel', 'Honey', 'Brown sugar', 'Vanilla'],
  },
  {
    id: 'nutty',
    label: 'Nutty & roast',
    notes: ['Almond', 'Hazelnut', 'Cocoa', 'Toast'],
  },
  {
    id: 'other',
    label: 'Spice & other',
    notes: ['Cinnamon', 'Spice', 'Herbal', 'Tea-like', 'Winey', 'Earthy', 'Malt', 'Creamy'],
  },
]

export const ALL_NOTES: string[] = NOTE_GROUPS.flatMap((g) => g.notes)

/**
 * Roast levels offered in the bag form. Anything outside these three is
 * entered as free text, so a roaster's own wording survives.
 */
export const ROAST_LEVELS = ['Light', 'Medium', 'Dark'] as const

/** Coffee processing methods, for the bag form. */
export const PROCESSES = [
  'Washed',
  'Natural',
  'Honey',
  'Anaerobic',
  'Carbonic maceration',
  'Other',
] as const
