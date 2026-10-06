/**
 * Which cup a pour-over is brewed for, when they said so with a tap.
 *
 * A recipe is a decision about the cup as much as about the coffee. The same
 * beans brew clean and bright, or round and sweet, or heavy, and which of
 * those is right is the drinker's to say. They could always say it in words
 * ("something sweet and heavy"); the sheet now also asks, with three chips,
 * and the one chosen arrives here as `cup`. With none chosen nothing is sent
 * and the recipe is designed as it always was, for what suits the coffee.
 *
 * ## Chosen before, not after
 *
 * The first version asked Claude for all three and let the sheet choose
 * between them afterwards. The owner turned it round: three recipes written
 * so that one can be used is two thirds of the wait and of the tokens spent
 * on what is thrown away. Asked first, it is one recipe, and the tool that
 * answers is the one every method already had. That matters more than it
 * sounds: the tool is at the API's limit of sixteen nullable fields (eight
 * of its own, the label's eight), a schema the API refuses takes the
 * suggester down for everyone until it is redeployed, and the three-recipe
 * version had to grow it. This one only adds a paragraph to the request, and
 * only when a cup was sent, so a phone that sends none gets from Claude
 * exactly what it got before.
 *
 * Pour-over only. It is the method where the cup is steered by hand, pour by
 * pour, and the one the owner asked for. A cup sent with another method is
 * ignored.
 */

/** The three, and what each means to whoever is designing for it. */
const CUPS: Record<string, string> = {
  clarity: "clean and bright, the coffee's own flavours easy to tell apart, lighter in the mouth",
  sweetness: 'rounder and sweeter, the acidity softened',
  body: 'heavier and fuller in the mouth, with more intensity',
}

/** The cup the phone sent, if this method has cups and it is one of them. */
export function chosenCup(method: string, raw: unknown): string | null {
  return method === 'pourover' && typeof raw === 'string' && Object.hasOwn(CUPS, raw) ? raw : null
}

/**
 * What the request says about the cup.
 *
 * Two things are spelled out because the prompt's own rules would otherwise
 * pull the other way. Words that ask for a kind of cup count there as enough
 * to design from, and a tapped chip is not words: it says how to brew a
 * coffee, not which coffee, so a bag that cannot be read is still
 * unreadable. And where they typed something about the cup as well, the
 * typing is the finer instruction, since it can say what three chips cannot.
 */
export function cupRequest(cup: string): string {
  return `The cup they want, chosen with a button: ${cup}, which is ${CUPS[cup]}. Design the recipe for that cup: move what actually changes it (the ratio, the grind, the temperature, how the water is divided and how long it takes), and say in the summary what gets it there. Where their own words ask for something more particular about the cup, the words win. This choice says how to brew, not what the coffee is, so it does not count towards whether there is enough to go on.`
}
