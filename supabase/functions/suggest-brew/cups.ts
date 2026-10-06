/**
 * One coffee, more than one cup: where a pour-over is taken.
 *
 * A recipe is a decision about the cup as much as about the coffee. The same
 * beans brew clean and bright, or round and sweet, or heavy, and which of
 * those is right is the drinker's to say. The suggester used to pick one and
 * call it the recipe. Now, when nothing was said about the cup (a bag was
 * photographed, a coffee picked from the shelf, the coffee described and no
 * more), it designs the one that suits the coffee best and the others beside
 * it, and the phone offers the choice.
 *
 * When they did say ("something sweet and heavy") there is one recipe, as
 * there always was. A clean, bright alternative offered to someone who asked
 * for heavy is not a choice, it is not listening.
 *
 * Pour-over only. It is the method where the cup is steered by hand, pour by
 * pour, and the one the owner asked for. The other methods' tool does not
 * have these fields at all, so nothing about their answers changed.
 *
 * ## Whether they said is asked, then acted on here
 *
 * `cup_asked` is a narrow question put before the recipe, the same way
 * `photo_shows` is put before the verdict, and for the same reason: left to
 * decide "should I offer cups" as part of designing them, a model that was
 * asked for "sweet" answers with the sweet cup and two more. So the question
 * is only what their words say, and `settleCups` does what follows from the
 * answer. It also knows one thing the model does not have to be trusted
 * with: with no words at all, nobody asked for anything.
 *
 * ## Why nothing here is nullable
 *
 * Anthropic's strict tool use lets a request's schemas hold sixteen fields
 * whose type is a union, and a `['string', 'null']` type list is one. The
 * recipe tool was already at sixteen: eight of its own and the label's
 * eight. Nobody here has tried a seventeenth; a schema the API refuses takes
 * the suggester down for everyone until it is redeployed, which is not the
 * way to find out. So another cup says "none" without a null: an empty
 * string for no setting, an empty list for a one-go brew, 0 for no drawdown.
 * The phone and `settleGrind` already read all three as nothing. Every field
 * is required too, since optional ones are counted the same way (24).
 */

/** The three, in the order the phone offers them. */
export const CUPS = ['clarity', 'sweetness', 'body']

/**
 * Asked straight after the verdict, ahead of the recipe: a strict tool is
 * answered in the order its schema is written, and the recipe should be
 * designed by someone who already knows which cup it is for.
 */
export const CUP_QUESTIONS = {
  cup_asked: {
    type: 'boolean',
    description:
      'Whether their own words ask for a kind of cup: how it should taste or feel in the mouth ("something sweet", "bright and clean", "full-bodied", "less acidic", "strong", "tea-like"). False when they wrote nothing, when they only described the coffee (the tasting notes on a bag are the coffee\'s, not a request), and when what they asked for is practical (iced, a bigger mug, a dose, a time).',
  },
  cup: {
    type: 'string',
    enum: CUPS,
    description:
      'Which of the three cups the main recipe goes for; see "Which cup?". When cup_asked is true, the closest to what they asked. It is not shown then.',
  },
}

/**
 * The other cups, each a whole recipe. Built from the main recipe's own
 * fields where the two mean the same thing, so a description is written
 * once; the ones spelled out here are the ones that may not be null.
 */
export function otherCups(recipe: {
  name: unknown
  dose_g: unknown
  ratio: unknown
  target_s: unknown
  grind_general: unknown
  grind_texture: unknown
  grind_note: unknown
  pours: { items: unknown }
}) {
  const properties = {
    cup: {
      type: 'string',
      enum: CUPS,
      description: "Which cup this one is. Never the main recipe's, and each at most once.",
    },
    name: recipe.name,
    summary: {
      type: 'string',
      description:
        'One or two plain sentences, at most 240 characters, on what this cup will be like and what in the recipe gets it there. Leave the grind out; it has its own note. No markdown, no lists.',
    },
    dose_g: recipe.dose_g,
    ratio: recipe.ratio,
    target_s: recipe.target_s,
    temp_c: { type: 'integer', description: 'Water temperature in °C.' },
    grind: {
      type: 'string',
      description:
        'As "grind" in the main recipe, for this cup: the setting alone, at most 14 characters. An empty string where the main recipe\'s is left null.',
    },
    grind_general: recipe.grind_general,
    grind_texture: recipe.grind_texture,
    grind_note: recipe.grind_note,
    pours: {
      type: 'array',
      description: 'As "pours" in the main recipe. An empty list for a simple one-go brew.',
      items: recipe.pours.items,
    },
    drawdown_at_s: {
      type: 'integer',
      description: 'As "drawdown_at_s" in the main recipe. 0 when "pours" is empty.',
    },
  }
  return {
    type: 'array',
    description:
      'The same coffee brewed for the other cups, each a whole recipe; see "Which cup?". An empty list when cup_asked is true.',
    items: { type: 'object', properties, required: Object.keys(properties) },
  }
}

/** What the prompt says about it. Goes on the end, for pour-over only. */
export const CUP_RULES = `

Which cup?
- The same coffee can be taken to different cups, and unless they said which they want, the choice is theirs. The three: "clarity" is clean and bright, the coffee's own flavours easy to tell apart, lighter in the mouth; "sweetness" is rounder and sweeter, the acidity softened; "body" is heavier and fuller, with more intensity.
- Answer "cup_asked" first, from their words alone.
- When it is false: design the main recipe for whichever of the three suits this coffee best, say which in "cup", and give the other two in "other_cups", each a whole recipe with its own name, summary and grind. If the main recipe starts from a brew of theirs, "cup" is the way that brew already leans. They have to taste different: change what moves the cup (the ratio, the grind, the temperature, how the water is divided and how long it takes), not a gram here and a degree there. Name each for its cup. Anything practical they asked for (iced, a bigger mug) holds for every one of them; ice is decided once, in "iced" and "ice_pct", and each one's pours add up to its own water less that ice. Leave a cup out only if it would be a poor cup of this coffee.
- When it is true: design the one recipe they asked for, and leave "other_cups" empty.`

/**
 * The cups as they go to the phone: `cup` and `other_cups` when there is a
 * choice to offer, neither when there is not.
 *
 * No choice when they asked for a cup, when the answer names no cup for the
 * main recipe, or when nothing usable came beside it. A cup named twice, or
 * the main recipe's own cup given again, is dropped: three chips on the phone
 * are three different cups or the chooser is lying. `settle` is the grind's
 * own check (see `settleGrind`), run on each recipe that is kept, so a
 * setting that does not fit the grinder is no more passed on in the second
 * cup than in the first.
 */
export function settleCups(
  suggestion: Record<string, unknown>,
  asked: boolean,
  settle: (recipe: Record<string, unknown>) => void,
) {
  const main = suggestion.cup
  const given = Array.isArray(suggestion.other_cups) ? suggestion.other_cups : []
  delete suggestion.cup
  delete suggestion.other_cups
  if (asked || typeof main !== 'string' || !CUPS.includes(main)) return

  const taken = new Set([main])
  const others: Record<string, unknown>[] = []
  for (const other of given) {
    if (!other || typeof other !== 'object') continue
    const recipe = other as Record<string, unknown>
    if (typeof recipe.cup !== 'string' || !CUPS.includes(recipe.cup) || taken.has(recipe.cup)) continue
    taken.add(recipe.cup)
    settle(recipe)
    others.push(recipe)
  }
  if (others.length === 0) return
  suggestion.cup = main
  suggestion.other_cups = others
}
