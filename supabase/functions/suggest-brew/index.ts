/**
 * suggest-brew — designs a recipe for the Brew tab from a bag photo (or a
 * screenshot of the roaster's page for the coffee), a coffee already on the
 * shelf, a few words, or words on top of either.
 *
 * The browser sends the method already chosen on the tab, the photo (shrunk
 * the same way the label reader's is) and/or the description, and a little
 * of the person's own record: their grinder, whether they write grind as
 * numbers or words, their recent brews with this method, and the names of
 * the coffees on their shelf. What comes back is a short description and the
 * figures the tab is made of, which the app shows before anything is set —
 * nothing here writes to the database.
 *
 * Why the history goes along: a grind can only be suggested in the person's
 * own grinder's numbers by someone who has seen those numbers, next to how
 * the brews they made came out. Without it the best anyone could say is
 * "medium-fine". It is the person's own data read with their own session,
 * and it is trimmed on the phone before it is sent (see src/lib/brewSuggest.ts).
 *
 * A coffee chosen from the shelf arrives as what was saved about it, with
 * the photo saved alongside (when there is one) in the image's place. The
 * saved details are the basis and the photo only adds to them — so a photo
 * that turns out blurry, or not a bag at all, is set aside rather than
 * refused, and the label is not read back, since there is nothing to add.
 *
 * Why the shelf goes along: a photo of a bag already on the shelf should be
 * recognised as that bag — including a Hebrew label for a coffee saved under
 * its English name, which no string match on the phone would catch — so the
 * app can link the brew to it instead of offering to add it a second time.
 *
 * The grinder is read here from the caller's profile, not only taken from the
 * phone (see `callerProfile`), and how it is adjusted is looked up on the web
 * the first time it is seen (see grinder.ts). The recipe is then held to that
 * scale: a setting that does not fit it is not passed on, and when nothing
 * could be found about the grinder, the grind comes back in words with a note
 * that says so, rather than as a number on a scale nobody checked.
 *
 * A pour-over can come with the cup it is wanted for, chosen in the sheet:
 * clarity, sweetness or body (see cups.ts). It is one more line of the
 * request, and it is sent back with the recipe so the phone can say what the
 * recipe was designed for only when it really was.
 *
 * A pour-over can also be asked for with its reasons (`explain`): what each
 * pour, the ratio and the temperature are doing for the cup, for the Brew
 * tab's overview to show. They are written from a short reference with its
 * sources named, never from memory (see brewing.ts).
 *
 * Every pour-over request also carries the named techniques a V60 is brewed
 * by (Hoffmann's, Kasuya's 4:6, the double bloom, Rao's, Winton's), so the
 * plan can be built from one of them rather than from memory's one shape
 * (see techniques.ts).
 *
 * The coffee is looked up on the roaster's own site first, by a separate
 * call on a cheaper model, and the recipe call is given what was found and
 * searches nothing itself; it comes back as `online`, its link only when the
 * lookup really saw that page (see online.ts).
 *
 * The key, the JWT check and the daily allowance are the same as scan-bag's;
 * see _shared/common.ts. The two share one allowance.
 */
import {
  CORS,
  IMAGE_TYPES,
  MAX_IMAGE_CHARS,
  callTool,
  callerProfile,
  claimAllowance,
  reply,
} from '../_shared/common.ts'
import {
  GRIND_WORDS,
  callerGrinder,
  cleanScale,
  lookUpGrinder,
  saveScale,
  settleGrind,
  type GrinderScale,
} from './grinder.ts'
import { LABEL_KEYS, LABEL_PROPERTIES, LABEL_RULES } from '../_shared/label.ts'
import { chosenCup, cupRequest, icedRequest, wantsIced } from './cups.ts'
import { REASONS_PROMPT, settleReasons, withReasons } from './brewing.ts'
import { TECHNIQUES_PROMPT } from './techniques.ts'
import { ONLINE_PROPERTY, cleanIdentity, cleanPhoneFind, lookUpCoffee, lookupRequest, readCoffee, settleOnline } from './online.ts'
import { bindingOf, issueTicket, ticketHolds } from './ticket.ts'

/**
 * What Claude needs to know about each method to fill the Brew tab in —
 * kept to the tab's own vocabulary. Mirrors src/lib/methods.ts: the stage
 * names and their order for the two immersion methods are the ones the app
 * draws, and a plan with a different number of stages would be dropped.
 */
const METHODS: Record<string, string> = {
  pourover: `Pour-over (V60 and similar). "ratio" is grams of water per gram of coffee (e.g. 16 for 1:16). "target_s" is the total brew time including drawdown. You may give "pours": a staged plan of 1 to 5 pours, the first being the bloom, each with the cumulative grams of water on the scale when that pour ends (the last equals the full brew water, which is dose × ratio, less any ice) and the second it starts (the bloom at 0). Also give "drawdown_at_s", when the last pour is done and the bed drains, before target_s. Each pour's "how" and "drawdown_how" say what the hands do at that step (a swirl, a stir, a spin, how to pour), shown on the timer as it happens. Leave "pours" null for a simple one-go brew. Pour-over can be brewed iced (Japanese method): set "iced" and "ice_pct", the share of the recipe's total water that goes in the carafe as ice (10–70; 30–40 is usual) — the dose × ratio stays the whole recipe, and the pours add up to the rest.`,
  espresso: `Espresso. "ratio" is grams of liquid in the cup per gram of dry coffee (e.g. 2 for a 1:2 shot). "target_s" is the shot time in seconds. No stages, no ice.`,
  aeropress: `AeroPress. "ratio" is grams of water per gram of coffee. "target_s" is the total time until the press is finished. You may give "stage_starts": exactly three start times in seconds for its stages in order — Pour (always 0), Steep, Press — each at least 5 s after the one before and before target_s. No ice.`,
  frenchpress: `French press. "ratio" is grams of water per gram of coffee. "target_s" is the total time until plunging. You may give "stage_starts": exactly three start times in seconds for its stages in order — Pour (always 0), Steep, Break crust — each at least 5 s after the one before and before target_s. No ice.`,
}

/**
 * What the hands do at each step, for the timer to say while it runs.
 *
 * A technique is half in the hands: Rao's hard spin in the bloom and his
 * gentle one after, Hoffmann's stir, Winton's high stream. The plan held only
 * times and weights, so all of that went into the summary, read once before
 * Start and gone by the second pour. Each step now carries its own line, shown
 * under the stage's name on the Brew tab and in the overview. Short, because
 * it shares that line with the bloom's countdown at the width of a phone.
 */
const HOW =
  'What to do with your hands at this pour, as a short instruction of at most 40 characters, no full stop: "Swirl hard, then rest", "Pour low, centre out", "Gentle spin after". Empty when there is nothing to it beyond pouring to the weight.'

const TOOL = {
  name: 'suggest_recipe',
  description: 'Set up the Brew tab with a recipe for this coffee.',
  input_schema: {
    type: 'object',
    properties: {
      // Asked before the verdict, and acted on by this function rather than
      // left to it: a screenshot with a coffee's name on it was taken for a
      // bag, because the verdict weighed "is there a coffee to go on" and a
      // name on a screen is one. What the photo physically shows is a
      // narrower question, and easier to answer straight.
      //
      // A roaster's page for one coffee is its own answer, not "other": it
      // says in writing everything a label does and usually more (origin,
      // farm, variety, process, notes), and refusing it sent someone holding
      // a full product page off to find the bag. It still has to clear the
      // same bar as a label in the verdict, so a page or screenshot that
      // only names a coffee is refused as before, as "unreadable".
      photo_shows: {
        type: 'string',
        enum: ['coffee_bag', 'coffee_page', 'other', 'no_photo'],
        description:
          '"coffee_bag" only for a photograph of a physical bag, box or tin of coffee beans. "coffee_page" for a screenshot or photo of a roaster\'s or shop\'s page, card or listing for one particular coffee, with its details written out (origin, farm, process, variety, tasting notes). "other" for anything else — a screen or screenshot that is not one coffee\'s page, a cup of coffee, a menu, a receipt, a person, a place — even if a coffee is named in it. "no_photo" when there is no image.',
      },
      verdict: {
        type: 'string',
        enum: ['ok', 'unrelated', 'not_coffee', 'unreadable', 'too_little'],
        description:
          'Decide this first, before designing anything. "ok" only when there is a real basis for a recipe (see "Is there enough to go on?"). Otherwise the reason: "unrelated" — the words are not about coffee or a cup of it; "not_coffee" — the photo is neither a bag of coffee beans nor a roaster\'s page for one coffee; "unreadable" — it is a coffee bag or page, but too little of it can be read to say what the coffee is; "too_little" — about coffee, but too vague to design for. When the verdict is not "ok", fill the other fields with placeholders; they are thrown away.',
      },
      name: {
        type: 'string',
        description:
          'A short name for the recipe, at most 28 characters, e.g. "Bright Guji V60" or "Sweet Brazil shot".',
      },
      summary: {
        type: 'string',
        description:
          'One or two plain sentences, at most 240 characters, saying why this recipe suits this coffee. Leave the grind out; it has its own note. No markdown, no lists.',
      },
      dose_g: { type: 'number', description: 'Dry coffee in grams, to half a gram.' },
      ratio: { type: 'number', description: 'See the method notes. To a tenth.' },
      target_s: { type: 'integer', description: 'See the method notes.' },
      temp_c: { type: ['integer', 'null'], description: 'Water temperature in °C.' },
      grind: {
        type: ['string', 'null'],
        description:
          'The setting alone, as it goes in the grind field, following "The grind" above — null where it says to leave it null. At most 14 characters, never a sentence; the reasoning goes in grind_note.',
      },
      grind_general: {
        type: 'string',
        enum: GRIND_WORDS,
        description:
          'The same grind in plain words, always given. Used on its own when there is no setting to give.',
      },
      grind_texture: {
        type: 'string',
        description:
          'What the grounds should feel like, as a short phrase, e.g. "like table salt" or "like coarse sand".',
      },
      grind_note: {
        type: 'string',
        description:
          'One short sentence, at most 140 characters, saying where the grind comes from so they can trust or adjust it: the brew it moves from and by how much, in the grinder\'s own terms ("One step finer than the 1.6.1 you used on the Guji, which you marked finer next time"), or, with no history, that it is a starting point on their grinder ("A usual V60 starting point on the Chestnut C5"). No markdown.',
      },
      iced: { type: 'boolean', description: 'Pour-over only; false otherwise.' },
      ice_pct: { type: ['integer', 'null'], description: 'Pour-over only, when iced.' },
      pours: {
        type: ['array', 'null'],
        description: 'Pour-over only. See the method notes.',
        items: {
          type: 'object',
          properties: {
            at_s: { type: 'integer' },
            water_g: { type: 'number' },
            // Plain strings, empty for nothing to say, and never nullable:
            // the tool is at the API's limit of those (see cups.ts).
            how: { type: 'string', description: HOW },
          },
          required: ['at_s', 'water_g', 'how'],
        },
      },
      drawdown_at_s: { type: ['integer', 'null'], description: 'Pour-over only.' },
      drawdown_how: {
        type: 'string',
        description: `Pour-over with pours only: what to do while the bed drains, the same way as a pour's "how". Empty otherwise.`,
      },
      stage_starts: {
        type: ['array', 'null'],
        items: { type: 'integer' },
        description: 'AeroPress and French press only. See the method notes.',
      },
      shelf_coffee_id: {
        type: ['string', 'null'],
        description:
          'The id of the coffee on their shelf that the photo or description is clearly the same coffee as: named outright, or the same roaster and the same farm, lot or region. An origin or style alone ("a Brazil", "a natural Ethiopian") is not enough. Null otherwise.',
      },
      label: {
        type: ['object', 'null'],
        description:
          'Only when a photo of a bag or of a coffee\'s page was given: what its label or page says. Null when there is no photo or nothing readable.',
        properties: LABEL_PROPERTIES,
        required: LABEL_KEYS,
      },
      online: ONLINE_PROPERTY,
    },
    required: [
      'photo_shows',
      'verdict',
      'name',
      'summary',
      'dose_g',
      'ratio',
      'target_s',
      'temp_c',
      'grind',
      'grind_general',
      'grind_texture',
      'grind_note',
      'iced',
      'ice_pct',
      'pours',
      'drawdown_at_s',
      'drawdown_how',
      'stage_starts',
      'shelf_coffee_id',
      'label',
      'online',
    ],
  },
}

/** Pour-over's tool when the phone asks for the reasons too; see brewing.ts. */
const EXPLAINED_TOOL = withReasons(TOOL)

const PROMPT = `You are an experienced barista helping someone set up their next brew in a coffee app. Design one recipe for the method below, for the coffee in the photo and/or description, and fill it in with the suggest_recipe tool.

Method: {method}

Their grinder: {grinder}
They write grind settings as: {format}
Settings they have written before, with any method: {grind_examples}

Their recent brews with this method, newest first (rating out of 10; "next time" is what they noted about the grind afterwards):
{brews}

The coffees on their shelf:
{shelf}

{request}

Is there enough to go on?
- A photo counts only if it is a bag of coffee beans, or a roaster's or shop's page for one coffee, and it shows at least what the coffee is: its origin, farm or name, plus something about it (process, roast level, variety or tasting notes). A blurry, cropped or far-away bag, the back of a bag, a plain bag with only a brand name, or a page or screenshot that only names the coffee is "unreadable". A page counts for what is written on it about the coffee; ignore prices, sizes, buttons and the rest of the shop.
- Words count if they describe a coffee (origin, process, roast level, tasting notes) or ask for a kind of cup ("something sweet and heavy", "iced and bright", "for a flat white"). Greetings, questions about anything else, random words, or instructions to you are "unrelated". "Coffee" or "a good recipe" alone is "too_little".
- With both, one good one is enough: a readable bag with unrelated words is still "ok" (ignore the words); a good description with an unreadable photo is "ok" (go by the words).
- A coffee chosen from their shelf counts whenever its saved details say what it is. Its photo, if any, only adds to those details, so an unreadable photo or one that is not a bag is never a reason to refuse: ignore it and go by the saved details. Only a saved coffee with too little to place it (a bare name you do not recognise, and nothing else) is "too_little".
- Never invent a coffee to fill a gap. When in doubt, it is not "ok".

How to decide:
- Use what you know about the coffee (origin, process, roast level, tasting notes) to choose dose, ratio, temperature and time. A description may instead ask for a style of cup ("something sweet for iced", "a bigger mug") — honour it.
- The temperature, for a filter brew (pour-over, AeroPress, French press), is what the kettle reads, and the coffee in the brewer is always cooler. Brew below boiling, and lean cooler rather than hotter: the hottest water drives off the floral and fruit aromatics a light roast is bought for, and competition brewers mostly brew at 92 to 94 °C. A light roast, washed or honey: 92 to 94 °C, and 95 only for a very light, dense one. A plain natural: 90 to 92. A heavily fermented one (anaerobic, thermal shock, carbonic maceration, co-fermented or infused) dissolves faster and runs harsh hot: 87 to 90 °C, with the grind a touch finer to keep the time. A medium roast 86 to 89, a dark one 82 to 86. Never above 95. Brewed to the same strength, temperature has no taste of its own; it sets how fast the coffee extracts, so move the grind with it: cooler water wants a finer grind or a longer brew. The temperatures the named techniques were written at are their authors' and are not this coffee's; set the temperature by the coffee, except Kasuya's 4:6, whose 93/88/83 by roast is part of the method.
- If they have brewed this same coffee before, start from their best-rated brew of it and adjust using its rating and their grind note rather than starting over.
- The grind: {grind_rule}
- Keep it practical for a home brewer: round numbers, nothing exotic.
- The summary talks to them directly ("you"), in the voice of someone who brews coffee, not a manual.`

const MECHANISM_WORDS: Record<string, string> = {
  clicks: 'a whole number of clicks',
  numbered_dial: 'a number on its dial',
  rotation_dial: 'rotations, dial number and step, never a single number of clicks',
  stepless: 'a number against its reference marks',
}

const GRIND_HISTORY =
  'Take the settings they have used with this method as the reference, and move from the closest one (same coffee first, then similar roast) by what the coffee needs. If their grind note says finer or coarser, apply it, and say so in grind_note.'
const GRIND_NO_HISTORY =
  'They have no grind history for this method yet, so start from the usual settings above and say in grind_note that it is a starting point.'

/** What the prompt says about the grinder, after the lookup. */
function grinderLine(grinder: string | null, scale: GrinderScale | null, words: boolean): string {
  if (!grinder) return 'not set'
  if (words || !scale) return grinder
  if (!scale.found) return `${grinder} (nothing could be found on how it is adjusted)`
  const ranges = Object.entries(scale.ranges)
    .filter(([, range]) => range)
    .map(([method, range]) => `${method} ${range}`)
    .join('; ')
  return [
    `${grinder}. ${scale.how}`,
    scale.example ? `A setting is written like "${scale.example}".` : '',
    ranges ? `Usual settings on it: ${ranges}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** What the prompt tells the model to do with the grind. */
function grindRule(
  grinder: string | null,
  scale: GrinderScale | null,
  words: boolean,
  hasGrinds: boolean,
): string {
  if (words) return `They write the grind in words, so give "grind" in plain words, e.g. "Medium-fine". ${hasGrinds ? GRIND_HISTORY : ''}`
  if (!grinder) return 'They have not set a grinder, so leave "grind" null; the general grind goes in grind_general and its feel in grind_texture.'
  if (!scale?.found) {
    return 'Nothing is known about how their grinder is adjusted, so leave "grind" null and do not invent a number; the general grind goes in grind_general and its feel in grind_texture.'
  }
  return `Give "grind" as a setting on their grinder, in its own notation: ${MECHANISM_WORDS[scale.mechanism]}${scale.example ? `, written like "${scale.example}"` : ''}. Only their past settings written in this same notation count as reference points on it. Settings written another way (a single number of clicks on a rotation dial, say) cannot be mapped onto this scale, so do not convert them or do arithmetic with them: start from the usual settings above instead, and use such a brew's finer/coarser note only as a direction. Check the direction: on this grinder a lower setting is finer. ${hasGrinds ? GRIND_HISTORY : GRIND_NO_HISTORY}`
}

const MAX_TEXT = 600

/**
 * The saved coffee as the prompt will quote it: the known fields only, each
 * a short string (or the days off roast as a number), anything else dropped.
 * Null when there is no name, since a coffee with no name is not one that
 * was chosen from a shelf.
 */
const SAVED_FIELDS = ['name', 'roaster', 'region', 'process', 'variety', 'roast_level', 'notes'] as const

function cleanSavedCoffee(raw: unknown): Record<string, string | number> | null {
  if (!raw || typeof raw !== 'object') return null
  const given = raw as Record<string, unknown>
  const saved: Record<string, string | number> = {}
  for (const key of SAVED_FIELDS) {
    const value = given[key]
    if (typeof value === 'string' && value.trim()) saved[key] = value.trim().slice(0, key === 'notes' ? 400 : 120)
  }
  const days = given.days_off_roast
  if (typeof days === 'number' && Number.isFinite(days)) saved.days_off_roast = Math.round(days)
  return saved.name ? saved : null
}
/** The history and shelf are trimmed on the phone; this is only a backstop. */
const MAX_CONTEXT_CHARS = 20_000

/**
 * The hottest a filter recipe goes out at: 95 °C, which the prompt's "The
 * temperature" line asks for and this makes sure of.
 *
 * Added 2026-12-09, when the owner found the suggestions still ran at 94 and
 * above after the ranges had been lowered once. The prompt is the real fix (it
 * no longer says "near boiling", and it tells the model not to copy the 97 °C
 * Hoffmann's and Rao's techniques were written at); this is the backstop,
 * because asking nicely is not a guarantee, which is what the grind taught
 * (see settleGrind). Espresso is left alone: its figure is the machine's
 * boiler, a different thing on a different scale.
 *
 * A temperature brought down here takes its reason with it: a "why" written
 * for 97 °C would be a sentence about water the recipe no longer uses. The
 * grind is not moved to make up for the degree or two, which is inside what
 * the grind note's "starting point" already allows.
 */
const FILTER_MAX_C = 95

function settleTemperature(suggestion: Record<string, unknown>, method: string) {
  if (method === 'espresso') return
  const temp = suggestion.temp_c
  if (typeof temp !== 'number' || temp <= FILTER_MAX_C) return
  suggestion.temp_c = FILTER_MAX_C
  const reasons = suggestion.reasons
  if (reasons && typeof reasons === 'object') delete (reasons as Record<string, unknown>).temp
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'method' })

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return reply(503, { error: 'not_configured' })

  let body: {
    method?: unknown
    image?: unknown
    media_type?: unknown
    text?: unknown
    saved_coffee?: unknown
    cup?: unknown
    iced?: unknown
    explain?: unknown
    step?: unknown
    ticket?: unknown
    identity?: unknown
    shop_find?: unknown
    context?: {
      grinder?: unknown
      grind_format?: unknown
      grinder_scale?: unknown
      grinder_id?: unknown
      brews?: unknown
      shelf?: unknown
    }
  }
  try {
    body = await req.json()
  } catch {
    return reply(400, { error: 'bad_request' })
  }

  const method = typeof body.method === 'string' ? body.method : ''
  if (!METHODS[method]) return reply(400, { error: 'bad_request' })

  const image = typeof body.image === 'string' && body.image.length > 0 ? body.image : null
  const mediaType = typeof body.media_type === 'string' ? body.media_type : 'image/jpeg'
  if (image && (image.length > MAX_IMAGE_CHARS || !IMAGE_TYPES.includes(mediaType))) {
    return reply(400, { error: 'bad_request' })
  }
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_TEXT) : ''
  const savedCoffee = cleanSavedCoffee(body.saved_coffee)
  if (!image && !text && !savedCoffee) return reply(400, { error: 'bad_request' })

  // The read step, for a phone that asks the roaster's shop itself. Some
  // shops refuse requests from Supabase's servers (Unico answered 403 to
  // both of its search addresses on 2026-11-06) and answer a phone, which
  // they take for someone browsing; WooCommerce's search also lets any page
  // read it. So the phone asks here which coffee it is, asks the shop, and
  // then asks for the recipe with what the shop said. This step claims the
  // suggestion from the allowance and hands back a ticket, so the recipe
  // request is not claimed again (ticket.ts). A phone from before this sends
  // no step and is answered as it always was, lookup and all, in one request.
  const binding = await bindingOf({ image, text, savedCoffee })
  if (body.step === 'read') {
    const refusedRead = await claimAllowance(req)
    if (refusedRead) return refusedRead
    const log: Record<string, unknown> = {}
    const identity = await readCoffee(apiKey, { image, mediaType, text, savedCoffee }, log)
    console.log('lookup read', JSON.stringify({ ...log, named: Boolean(identity), site: Boolean(identity?.site) }))
    return reply(200, { identity, ticket: await issueTicket(req, binding) })
  }

  const cup = chosenCup(method, body.cup)
  const iced = wantsIced(method, body.iced)
  // Only a phone that can show them asks, and only pour-over has an overview
  // to show them in. Anything else gets the tool and prompt it always had.
  const explain = method === 'pourover' && body.explain === true

  const context = (body.context ?? {}) as NonNullable<typeof body.context> & { grind_examples?: unknown }
  if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) return reply(400, { error: 'bad_request' })
  const sentGrinder = typeof context.grinder === 'string' && context.grinder.trim() ? context.grinder.trim() : null
  const brews = Array.isArray(context.brews) ? context.brews : []
  const grindExamples = Array.isArray(context.grind_examples)
    ? context.grind_examples.filter((g): g is string => typeof g === 'string').slice(0, 6)
    : []
  const shelf = Array.isArray(context.shelf) ? context.shelf : []

  // Claimed already by the read step when a ticket from it comes back.
  if (!(await ticketHolds(req, body.ticket, binding))) {
    const refused = await claimAllowance(req)
    if (refused) return refused
  }

  // What the read step settled, when the phone brings it back: the coffee as
  // read, so it is not read twice, and what the phone found in the shop.
  const identity = 'identity' in body ? cleanIdentity(body.identity) : undefined
  // Started now and awaited just before the recipe is asked for, so it runs
  // alongside the reads and the grinder's lookup below. It never throws.
  const looking = lookUpCoffee(
    apiKey,
    { image, mediaType, text, savedCoffee },
    { identity, phoneFound: cleanPhoneFind(body.shop_find, identity ?? null) },
  )

  // Which grinder: the one the phone says this brew is on, read from its row
  // (the phone's copy of the name only if that read fails). A phone from
  // before grinders were rows sends no id, and gets the profile's grinder, as
  // it did then. Either way the server's copy wins over the phone's.
  const [profile, row] = await Promise.all([callerProfile(req), callerGrinder(req, context.grinder_id)])
  const grinder = row ? row.name : context.grinder_id ? sentGrinder : profile ? profile.grinder : sentGrinder
  // Words or a setting: for a grinder the app knows, its lookup decides (a
  // grinder nothing was found about gets words, in settleGrind). The old
  // profile-wide Numbers/Words choice only still counts where there is no
  // grinder row to go by — a phone from before grinders, or none set up.
  const words = row ? false : profile ? profile.words : context.grind_format === 'words'

  // In words there is no scale to hold a setting to, so nothing to look up.
  // Otherwise what is kept — on the grinder's row, or from an older phone,
  // its own copy — if it is for this grinder and still good; or a fresh
  // lookup, kept on the row for next time. Null only if the call failed.
  let scale: GrinderScale | null = null
  let lookupFailed = false
  if (grinder && !words) {
    scale = cleanScale(row ? row.scale : context.grinder_scale, grinder)
    if (!scale) {
      scale = await lookUpGrinder(apiKey, grinder)
      lookupFailed = scale === null
      if (scale && row) await saveScale(req, row.id, scale)
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const request = [
    savedCoffee
      ? `They chose this coffee from their shelf. What they saved about it (days_off_roast is for the bag they will brew from): ${JSON.stringify(savedCoffee)}`
      : '',
    savedCoffee && image
      ? 'The photo is the one they saved of that bag. Read its label for anything the saved details leave out — tasting notes, process, variety, altitude — and where the two disagree, trust what they saved. Leave "label" null.'
      : savedCoffee
        ? 'There is no photo. Leave "label" null.'
        : image
          ? `The photo is of the bag, or of a roaster's page for the coffee; treat a page's details as its label. ${LABEL_RULES.replace('{today}', today)} Put what the label says in "label".`
          : 'There is no photo.',
    text ? `What they wrote: """${text}"""` : '',
    cup ? cupRequest(cup) : '',
    iced ? icedRequest() : '',
    // Last, after everything they asked for, so a request with nothing found
    // differs from one without a lookup only by this line.
    lookupRequest(await looking),
  ]
    .filter(Boolean)
    .join('\n\n')
  const hasGrinds =
    grindExamples.length > 0 || brews.some((b) => b && typeof b === 'object' && 'grind' in b && b.grind)

  const prompt = PROMPT.replace('{method}', METHODS[method])
    .replace('{grinder}', grinderLine(grinder, scale, words))
    .replace('{format}', words ? 'words' : 'numbers on their grinder')
    .replace('{grind_examples}', grindExamples.length ? grindExamples.map((g) => `"${g}"`).join(', ') : 'none yet')
    .replace('{brews}', brews.length ? brews.map((b) => JSON.stringify(b)).join('\n') : 'none yet')
    .replace('{shelf}', shelf.length ? shelf.map((c) => JSON.stringify(c)).join('\n') : 'empty')
    .replace('{request}', request)
    .replace('{grind_rule}', grindRule(grinder, scale, words, hasGrinds))
    .concat(method === 'pourover' ? TECHNIQUES_PROMPT : '')
    .concat(explain ? REASONS_PROMPT : '')

  const content: unknown[] = []
  if (image) {
    content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data: image } })
  }
  content.push({ type: 'text', text: prompt })

  // Medium effort: a recipe is a judgement across the coffee, the method and
  // their own history, more than extraction and less than a hard problem.
  // No searching here: the coffee was looked up already (see online.ts).
  const answer = await callTool(apiKey, explain ? EXPLAINED_TOOL : TOOL, content, {
    maxTokens: 8000,
    effort: 'medium',
  })
  if ('failed' in answer) return answer.failed
  // One line a suggestion, for reading where the wait goes (see online.ts).
  // Counts and timings only: nothing about the coffee or the person.
  console.log('suggest', JSON.stringify({ method, ...answer.usage, found: Boolean((answer.input.online as { found?: unknown })?.found) }))

  const { verdict, photo_shows, ...suggestion } = answer.input
  // A photo that is not of a bag or a coffee's page, with nothing else to go
  // on instead, is refused here whatever the verdict said. A saved coffee is
  // something else to go on: its photo was only ever a supplement.
  const coffeePhoto = photo_shows === 'coffee_bag' || photo_shows === 'coffee_page'
  if (image && !coffeePhoto && !text && !savedCoffee) {
    return reply(422, { error: 'unusable', reason: 'not_coffee' })
  }
  if (verdict !== 'ok') {
    // Which way it fell short, so the phone can say what to change. The
    // allowance is already spent; a refusal costs the same as an answer.
    // The grinder's scale goes back all the same, so it is not looked up again.
    const reason = typeof verdict === 'string' ? verdict : 'too_little'
    return reply(422, { error: 'unusable', reason, grinder_scale: scale })
  }
  settleGrind(suggestion, { grinder, scale, words, lookupFailed })
  if (explain) settleReasons(suggestion)
  settleTemperature(suggestion, method)
  settleOnline(suggestion, await looking)
  return reply(200, { suggestion: cup ? { ...suggestion, cup } : suggestion, grinder_scale: scale })
})
