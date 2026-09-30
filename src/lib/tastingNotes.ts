/**
 * The tasting vocabulary, and the colour each note wears.
 *
 * This started as twenty-six notes in five always-open groups, on the theory
 * that a short list is a kind one. It was not: five headings and twenty-six
 * identical outlines is two and a half screens of scrolling on the one form
 * somebody fills in while holding a hot cup, and it still could not say
 * blackcurrant. Round 29 traded breadth for depth of display — about seventy
 * notes, but only one family on screen at a time.
 *
 * ## Colour
 *
 * Notes are coloured by what they are, not by which family they sit in. That
 * is the difference between a legend and a picture: a wall of beige outlines
 * where only the heading is coloured makes you read every chip to find the one
 * you want, whereas lemon being yellow and cocoa being brown means the eye
 * arrives roughly in the right place before the words are read at all.
 *
 * Per-note, though, is not per-note-token. Seventy colours declared twice over
 * would be a hundred and forty lines of theme for a vocabulary that has maybe
 * sixteen real hues in it — blueberry and blackcurrant are the same purple, and
 * pretending otherwise is noise, not fidelity. So the hues are the tokens and
 * the notes name one. Notes that genuinely look alike genuinely share.
 */

/** The hues a note can wear. Each is a token, declared in `theme.css`. */
export type NoteHue =
  | 'plum'
  | 'crimson'
  | 'rose'
  | 'amber'
  | 'gold'
  | 'lime'
  | 'leaf'
  | 'violet'
  | 'cream'
  | 'caramel'
  | 'cocoa'
  | 'nut'
  | 'ember'
  | 'moss'
  | 'wine'
  | 'slate'

export interface NoteGroup {
  id: string
  /** The full name, for anywhere with room for it. */
  label: string
  /** One word, for the family row — where seven of these share a phone. */
  short: string
  /** Each note and the hue it wears. */
  notes: { name: string; hue: NoteHue }[]
}

export const NOTE_GROUPS: NoteGroup[] = [
  {
    id: 'fruit',
    label: 'Fruit',
    short: 'Fruit',
    notes: [
      { name: 'Blackcurrant', hue: 'plum' },
      { name: 'Blueberry', hue: 'plum' },
      { name: 'Blackberry', hue: 'plum' },
      { name: 'Raspberry', hue: 'crimson' },
      { name: 'Strawberry', hue: 'crimson' },
      { name: 'Cherry', hue: 'crimson' },
      { name: 'Cranberry', hue: 'crimson' },
      { name: 'Red apple', hue: 'crimson' },
      { name: 'Green apple', hue: 'lime' },
      { name: 'Pear', hue: 'lime' },
      { name: 'Grape', hue: 'wine' },
      { name: 'Apricot', hue: 'amber' },
      { name: 'Peach', hue: 'rose' },
      { name: 'Plum', hue: 'plum' },
      { name: 'Fig', hue: 'wine' },
      { name: 'Date', hue: 'nut' },
      { name: 'Raisin', hue: 'wine' },
    ],
  },
  {
    id: 'citrus',
    label: 'Citrus & tropical',
    short: 'Citrus',
    notes: [
      { name: 'Lemon', hue: 'gold' },
      { name: 'Lime', hue: 'lime' },
      { name: 'Orange', hue: 'amber' },
      { name: 'Mandarin', hue: 'amber' },
      { name: 'Grapefruit', hue: 'rose' },
      { name: 'Bergamot', hue: 'lime' },
      { name: 'Mango', hue: 'gold' },
      { name: 'Pineapple', hue: 'gold' },
      { name: 'Passionfruit', hue: 'gold' },
      { name: 'Papaya', hue: 'amber' },
      { name: 'Melon', hue: 'lime' },
      { name: 'Coconut', hue: 'cream' },
    ],
  },
  {
    id: 'floral',
    label: 'Floral & tea',
    short: 'Floral',
    notes: [
      { name: 'Jasmine', hue: 'cream' },
      { name: 'Rose', hue: 'rose' },
      { name: 'Lavender', hue: 'violet' },
      { name: 'Hibiscus', hue: 'crimson' },
      { name: 'Chamomile', hue: 'gold' },
      { name: 'Orange blossom', hue: 'cream' },
      { name: 'Elderflower', hue: 'lime' },
      { name: 'Black tea', hue: 'ember' },
      { name: 'Green tea', hue: 'leaf' },
      { name: 'Herbal', hue: 'leaf' },
    ],
  },
  {
    id: 'sweet',
    label: 'Sweet',
    short: 'Sweet',
    notes: [
      { name: 'Dark chocolate', hue: 'cocoa' },
      { name: 'Milk chocolate', hue: 'nut' },
      { name: 'Cocoa', hue: 'cocoa' },
      { name: 'Caramel', hue: 'caramel' },
      { name: 'Toffee', hue: 'caramel' },
      { name: 'Butterscotch', hue: 'caramel' },
      { name: 'Honey', hue: 'gold' },
      { name: 'Brown sugar', hue: 'caramel' },
      { name: 'Molasses', hue: 'cocoa' },
      { name: 'Maple', hue: 'caramel' },
      { name: 'Vanilla', hue: 'cream' },
      { name: 'Marzipan', hue: 'cream' },
    ],
  },
  {
    id: 'nutty',
    label: 'Nutty & roast',
    short: 'Nutty',
    notes: [
      { name: 'Almond', hue: 'nut' },
      { name: 'Hazelnut', hue: 'nut' },
      { name: 'Walnut', hue: 'nut' },
      { name: 'Peanut', hue: 'nut' },
      { name: 'Pecan', hue: 'nut' },
      { name: 'Biscuit', hue: 'nut' },
      { name: 'Toast', hue: 'ember' },
      { name: 'Malt', hue: 'caramel' },
      { name: 'Grain', hue: 'nut' },
      { name: 'Roasted', hue: 'ember' },
      { name: 'Smoky', hue: 'moss' },
      { name: 'Ash', hue: 'slate' },
    ],
  },
  {
    id: 'spice',
    label: 'Spice & wood',
    short: 'Spice',
    notes: [
      { name: 'Cinnamon', hue: 'ember' },
      { name: 'Clove', hue: 'ember' },
      { name: 'Nutmeg', hue: 'nut' },
      { name: 'Cardamom', hue: 'leaf' },
      { name: 'Anise', hue: 'moss' },
      { name: 'Black pepper', hue: 'slate' },
      { name: 'Ginger', hue: 'gold' },
      { name: 'Liquorice', hue: 'cocoa' },
      { name: 'Woody', hue: 'moss' },
      { name: 'Tobacco', hue: 'ember' },
      { name: 'Earthy', hue: 'moss' },
      { name: 'Spice', hue: 'ember' },
    ],
  },
  {
    id: 'body',
    label: 'Body & finish',
    short: 'Body',
    notes: [
      { name: 'Juicy', hue: 'crimson' },
      { name: 'Creamy', hue: 'cream' },
      { name: 'Silky', hue: 'cream' },
      { name: 'Syrupy', hue: 'caramel' },
      { name: 'Velvety', hue: 'plum' },
      { name: 'Tea-like', hue: 'leaf' },
      { name: 'Winey', hue: 'wine' },
      { name: 'Boozy', hue: 'wine' },
      { name: 'Clean', hue: 'slate' },
      { name: 'Dry', hue: 'slate' },
      { name: 'Bright', hue: 'gold' },
      { name: 'Lingering', hue: 'slate' },
    ],
  },
]

export const ALL_NOTES: string[] = NOTE_GROUPS.flatMap((g) => g.notes.map((n) => n.name))

/**
 * Notes that were on the old list and are not on this one.
 *
 * They are kept for their colour alone, never offered in the picker. Brews
 * logged before round 29 still carry them, and a note that silently lost its
 * tint on a journal entry from last month would be the app quietly editing
 * somebody's history. They stay free text, exactly as they always were —
 * anything typed by hand has always been allowed here.
 */
const RETIRED: Record<string, NoteHue> = {
  Berry: 'crimson',
  Citrus: 'gold',
  Tropical: 'gold',
  'White flowers': 'cream',
  Chocolate: 'cocoa',
  Toast: 'ember',
  'Tea-like': 'leaf',
}

const HUE_OF_NOTE = new Map<string, NoteHue>([
  ...NOTE_GROUPS.flatMap((group) => group.notes.map((n) => [n.name, n.hue] as const)),
  ...Object.entries(RETIRED).map(([name, hue]) => [name, hue] as const),
])

/**
 * The colour a note wears.
 *
 * A note typed by hand has no hue of its own and takes the accent, which is
 * the app's way of saying "yours" everywhere else too.
 */
export function noteTint(note: string): string {
  const hue = HUE_OF_NOTE.get(note)
  return hue ? `var(--note-${hue})` : 'var(--accent)'
}

/**
 * The hue a note wears, by name rather than as a CSS variable.
 *
 * `noteTint` above is the answer for anything painted by the stylesheet, which
 * is nearly everything. A share image is drawn on a canvas, where `var(--x)`
 * means nothing and the colour has to be a value — so that one asks which hue
 * and looks the value up itself. Null for a note somebody typed, which has no
 * hue of its own and takes the accent wherever it is drawn.
 */
export function noteHue(note: string): NoteHue | null {
  return HUE_OF_NOTE.get(note) ?? null
}

/**
 * The colours a coffee's own description names, in the order it names them.
 *
 * This is what paints the cover of a coffee with no photograph. A roaster's
 * notes are free text — "Mango, berry jelly, lemon curd, yoghurt" — so each
 * comma-separated phrase is tried whole first ("Dark chocolate" is a note,
 * "chocolate" alone would be the wrong brown) and then word by word, which is
 * how "berry jelly" finds Berry and "lemon curd" finds Lemon. Anything that is
 * not in the vocabulary is simply not a colour: "yoghurt" draws nothing
 * rather than guessing.
 *
 * Hues repeat across notes (blueberry and blackcurrant share a purple), and a
 * cover striped twice in one purple is saying one thing twice, so each hue is
 * counted once. Capped at four, the most a two-column tile has room to show.
 */
const HUE_BY_WORD = new Map<string, NoteHue>(
  [...HUE_OF_NOTE].map(([name, hue]) => [name.toLowerCase(), hue] as const),
)

export function huesInText(text: string | null | undefined, max = 4): NoteHue[] {
  if (!text) return []
  const found: NoteHue[] = []
  const take = (hue: NoteHue | undefined) => {
    if (hue && !found.includes(hue)) found.push(hue)
  }
  for (const phrase of text.toLowerCase().split(/[,;/\n&]|\band\b|·/)) {
    const clean = phrase.trim().replace(/[.!?]+$/, '')
    if (!clean) continue
    const whole = HUE_BY_WORD.get(clean)
    if (whole) {
      take(whole)
    } else {
      for (const word of clean.split(/\s+/)) take(HUE_BY_WORD.get(word))
    }
    if (found.length >= max) break
  }
  return found.slice(0, max)
}

/**
 * How a note chip is painted, in either of its two states.
 *
 * One rule, in one place, because a note appears in four: the chosen row, the
 * family list, the suggestions under the field, and the brew page — and three
 * of those had drifted into slightly different chips.
 *
 * On the brew is the colour at full strength with the label knocked out of it.
 * That inversion is free: every hue is drawn to clear 4.5:1 against
 * `--surface`, and `--surface` is exactly what the label is painted in, so a
 * solid chip is as readable as any other in either theme.
 *
 * On offer is a wash of the same colour — but the label is *not* the bare hue.
 * A label sitting on a wash of itself has given away most of the contrast the
 * hue was picked for; the weakest of them measures 3.5:1 that way against the
 * 4.5 this text size needs. Pulling it three quarters back towards `--ink`
 * restores it, and `--ink` flips with the theme, so the one expression darkens
 * the label on bone and lightens it on black.
 *
 * Both states are measured in `scripts/check-round29.mjs`, by painting the
 * colours and reading the pixels back — `color-mix` computes to `oklab(...)`,
 * so anything that parses the computed string as `rgb()` quietly reports
 * nonsense.
 */
export function noteChipColours(note: string, chosen: boolean) {
  const tint = noteTint(note)
  return chosen
    ? { backgroundColor: tint, borderColor: tint, color: 'var(--surface)' }
    : {
        // Proportions per theme, from theme.css (`--chip-*`).
        backgroundColor: `color-mix(in oklab, ${tint} var(--chip-wash), var(--surface))`,
        borderColor: `color-mix(in oklab, ${tint} var(--chip-edge), var(--surface))`,
        color: `color-mix(in oklab, ${tint} var(--chip-ink), var(--ink))`,
      }
}

/** The shape of a note chip, shared so every place agrees. */
export const NOTE_CHIP_CLASS = 'rounded-full border px-3.5 py-1.5 text-caption font-medium'

/** The same chip for a History row, where a note is not the point of the line. */
export const NOTE_CHIP_CLASS_SM =
  'rounded-full border px-2 py-px text-micro font-medium whitespace-nowrap'

/** Whether a note is one of ours, as opposed to one somebody typed. */
export function isKnownNote(note: string): boolean {
  return HUE_OF_NOTE.has(note)
}

/**
 * The vocabulary matching what has been typed so far, minus what is already
 * chosen. Case- and position-insensitive: "choc" should find dark chocolate,
 * not just things starting with it.
 */
export function matchNotes(query: string, chosen: string[]): string[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  return ALL_NOTES.filter(
    (note) => note.toLowerCase().includes(q) && !chosen.includes(note),
  ).slice(0, 8)
}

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
