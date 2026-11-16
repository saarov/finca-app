import { supabase } from './supabase'
import { getProfile, listBrews, listCoffees } from './db'
import { setupForMethod, type BrewSetup } from './brewSession'
import {
  DEFAULT_ICE_PCT,
  MAX_ICE_PCT,
  METHODS,
  MIN_ICE_PCT,
  MIN_STAGE_G,
  MIN_STAGE_S,
  iceSplit,
  pourPlan,
  recipeWaterG,
  targetWaterG,
  type MethodId,
} from './methods'
import { clamp, daysOffRoast, round } from './format'
import { LIMIT_MESSAGE, cleanLabel, errorBody, photoPayload, type LabelFields } from './labelScan'
import { newestBag, type CoffeeWithBags, type Grinder } from './types'
import { signedPhotoUrl } from './storage'
import { guideFrom, offersOverview } from './brewGuide'
import { findInShop } from './shopFind'

/**
 * A recipe for the Brew tab, designed by Claude from a bag photo, a coffee
 * already in Beans, a few words, or a photo or coffee with words added.
 *
 * The photo goes to the `suggest-brew` Edge Function with the method already
 * chosen on the tab and a small slice of the person's own record — see that
 * function for why each part is sent. What comes back is checked here before
 * it goes anywhere near the tab: every figure clamped to something the tab
 * can hold, and a stage plan that does not add up dropped rather than
 * repaired, because a plan the steppers would refuse to produce is a plan
 * the timer would run badly. Nothing is set until the person says so.
 */

/**
 * Which cup a pour-over is wanted for, chosen in the sheet before anything is
 * sent. The ids are the function's own (suggest-brew/cups.ts, which also says
 * why it is asked first and not offered afterwards); the hint is what the
 * sheet says beside the chips for the one chosen.
 */
export type Cup = 'clarity' | 'sweetness' | 'body'
export const CUPS: { id: Cup; label: string; hint: string }[] = [
  { id: 'clarity', label: 'Clarity', hint: 'Clean and bright' },
  { id: 'sweetness', label: 'Sweetness', hint: 'Round and sweet' },
  { id: 'body', label: 'Body', hint: 'Heavy and full' },
]

/** Pour-over is the method where the cup is steered by hand, pour by pour. */
export function offersCups(method: MethodId): boolean {
  return method === 'pourover'
}

export interface Suggestion {
  name: string
  summary: string
  /** Where the grind came from: the brew it moves from, or a starting point. */
  grindNote: string
  setup: BrewSetup
  /**
   * The cup this was designed for, as the function says it was, or null.
   * Not simply the one that was sent: a function from before cups ignores
   * the choice, and the sheet should not then claim the recipe is for it.
   */
  cup: Cup | null
  /**
   * What Claude found about the coffee online and used, with the page it came
   * from when the function could match it to a search result (otherwise "").
   * Null when nothing was found, or from a function from before the lookup.
   */
  online: { summary: string; source: string } | null
  /** What the bag's label says, when a photo was read. */
  label: LabelFields | null
  /** The coffee on the shelf this was recognised as, or was chosen from. */
  shelfCoffee: CoffeeWithBags | null
  /** True when `shelfCoffee` was picked in the sheet, not recognised by Claude. */
  chosen: boolean
}

export class SuggestError extends Error {}

/** How many of this method's brews go along: enough to see a grinder's range. */
const HISTORY = 12
/** How many shelf coffees go along, newest first. */
const SHELF = 60

export async function suggestBrew({
  method,
  file,
  coffee,
  text,
  cup,
  iced,
  grinder,
  grinderCount,
}: {
  method: MethodId
  /** The cup chosen in the sheet, or null to leave it to what suits the coffee. */
  cup: Cup | null
  /** The Iced button in the sheet: brew it over ice. Pour-over only. */
  iced: boolean
  /** The grinder this brew is on (see `grinderFor`), or null with none set up. */
  grinder: Grinder | null
  /** How many grinders are in use, which decides whether an unmarked brew can be trusted as this one's. */
  grinderCount: number
  /** A bag photographed for this. Ignored when `coffee` is given. */
  file: File | null
  /** A coffee chosen from Beans. */
  coffee: CoffeeWithBags | null
  text: string
}): Promise<Suggestion> {
  // The context is a nicety, not a requirement: a history that will not load
  // still leaves a photo worth answering.
  const [image, brews, coffees, profile] = await Promise.all([
    coffee ? savedPhoto(coffee.photo_path) : file ? photoPayload(file) : Promise.resolve(null),
    listBrews().catch(() => []),
    listCoffees().catch(() => [] as CoffeeWithBags[]),
    getProfile().catch(() => null),
  ])

  // Only brews ground on this grinder: a setting is a point on one grinder's
  // scale, and another's history would be calibrating against the wrong
  // numbers. A brew that records no grinder is from before grinders were
  // kept, and is taken as this one's only when there is just the one.
  const onThisGrinder = grinder
    ? brews.filter((brew) => brew.grinder_id === grinder.id || (!brew.grinder_id && grinderCount <= 1))
    : brews

  const body = {
    method,
    image,
    media_type: 'image/jpeg',
    text: text.trim(),
    saved_coffee: coffee ? savedCoffee(coffee) : null,
    cup: offersCups(method) ? cup : null,
    // Only when on, so with it off the request is the one it always was.
    ...(iced && METHODS[method].supportsIce ? { iced: true } : {}),
    // What each step is for, to show when the brew is gone over before it
    // is started. Asked for only where there is somewhere to show it.
    explain: offersOverview(method),
    context: {
      // The function reads both from the profile itself and only falls
      // back to these when it cannot; see `callerProfile` there.
      grinder: grinder?.name ?? profile?.default_grinder ?? null,
      grinder_id: grinder?.id ?? null,
      grind_format: profile?.grind_format ?? 'numbers',
      // How this person's grinder is written, from any method: the notation
      // belongs to the grinder, not to the brew. A Chestnut C5 is set as
      // rotations, dial number and the step between ("1.6.1"), and a
      // suggestion of "22 clicks" for one is a setting that does not exist.
      // What they have actually typed is the surest guide to the form.
      grind_examples: [
        ...new Set(onThisGrinder.map((brew) => brew.grind_setting?.trim()).filter(Boolean)),
      ].slice(0, 6),
      brews: onThisGrinder
        // The ones that say something: a grind to calibrate against, or a
        // rating to learn from. A brew logged with neither only takes up
        // room that an older, informative one could have had.
        .filter((brew) => brew.method === method && (brew.grind_setting || brew.rating))
        .slice(0, HISTORY)
        .map((brew) => {
          const coffee = brew.bag?.coffee
          const water = recipeWaterG(brew)
          return {
            coffee: coffee ? [coffee.name, coffee.roaster].filter(Boolean).join(' · ') : null,
            days_off_roast: daysOffRoast(brew.bag?.roast_date),
            dose_g: brew.dose_g,
            ratio: brew.dose_g && water ? round(water / brew.dose_g, 1) : null,
            time_s: brew.actual_time_s,
            temp_c: brew.water_temp_c,
            grind: brew.grind_setting,
            next_time: brew.grind_advice,
            rating: brew.rating,
            iced: brew.is_iced || undefined,
          }
        }),
      shelf: coffees.slice(0, SHELF).map((coffee) => ({
        id: coffee.id,
        name: coffee.name,
        roaster: coffee.roaster,
      })),
    },
  }
  const source = coffee ? 'coffee' : file ? 'photo' : 'text'
  const data = await askForRecipe(body, source)

  const raw = (data?.suggestion ?? {}) as Record<string, unknown>
  const text_ = (value: unknown, max: number) =>
    typeof value === 'string' ? value.trim().slice(0, max) : ''

  const name = text_(raw.name, 40) || `${METHODS[method].label} recipe`
  const summary = text_(raw.summary, 400)
  const setup = toSetup(method, raw)
  const recipe = {
    name,
    summary,
    grindNote: text_(raw.grind_note, 200),
    setup: { ...setup, guide: guideFrom(raw, setup, { name, summary }) },
    cup: CUPS.find((known) => known.id === raw.cup)?.id ?? null,
    online: onlineOf(raw.online),
  }
  // Chosen by hand, so there is nothing to recognise and nothing to offer to
  // add: the brew goes to the coffee that was picked.
  if (coffee) return { ...recipe, label: null, shelfCoffee: coffee, chosen: true }

  const label = file && raw.label && typeof raw.label === 'object' ? labelOrNull(raw.label) : null
  const claimed = coffees.find((shelf) => shelf.id === raw.shelf_coffee_id) ?? null
  return {
    ...recipe,
    label,
    shelfCoffee: claimed && namesTheCoffee(claimed, [text, label?.name, label?.roaster]) ? claimed : null,
    chosen: false,
  }
}

/**
 * Asks the function for the recipe, in two requests where it can.
 *
 * First the read step: the function says which coffee this is and where the
 * roaster's site is, claims the suggestion from the daily allowance and
 * hands back a ticket. Then this phone asks the roaster's shop for the
 * coffee itself (shopFind.ts), since some shops refuse Supabase's servers
 * and answer a phone; and then the recipe is asked for with the ticket, so
 * it is not claimed again, with what was read so it is not read again, and
 * with what the shop said, if anything.
 *
 * The read request carries the whole request as well as `step`. A function
 * from before the read step does not know it and answers with the whole
 * suggestion, which is then simply the answer: no second request and
 * nothing lost. If the read step fails for any other reason than the limit,
 * the recipe is asked for in one request, the way it always was, and the
 * function looks the coffee up itself.
 */
export async function askForRecipe(
  body: Record<string, unknown>,
  source: 'photo' | 'coffee' | 'text',
): Promise<{ suggestion?: unknown } | null> {
  let extra: Record<string, unknown> = {}
  const read = await supabase.functions.invoke('suggest-brew', { body: { ...body, step: 'read' } })
  if (read.error) {
    const why = await errorBody(read.error)
    // Refusals are final either way; asking again would only be refused again.
    if (why.error === 'limit' || why.error === 'unusable' || why.error === 'not_configured') {
      throw new SuggestError(messageFor(why, source))
    }
  } else if (read.data && typeof read.data === 'object' && 'suggestion' in read.data) {
    return read.data as { suggestion?: unknown }
  } else if (read.data && typeof read.data === 'object') {
    const { identity, ticket } = read.data as { identity?: unknown; ticket?: unknown }
    const known = identity as { name?: unknown; site?: unknown; terms?: unknown } | null
    const found =
      known && typeof known.site === 'string' && known.site && typeof known.name === 'string'
        ? await findInShop(
            known.site,
            known.name,
            Array.isArray(known.terms) ? known.terms.filter((t): t is string => typeof t === 'string') : [],
          )
        : null
    extra = { identity: identity ?? null, ticket, ...(found ? { shop_find: found } : {}) }
  }

  const { data, error } = await supabase.functions.invoke('suggest-brew', { body: { ...body, ...extra } })
  if (error) throw new SuggestError(messageFor(await errorBody(error), source))
  return data
}

/**
 * How the grinder is set used to be kept here, on the phone, under this key.
 * It lives on the grinder's row now (grinders.scale, written by the function),
 * so it is shared between phones; the key is only cleared on sign-out, for
 * phones that still hold one.
 */
const SCALE_KEY = 'grinder:scale'

export function forgetGrinderScale() {
  try {
    localStorage.removeItem(SCALE_KEY)
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/**
 * Whether this suggestion will start by looking the grinder up, so the wait
 * can say so. A guess from the grinder's row — the function decides — on the
 * same rules: a grinder, and nothing found for it yet (or a "not found" more
 * than a week old).
 */
export function willLookUpGrinder(grinder: Grinder | null): boolean {
  if (!grinder) return false
  const scale = grinder.scale
  if (!scale) return true
  if (scale.found) return false
  return !(Date.now() - Date.parse(`${scale.checked}T00:00:00Z`) < 7 * 86_400_000)
}

/**
 * What was saved about a coffee chosen from Beans, as the function takes it.
 *
 * The freshest open bag's roast date goes as days off roast: it is the bag
 * that will be on the counter, and a coffee a few days from roasting wants a
 * different cup from one a month out. Empty fields are left out rather than
 * sent as nulls, so the model reads what there is instead of a form.
 */
function savedCoffee(coffee: CoffeeWithBags) {
  const bag = newestBag(coffee.bags ?? [])
  return Object.fromEntries(
    Object.entries({
      name: coffee.name,
      roaster: coffee.roaster,
      region: coffee.region,
      process: coffee.process,
      variety: coffee.variety,
      roast_level: coffee.roast_level,
      notes: coffee.notes,
      days_off_roast: daysOffRoast(bag?.roast_date),
    }).filter(([, value]) => value !== null && value !== ''),
  )
}

/**
 * The photo saved with a coffee, shrunk and encoded the way a new one is, or
 * null when there is none or it will not load.
 *
 * Sent so the label can fill in what was never typed — tasting notes, a
 * process, an altitude — which is most of what a recipe is designed from.
 * A photo that fails to arrive costs the suggestion nothing but that: the
 * saved details still go, and they are enough on their own.
 */
async function savedPhoto(path: string | null): Promise<string | null> {
  try {
    const url = await signedPhotoUrl(path)
    if (!url) return null
    const response = await fetch(url)
    if (!response.ok) return null
    const blob = await response.blob()
    return await photoPayload(new File([blob], 'bag.jpg', { type: blob.type || 'image/jpeg' }))
  } catch {
    return null
  }
}

/**
 * Whether what was given actually names this coffee, before the brew is
 * pointed at it.
 *
 * Claude is asked to match a shelf coffee only when it is clearly the same
 * one, and still tied a description of some other coffee to Colombia El
 * Paraiso — a shared country is a strong pull for a model and no evidence at
 * all, since most shelves hold more than one coffee from the same place. So
 * the match is checked here, against the words themselves: the description,
 * and what the label said (which comes back in English, so a Hebrew label
 * still compares). It stands if one of the words that make the coffee's
 * name its own appears — Paraiso, Guji, Chelbesa — or, for a coffee whose
 * name is only a country, if its roaster and that country both do. A match
 * refused here costs nothing: the brew simply starts on the newest bag, as
 * it would have without the suggester.
 */
function namesTheCoffee(coffee: CoffeeWithBags, given: (string | null | undefined)[]): boolean {
  const heard = new Set(given.flatMap((part) => words(part ?? '')))
  const name = words(coffee.name)
  const own = name.filter((word) => !GENERIC.has(word))
  if (own.some((word) => heard.has(word))) return true
  const roaster = words(coffee.roaster ?? '')
  return (
    own.length === 0 &&
    roaster.length > 0 &&
    roaster.every((word) => heard.has(word)) &&
    name.some((word) => heard.has(word))
  )
}

/** Lower case, accents off, split on anything that is not a letter or digit. */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3)
}

/**
 * Words in a coffee's name that say nothing about which coffee it is: where
 * coffee grows, and the words every bag uses. "El" and "La" are already gone
 * at three letters.
 */
const GENERIC = new Set([
  ...'ethiopia ethiopian kenya kenyan colombia colombian brazil brazilian guatemala guatemalan costa rica rican rwanda rwandan burundi uganda ugandan honduras panama peru peruvian mexico mexican yemen indonesia sumatra java bolivia ecuador salvador nicaragua tanzania india china papua guinea congo malawi zambia hawaii jamaica vietnam thailand myanmar laos philippines nepal timor'.split(' '),
  ...'coffee coffees roast roasters roastery single origin estate farm finca lot blend espresso filter decaf washed natural honey anaerobic light medium dark house the and'.split(' '),
])

/**
 * Why there is no recipe, in words that say what to do about it.
 *
 * The function refuses rather than inventing a coffee when it has nothing
 * real to go on — a greeting typed into the box, a photo of the cup instead
 * of the bag, a label too far away to read — and says which. Each gets its
 * own line here, because "try again" is no help when trying again with the
 * same photo will get the same answer.
 */
function messageFor(
  { error, reason }: { error?: string; reason?: string },
  source: 'photo' | 'coffee' | 'text',
): string {
  // `unreadable` with no reason is how the function said it before it gave
  // one; it means the same refusal.
  if (error === 'unusable' || error === 'unreadable') {
    switch (reason) {
      case 'unrelated':
        return 'That does not say anything about a coffee. Try its origin, roast or tasting notes — or the kind of cup you want.'
      case 'not_coffee':
        return 'That photo is not of a coffee bag. Photograph the front of the bag, or screenshot the roaster’s page for it.'
      case 'unreadable':
        return 'Not enough of the label can be read to design a recipe. Get closer to the front of the bag, or describe the coffee instead.'
      default:
        return source === 'coffee'
          ? 'Not enough is saved about that coffee to design from. Add a few words about it — origin, roast or tasting notes.'
          : source === 'photo'
            ? 'Not enough to go on from that photo. Add a few words about the coffee, or photograph the front of the bag.'
            : 'Not enough to go on. Say what the coffee is — origin, roast, process or tasting notes — or the kind of cup you want.'
    }
  }
  switch (error) {
    case 'limit':
      return LIMIT_MESSAGE
    case 'not_configured':
      return 'Suggestions are not set up yet.'
    default:
      return 'Could not reach Claude. Try again in a moment.'
  }
}

/**
 * The find as the sheet may show it. The link has to be a web page: it is
 * checked against the searches on the server, and checked again here for
 * being http(s), since it becomes an href.
 */
function onlineOf(raw: unknown): Suggestion['online'] {
  if (!raw || typeof raw !== 'object') return null
  const { summary, source } = raw as Record<string, unknown>
  if (typeof summary !== 'string' || !summary.trim()) return null
  let link = ''
  if (typeof source === 'string') {
    try {
      const url = new URL(source)
      if (url.protocol === 'https:' || url.protocol === 'http:') link = url.href
    } catch {
      // Not a URL: the find is still worth showing, without a link.
    }
  }
  return { summary: summary.trim().slice(0, 300), source: link }
}

/** A label with nothing on it is no label; the offer to add it would be empty. */
function labelOrNull(raw: object): LabelFields | null {
  const label = cleanLabel(raw as Record<string, unknown>)
  return label.name ? label : null
}

const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/**
 * The tab's setup a suggestion describes, laid over the method's defaults
 * like a saved recipe is (see `setupFromRecipe`), with every figure held to
 * what the tab could have been set to by hand.
 */
export function toSetup(method: MethodId, raw: Record<string, unknown>): BrewSetup {
  const def = METHODS[method]
  const base = setupForMethod(method)
  const espresso = method === 'espresso'

  const doseG = clamp(round((num(raw.dose_g) ?? def.defaultDoseG) * 2, 0) / 2, 3, 80)
  const ratio = clamp(round(num(raw.ratio) ?? def.defaultRatio, 1), espresso ? 1 : 5, espresso ? 5 : 25)
  const targetS = clamp(Math.round(num(raw.target_s) ?? def.defaultTargetS), 10, 1800)
  const temp = num(raw.temp_c)
  const iced = def.supportsIce && raw.iced === true
  const icePct = iced
    ? clamp(Math.round(num(raw.ice_pct) ?? DEFAULT_ICE_PCT), MIN_ICE_PCT, MAX_ICE_PCT)
    : DEFAULT_ICE_PCT

  const setup: BrewSetup = {
    ...base,
    doseG,
    ratio,
    targetS,
    useTarget: true,
    tempC: temp === null ? null : clamp(Math.round(temp), 70, 100),
    // A setting, not a sentence. The tool asks for the setting alone, but
    // one explanation that slipped into the field would read as nonsense cut
    // off in the grind box, so anything that long is left for the person.
    grind: typeof raw.grind === 'string' && raw.grind.trim().length <= 16 ? raw.grind.trim() : '',
    iced,
    icePct,
    recipeId: null,
  }

  const brewWater = iceSplit(targetWaterG(doseG, ratio), iced, icePct).brewWaterG
  const stages =
    method === 'pourover'
      ? pourStages(raw, targetS, brewWater)
      : def.stages.length > 0
        ? immersionStages(raw, method, targetS)
        : null
  if (stages) {
    setup.useStages = true
    setup.timedStages = stages.timed
    setup.stages = stages.stages
  }
  return setup
}

/**
 * A suggested pour-over plan, or null for a one-go brew or one that does not
 * add up. The weights have to climb by at least the smallest step the bar
 * allows; the times, if they are usable, have to climb the same way and end
 * before the target. Weights that add up with times that do not still make a
 * plan — one poured by the scale, the way many people pour anyway.
 */
function pourStages(raw: Record<string, unknown>, targetS: number, brewWater: number) {
  if (!Array.isArray(raw.pours)) return null
  const pours = raw.pours
    .map((pour) => ({ atS: num(pour?.at_s), waterG: num(pour?.water_g), how: stepHow(pour?.how) }))
    .filter((pour): pour is { atS: number | null; waterG: number; how: string | undefined } => pour.waterG !== null)
  const range = METHODS.pourover.pourRange!
  if (pours.length < range.min || pours.length > range.max || pours.length !== raw.pours.length) {
    return null
  }

  // Shares of the last pour's weight rather than of the brew water: Claude's
  // total and the tab's can differ by a gram or two of rounding, and the last
  // pour has to land exactly on the full weight either way.
  const total = pours[pours.length - 1].waterG
  let previous = 0
  for (const pour of pours) {
    if (pour.waterG - previous < (MIN_STAGE_G * total) / Math.max(brewWater, 1)) return null
    previous = pour.waterG
  }

  let timed = pours[0].atS === 0
  let last = 0
  pours.forEach((pour, i) => {
    if (i === 0) return
    if (pour.atS === null || pour.atS < last + MIN_STAGE_S) timed = false
    else last = pour.atS
  })
  if (last > targetS - 2 * MIN_STAGE_S) timed = false

  // Untimed, the plan still needs times on it for the day the switch is
  // turned on: spread over the first three quarters of the target, the
  // drawdown after.
  const span = targetS * 0.75
  const starts = timed
    ? pours.map((pour) => pour.atS as number)
    : pours.map((_, i) => Math.round((span * i) / pours.length))
  const lastStart = starts[starts.length - 1]
  const drawdown = clamp(
    Math.round(timed ? (num(raw.drawdown_at_s) ?? lastStart + 30) : span),
    lastStart + MIN_STAGE_S,
    targetS - MIN_STAGE_S,
  )

  return {
    timed,
    stages: pourPlan(
      pours.map((pour, i) => ({ atS: starts[i], waterPct: pour.waterG / total, how: pour.how })),
      drawdown,
      stepHow(raw.drawdown_how),
    ),
  }
}

/**
 * A step's "how" fit to sit under the stage's name, or nothing. The tool asks
 * for forty characters with no full stop; this keeps a longer one from
 * pushing the running screen past one page (v1.20.1 made it fit), and drops
 * the stop either way, since the readout and the overview each punctuate it
 * their own way. A sentence that runs well past the limit is not cut, which
 * would leave half an instruction, but left out.
 */
function stepHow(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim().replace(/\s+/g, ' ').replace(/[.。]+$/, '')
  return text && text.length <= 56 ? text : undefined
}

/** The method's own stages at the suggested times, or null if they do not fit. */
function immersionStages(raw: Record<string, unknown>, method: MethodId, targetS: number) {
  const own = METHODS[method].stages
  if (!Array.isArray(raw.stage_starts) || raw.stage_starts.length !== own.length) return null
  const starts = raw.stage_starts.map(num)
  if (starts[0] !== 0) return null
  for (let i = 1; i < starts.length; i += 1) {
    const at = starts[i]
    if (at === null || at < (starts[i - 1] as number) + MIN_STAGE_S) return null
  }
  if ((starts[starts.length - 1] as number) > targetS - MIN_STAGE_S) return null
  return {
    timed: true,
    stages: own.map((stage, i) => ({ ...stage, atS: Math.round(starts[i] as number) })),
  }
}
