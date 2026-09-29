/**
 * How a grinder is set, looked up once and then carried by the phone.
 *
 * A grind setting means nothing without the grinder's own scale: "18" is a
 * setting on a click grinder and not one on a Chestnut C5, which is set as
 * rotations, dial number and the step between them ("1.6.1"). Asked to "use
 * the grinder's own notation" from memory, the model kept answering a C5 in
 * clicks. A pattern list of rotation-dial grinders caught the ones on it and
 * nothing else. So the grinder is looked up — web search, the maker's own
 * pages first — and what comes back decides both what the recipe prompt says
 * about the scale and what a setting has to look like to be passed on.
 *
 * Once per grinder, not once per suggestion. The answer does not change from
 * one brew to the next, and a search adds seconds to a wait that is already
 * five to ten. The phone keeps the answer beside the grinder's name and
 * sends it back with every suggestion; a different name, or no answer, and
 * it is looked up again. An answer that found nothing is only trusted for a
 * week, so a grinder that was obscure on Monday gets another try.
 */
import { asCaller, callTool } from '../_shared/common.ts'

export const MECHANISMS = ['clicks', 'numbered_dial', 'rotation_dial', 'stepless', 'unknown'] as const
export type Mechanism = (typeof MECHANISMS)[number]

export interface GrinderScale {
  /** The grinder this is about, as it was written in Settings. */
  grinder: string
  found: boolean
  mechanism: Mechanism
  /** One sentence on how it is set, for the recipe prompt. */
  how: string
  /** A setting written the way its owners write it, e.g. "1.6.1" or "18". */
  example: string | null
  /** Typical settings per method, in its own notation. */
  ranges: Record<string, string | null>
  /** When it was looked up, as an ISO date. */
  checked: string
}

const RETRY_UNKNOWN_DAYS = 7
const METHOD_KEYS = ['espresso', 'pourover', 'aeropress', 'frenchpress']

const nullableString = (description: string) => ({ type: ['string', 'null'], description })

const TOOL = {
  name: 'record_grinder',
  description: 'Record how this coffee grinder is adjusted.',
  input_schema: {
    type: 'object',
    properties: {
      found: {
        type: 'boolean',
        description:
          'True only if you found, or know for certain, how this exact grinder model is adjusted. False if you could not find it or could only find a different model.',
      },
      mechanism: {
        type: 'string',
        enum: MECHANISMS,
        description:
          '"clicks": counted clicks from zero, written as one whole number ("18"). "numbered_dial": a dial with printed numbers, possibly with marks between them ("5.5"). "rotation_dial": several full turns of a numbered dial, written as rotations, number and step ("1.6.1", e.g. Timemore Chestnut, 1Zpresso, Kingrinder). "stepless": no clicks, set against reference marks. "unknown" when found is false.',
      },
      how: {
        type: 'string',
        description:
          'One plain sentence on how it is set and written, e.g. "Rotations, then the number on the dial (0–9), then the step between numbers, written 1.6.1."',
      },
      example: nullableString('A setting written exactly as owners of this grinder write it. Null if unknown.'),
      ranges: {
        type: 'object',
        description: 'Typical settings on this grinder, in its own notation. Null where you do not know.',
        properties: Object.fromEntries(
          METHOD_KEYS.map((key) => [key, nullableString(`Usual range for ${key}, e.g. "1.4.0–1.8.0".`)]),
        ),
        required: METHOD_KEYS,
      },
    },
    required: ['found', 'mechanism', 'how', 'example', 'ranges'],
  },
}

const PROMPT = `Find out how this coffee grinder is adjusted: "{grinder}".

Search the web for it — the maker's own product page or manual first, then retailers or reviews — unless you already know this exact model for certain. What matters is the adjustment: counted clicks, a numbered dial, several turns of a numbered dial (rotations.number.step, like "1.6.1"), or stepless; how owners write a setting; and the usual settings for espresso, pour-over, AeroPress and French press.

If you cannot find this exact model, say so (found false, mechanism "unknown"). Do not answer from a different or similar-sounding grinder. Then record what you found with the record_grinder tool.`

/**
 * One of the caller's grinders, read as the caller — so RLS decides whether
 * it is theirs, and an id that is not comes back as nothing. Null too when
 * the read fails, for the phone's copy of the name to stand in.
 */
export async function callerGrinder(
  req: Request,
  id: unknown,
): Promise<{ id: string; name: string; scale: unknown } | null> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data, error } = await asCaller(req).from('grinders').select('id, name, scale').eq('id', id).maybeSingle()
  if (error) console.error('grinder', error.message)
  return data?.name ? { id: data.id, name: data.name.trim(), scale: data.scale } : null
}

/**
 * Keeps a fresh lookup on the grinder's row, as the caller, so the next
 * suggestion — from this phone or another — starts from it. A failure only
 * means the next one looks it up again, so it is logged and let go.
 */
export async function saveScale(req: Request, id: string, scale: GrinderScale): Promise<void> {
  const { error } = await asCaller(req).from('grinders').update({ scale }).eq('id', id)
  if (error) console.error('grinder scale', error.message)
}

/** Looks the grinder up. Null when the call failed, so no answer is kept. */
export async function lookUpGrinder(apiKey: string, grinder: string): Promise<GrinderScale | null> {
  const answer = await callTool(apiKey, TOOL, [{ type: 'text', text: PROMPT.replace('{grinder}', grinder) }], {
    maxTokens: 6000,
    effort: 'low',
    searches: 3,
  })
  if ('failed' in answer) return null
  return cleanScale({ ...answer.input, grinder, checked: new Date().toISOString().slice(0, 10) }, grinder)
}

/**
 * A scale as far as it can be trusted: sent back by the phone, or just
 * returned by the lookup. Null when it is for another grinder, malformed,
 * or a "not found" old enough to be worth another look.
 */
export function cleanScale(raw: unknown, grinder: string): GrinderScale | null {
  if (!raw || typeof raw !== 'object') return null
  const given = raw as Record<string, unknown>
  const text = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null

  if (typeof given.grinder !== 'string' || !sameGrinder(given.grinder, grinder)) return null
  const mechanism = MECHANISMS.includes(given.mechanism as Mechanism) ? (given.mechanism as Mechanism) : 'unknown'
  const found = given.found === true && mechanism !== 'unknown'
  const checked = text(given.checked, 10)
  if (!checked || !/^\d{4}-\d{2}-\d{2}$/.test(checked)) return null
  if (!found && daysSince(checked) > RETRY_UNKNOWN_DAYS) return null

  const ranges = (given.ranges && typeof given.ranges === 'object' ? given.ranges : {}) as Record<string, unknown>
  return {
    grinder,
    found,
    mechanism: found ? mechanism : 'unknown',
    how: text(given.how, 240) ?? '',
    example: found ? text(given.example, 14) : null,
    ranges: Object.fromEntries(METHOD_KEYS.map((key) => [key, found ? text(ranges[key], 40) : null])),
    checked,
  }
}

/**
 * What a setting on this grinder has to look like, or null when there is no
 * scale to hold it to. Loose enough to take anything its owners would write,
 * tight enough that "22 clicks" on a rotation dial, or "1.6.1" on a click
 * grinder, is not passed on as a setting.
 */
export function settingPattern(mechanism: Mechanism): RegExp | null {
  switch (mechanism) {
    case 'rotation_dial':
      return /^\d+\.\d+(\.\d+)?$/
    case 'clicks':
      return /^\d{1,3}$/
    case 'numbered_dial':
    case 'stepless':
      return /^\d{1,3}(\.\d{1,2})?$/
    default:
      return null
  }
}

/** Case, spacing and punctuation aside, the same name. */
function sameGrinder(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
  return norm(a) === norm(b)
}

function daysSince(iso: string): number {
  return (Date.now() - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000
}

/** The general grind, from finest to coarsest; the only values `grind_general` may take. */
export const GRIND_WORDS = ['Extra fine', 'Fine', 'Medium-fine', 'Medium', 'Medium-coarse', 'Coarse', 'Extra coarse']

/**
 * The grind as it goes to the phone: a setting on the grinder's own scale
 * when there is one and the answer fits it, the general grind in words
 * otherwise — with a note saying which, and why, whenever it is the words.
 *
 * Decided here rather than trusted to the prompt, because the prompt was
 * already asking for the grinder's notation when the answers came back in
 * the wrong one. A number is only passed on if it looks like a setting on
 * this grinder; the notes are written here so "nothing was found about your
 * grinder" is said every time it is true, and never when it is not.
 */
export function settleGrind(
  suggestion: Record<string, unknown>,
  {
    grinder,
    scale,
    words,
    lookupFailed,
  }: { grinder: string | null; scale: GrinderScale | null; words: boolean; lookupFailed: boolean },
) {
  const general = GRIND_WORDS.includes(suggestion.grind_general as string)
    ? (suggestion.grind_general as string)
    : 'Medium'
  const texture = typeof suggestion.grind_texture === 'string' ? suggestion.grind_texture.trim().slice(0, 60) : ''
  const setting = typeof suggestion.grind === 'string' ? suggestion.grind.trim() : ''
  const feel = texture ? `: ${general.toLowerCase()}, ${texture}` : `: ${general.toLowerCase()}`
  delete suggestion.grind_general
  delete suggestion.grind_texture

  const inWords = (note: string) => {
    suggestion.grind = general
    suggestion.grind_note = note
  }

  if (words) {
    // Their own choice of words; the model's note already speaks to it.
    if (!setting || /\d/.test(setting)) suggestion.grind = general
    return
  }
  if (!grinder) return inWords(`No grinder is set in Settings, so this is a general grind${feel}.`)
  if (lookupFailed) return inWords(`How the ${grinder} is adjusted could not be looked up just now, so this is a general grind${feel}.`)
  if (!scale?.found) return inWords(`No information was found about how the ${grinder} is adjusted, so this is a general grind${feel}.`)
  const pattern = settingPattern(scale.mechanism)
  if (!pattern || !pattern.test(setting)) {
    return inWords(`No setting could be worked out on the ${grinder}’s scale this time, so this is a general grind${feel}.`)
  }
}
