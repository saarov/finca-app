/**
 * Why each step of a suggested pour-over is there, and what the answer is
 * allowed to rest on.
 *
 * The Brew tab can go over a pour-over before it is started: every pour, when
 * it comes and how much water it adds. For a recipe Claude designed, each
 * step also says what it is doing for the cup ("a longer bloom, so the rest
 * extracts evenly"). Those sentences are asked for here, and only when the
 * phone asks (`explain`), so a phone from before the overview gets the tool
 * and the prompt it always had.
 *
 * ## Where a reason may come from
 *
 * Asked simply to explain a recipe, a model writes fluent coffee folklore:
 * confident, plausible, and partly wrong. "Hotter water for more sweetness"
 * is the kind of thing it says, and the best study on it found that
 * temperature has no taste of its own once strength and extraction are held
 * still. So the reasons are not left to memory. `REFERENCE` below is what is
 * actually known about each lever, a line per lever, each line naming where
 * it comes from, and a reason has to name the line it rests on (`basis`).
 * One that names none is thrown away by `settleReasons`, whatever it says.
 * That is the same arrangement as `photo_shows`: a narrow question asked
 * beside the answer, and acted on here.
 *
 * Naming a line is not the same as keeping to it, and the first real answers
 * showed where it slips: a coffee called "fresh" with no roast date given,
 * the line about dark roasts applied to a medium one, and a last pour said
 * to "keep the cup smooth and balanced", which is a sentence and not a
 * reason. The rules now name each of those. They are the part of this that
 * only reading real answers can check.
 *
 * Looked up once, by hand, rather than searched on each suggestion (which is
 * how a grinder is found, grinder.ts): what a bloom does is not different
 * from one bag to the next, a search adds seconds to every wait, and a
 * reference that is written down can be read and corrected.
 *
 * ## The sources, and how far each was read
 *
 * - UC Davis Coffee Center, with the Specialty Coffee Association. Frost,
 *   Ristenpart and Guinard, "Effects of brew strength, brew yield, and roast
 *   on the sensory quality of drip brewed coffee", Journal of Food Science
 *   85(8), 2020: the work behind the SCA's sensory brewing control chart.
 *   And Batali, Ristenpart and Guinard, "Brew temperature, at fixed brew
 *   strength and extraction, has little impact on the sensory profile of
 *   drip brew coffee", Scientific Reports, 2020. Both read through the SCA's
 *   and the trade press's summaries of them, not the papers themselves.
 * - James Hoffmann, "The Ultimate V60 Technique", as written up by Hario.
 * - Tetsu Kasuya's 4:6 method, which won the 2016 World Brewers Cup, as
 *   documented by others; not in his own words.
 * - Barista Hustle on blooming, agitation, and grind and contact time. Its
 *   lessons are behind a paywall and were read as far as search shows them.
 * - Scott Rao's V60, from his recipe interview with Hario UK (2022), read in
 *   full: the hard spin in the bloom, the very gentle one after each pour.
 * - Standout Coffee's double bloom (2021), read in full. The page gives the
 *   recipe and not the reason; the line says the reason is the usual one.
 * - Matt Winton, from his interview with Acaia, read in full, and Barista
 *   Hustle's with him as far as search shows it.
 * - Temperature, added 2026-11-19: Barista Hustle's measurement of the
 *   slurry against the kettle, as far as search shows it; Kasuya's 93/88/83
 *   by roast, from Philocoffea (his company) and recipe sites; Perfect Daily
 *   Grind's "Should you brew experimentally processed coffees differently?"
 *   (2022), a barista's practice rather than a study, read as far as search
 *   shows it. The case for brewing fermented coffees cooler rests on that
 *   practice and on the general rule that what dissolves faster needs less;
 *   nobody has run the controlled comparison.
 * - Temperature, lowered 2026-12-09 because the owner still found the
 *   suggestions too hot: CUP-TIMER's "World Brewers Cup Winning Recipes,
 *   Decoded" (2026, 23 champions' recipes; median 93 °C, 13 of 19 between 92
 *   and 94), the 2025 V60 Brewers Cup's rules (a kettle at 90 °C) and Hario's
 *   write-up of its competitors' recipes, and Peng's 2025 recipe as recipe
 *   sites give it (96 °C, then 80 for the last pour). Read in full: Nick
 *   Breheny's "Why I brew with lower water temperatures" (Wonderstate, 2025),
 *   one roaster's own tests rather than a study. The case for cooler is the
 *   aromatics and the bitterness; UC Davis's result that temperature alone
 *   has no taste at matched extraction is why it costs nothing to follow,
 *   provided the grind moves with it. Nothing found argues for brewing a
 *   whole light-roast pour-over in the 80s; the 80s are for finishing pours,
 *   fermented coffees and darker roasts.
 *
 * The named techniques themselves, which the recipe is built from, are in
 * techniques.ts; the lines here are what a reason about one may say.
 *
 * A line added here needs a source of the same kind, and its name added to
 * `SOURCES` in src/lib/brewGuide.ts, which is what the overview credits.
 */

/**
 * The levers, by the name a reason gives for the line it rests on. Kept in
 * step with `SOURCES` in src/lib/brewGuide.ts: a basis the phone does not
 * know is a reason it does not show.
 */
const BASES = ['bloom', 'split', 'pours', 'strength', 'temperature', 'grind', 'drawdown']

const REFERENCE = `What each step does. This is the only ground for a reason; nothing goes in a reason that a line here does not support.
- bloom (Barista Hustle; James Hoffmann's V60 technique; Scott Rao; Standout Coffee): a first pour of two to three times the coffee's weight wets all the grounds and lets the gas left from roasting escape, so the water that follows passes through evenly instead of finding channels. Thirty to forty-five seconds is usual. Fresher and lighter-roasted coffee holds more gas and gains from the longer end; a swirl, or a hard spin as in Scott Rao's method, helps wet everything. A second small pour before the main one, a double bloom (Standout Coffee), is usually explained the same way: more gas out first, so it is for very fresh coffee.
- split (Tetsu Kasuya's 4:6 method): how the first two fifths of the water is divided leans the cup. A smaller first pour brings out sweetness; a larger one, acidity.
- pours (Kasuya's 4:6 method; Barista Hustle on agitation; Matt Winton; Scott Rao): each separate pour stirs the bed and brings fresh water to it, which raises extraction and strength. More, smaller pours make a stronger, heavier cup; fewer, larger ones a lighter, cleaner one. The kettle's stream is agitation in itself, enough for an even extraction with no stirring (Winton's five pours); a low, steady stream is the gentle end of it, and a very gentle spin after a pour only settles the grounds into the cone's ribs (Rao).
- strength (UC Davis Coffee Center for the Specialty Coffee Association, Frost, Ristenpart and Guinard, 2020): the ratio of water to coffee sets the strength, and strength is what tasters notice most. A weaker brew, with more water to the gram, tastes sweeter and more tea-like and floral. A stronger one tastes more bitter, roasted and heavy, and a strong brew that is under-extracted tastes sour and citrus.
- temperature (UC Davis Coffee Center, Batali, Ristenpart and Guinard, 2020; Hoffmann; Barista Hustle; Kasuya's 4:6 method; Perfect Daily Grind; World Brewers Cup recipes; Wonderstate Coffee): temperature has no taste of its own. Brewed to the same strength and extraction, coffee made at 87, 90 and 93 °C could not be told apart. It is a lever on extraction: hotter water extracts more, and faster, which a light roast needs; a darker roast gives up its flavour more easily and can take cooler water, and so, less so, can a medium one (Kasuya brews light at 93 °C, medium at 88 and dark at 83, and never straight off the boil, which he finds makes it bitter). The kettle reads hotter than the coffee gets: with 96 °C in the kettle, the slurry in a V60 stays under 90 (Barista Hustle). A heavily fermented coffee (anaerobic, thermal shock and the like) dissolves more readily, so baristas brew it cooler, around 88 to 92 °C, to keep it from running harsh or boozy (Perfect Daily Grind). "Hotter is better" is not where specialty brewing is now: across 23 World Brewers Cup champions' recipes the middle temperature is 93 °C, most sit between 92 and 94, and the 2025 V60 Brewers Cup gave every competitor a kettle at 90 °C (World Brewers Cup recipes). Several champions brew hot early and cooler late: Winton bloomed at 93 and poured the rest at 88, Peng (2025) poured at 96 and finished at 80, to keep bitterness out of the end of the cup. A roaster who tested it brews light roasts at 90 to 93 and rarely above 94, finding water near boiling drives off the floral and fruit aromatics and adds bitterness, with no loss of extraction once the grind follows (Wonderstate Coffee). Cooler water extracts more slowly, so a finer grind or a longer brew keeps the extraction where it was.
- grind (Barista Hustle on extraction): finer grounds have more surface and slow the water, so more is extracted; coarser grounds, less. Grind and contact time move together.
- drawdown (Barista Hustle on the phases of a percolation brew; Hoffmann): the bed draining is the last of the contact time. A gentle swirl levels the bed so it drains evenly, and a flat bed at the end is the sign that it did; a stir once each way before it frees the grounds stuck to the paper (Hoffmann). Running well past the target means more was extracted than planned; finishing early, less.`

const RULES = `Why each step:
- For every pour, for the drawdown, for the ratio and for the temperature, give "why": one plain sentence, at most 120 characters, on what it does for this cup of this coffee. In "basis", name the line of "What each step does" it rests on.
- Only what those lines support, said for this recipe: why this bloom is the length it is, why the water is divided this way. If no line supports a reason, "basis" is "none" and "why" is empty. Do not reach for one.
- A line supports what it says and no more. One about light or dark roasts says nothing of a medium roast: for a roast it does not name, say what the lever does (hotter water extracts more) without claiming this coffee needs it.
- Nothing about the coffee that was not given. It is "fresh" only if days off roast is given and is under about three weeks; its roast level is the one stated, or left out.
- Nothing is better than something vague. A sentence that would only say a pour "finishes the water", "keeps it balanced" or "keeps it smooth" is not a reason: "basis" is "none".
- Say a reason once. When several pours share one, give it on the first of them and leave the others empty with "basis" "none".
- No figures in it (no grams, seconds or degrees, which are shown beside it), and no sources named. Talk to them directly, as in the summary.`

/** Appended to the prompt when reasons are asked for. */
export const REASONS_PROMPT = `\n\n${REFERENCE}\n\n${RULES}`

const reason = (what: string) => ({
  type: 'object',
  properties: {
    why: { type: 'string', description: `Why ${what}; see "Why each step". Empty when basis is "none".` },
    basis: { type: 'string', enum: [...BASES, 'none'] },
  },
  required: ['why', 'basis'],
})

/**
 * The pour-over tool with the reasons in it: each pour gains its own, and
 * the three that belong to no pour go in one object after the plan.
 *
 * None of it is nullable, for the reason cups.ts gives: the tool is at the
 * API's limit of sixteen fields that may be null, and "nothing to say" is an
 * empty string with `basis: "none"` instead.
 */
export function withReasons<
  T extends {
    input_schema: {
      properties: { pours: { items: { properties: Record<string, unknown>; required: string[] } } }
    }
  },
>(tool: T) {
  const fields = tool.input_schema.properties
  const pour = fields.pours.items
  const each = reason('this pour is the size it is and comes when it does')
  const properties: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    properties[key] =
      key === 'pours'
        ? {
            ...fields.pours,
            items: {
              ...pour,
              properties: { ...pour.properties, ...each.properties },
              required: [...pour.required, ...each.required],
            },
          }
        : value
    // Straight after the plan they explain: a strict tool is answered in the
    // order its schema is written.
    if (key === 'drawdown_at_s') {
      properties.reasons = {
        type: 'object',
        description: 'Why the recipe is set the way it is; see "Why each step".',
        properties: {
          ratio: reason('this ratio'),
          temp: reason('this water temperature'),
          drawdown: reason('the drawdown is as long as it is'),
        },
        required: ['ratio', 'temp', 'drawdown'],
      }
    }
  }
  return {
    ...tool,
    input_schema: { ...tool.input_schema, properties, required: Object.keys(properties) },
  }
}

/** A reason worth passing on: it says something, and it names a line it rests on. */
function kept(raw: unknown): { why: string; basis: string } | null {
  if (!raw || typeof raw !== 'object') return null
  const { why, basis } = raw as Record<string, unknown>
  if (typeof why !== 'string' || typeof basis !== 'string') return null
  const text = why.trim().slice(0, 200)
  return text && BASES.includes(basis) ? { why: text, basis } : null
}

/**
 * The reasons as they go to the phone: each pour keeps its `why` and `basis`
 * only if it has both, and `reasons` holds whichever of the other three do.
 *
 * Decided here because the prompt asking nicely is not a guarantee. A reason
 * with nothing under it is exactly the folklore this file exists to keep out,
 * and one the phone never receives is one it cannot show.
 */
export function settleReasons(suggestion: Record<string, unknown>) {
  if (Array.isArray(suggestion.pours)) {
    for (const pour of suggestion.pours) {
      if (!pour || typeof pour !== 'object') continue
      const step = pour as Record<string, unknown>
      const good = kept(step)
      delete step.why
      delete step.basis
      if (good) Object.assign(step, good)
    }
  }
  const given = (suggestion.reasons && typeof suggestion.reasons === 'object' ? suggestion.reasons : {}) as Record<
    string,
    unknown
  >
  const reasons = Object.fromEntries(
    ['ratio', 'temp', 'drawdown'].flatMap((key) => {
      const good = kept(given[key])
      return good ? [[key, good]] : []
    }),
  )
  delete suggestion.reasons
  if (Object.keys(reasons).length > 0) suggestion.reasons = reasons
}
