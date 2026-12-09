/**
 * The named ways of brewing a V60, for the recipe to be built from.
 *
 * Until this file the recipe came from whatever Claude remembered of pour-
 * over, and what it remembered was mostly one shape: a bloom, then two or
 * three even pours. The owner asked for more of the craft to reach the
 * suggestion, the double bloom first among it. So the techniques people
 * actually brew by are written down here, each with its shape in the tab's
 * own terms (when each pour starts, what the scale reads when it ends), what
 * it is for, and where it comes from, and the request for a pour-over always
 * carries them. brewing.ts is the other half: what each lever does, which
 * is what a reason may rest on. This is which arrangements of those levers
 * have names and a record.
 *
 * Written once, by hand, for the reason brewing.ts gives: a technique does
 * not change from one bag to the next, and a list that is written down can
 * be read and corrected. It costs about seven hundred tokens a pour-over,
 * against the eleven thousand a plain suggestion already is.
 *
 * ## The tab's shape is the limit
 *
 * A plan is one to five pours, the bloom first and at 0, one temperature, and
 * no field for what the hands do between pours. So a technique goes in as its
 * pours, and the swirl, the stir and the height of the kettle go in each
 * step's `how` (see `HOW` in index.ts), which the timer shows as the step
 * comes round. That is also why a technique with
 * more than five pours, or one that changes the water's temperature half way
 * (Kasuya's hybrid recipes for the Switch), is not on the list. The second
 * bloom of a double bloom shows on the tab as "First pour"; its `how` is
 * what says it is a bloom.
 *
 * ## The sources, and how far each was read
 *
 * - James Hoffmann's V60 (the "Ultimate" technique) and Scott Rao's, both
 *   from their recipe interviews with Hario UK (May 2022), read in full.
 * - Hoffmann's one-cup V60: his video's description and timings, as quoted
 *   by recipe sites; the sites mostly agree, not entirely.
 * - The double bloom: Standout Coffee's write-up (Oskar Garberg, 2021, who had
 *   it from Lukas, @nordkaffeeguy), read in full. Why a second bloom helps
 *   is not argued on that page; the case below is the trade's usual one and
 *   is said to be.
 * - Tetsu Kasuya's 4:6, as documented by others (as in brewing.ts).
 * - Matt Winton's five pours: his interview with Acaia, read in full, and
 *   Barista Hustle's interview with him as far as search shows it (paywalled).
 *
 * A technique added here needs a source of the same kind. Anything a reason
 * might say about one belongs in brewing.ts's reference too, under the lever
 * it works, or the reason will have nothing to rest on.
 */

const TECHNIQUES = `Pour-over techniques with a name and a record. Build the plan from whichever fits this coffee and the cup they want, scaled to the dose and ratio you choose, or from none of them: a plain bloom and two or three pours is a good recipe too. Times are when each pour starts; weights are what the scale reads when it ends.
- Hoffmann's V60 (James Hoffmann): bloom with twice the coffee's weight, swirl at once so all of it is wet, rest up to 45 s. Then to 60% of the water within 30 s (at 1:15), with a little agitation; then more slowly and gently, keeping the cone topped up, to 100% within the next 30 s. A stir with a spoon once each way frees the grounds from the paper, and a last swirl as it drains leaves the bed flat. 1:16.7, 97 °C, fine-medium. On the tab: bloom, two pours, drawdown.
- Hoffmann's one-cup V60: for a small brew (15 g to 250 g). Bloom of 50 g with a swirl to 0:45, then four pours of 50 g with short pauses (about 0:45, 1:10, 1:30, 1:50), the last done by 2:00, a gentle swirl, drained by about 3:00. Freshly boiled for lighter roasts, and a little finer than you would think. All five pours on the tab.
- The double bloom (Standout Coffee): 50 g at 0:00 and 50 g again at 0:30, each followed by a pause, then the remaining 150 g in one pour at 1:00, finishing around 3:00 (15 g to 250 g). Grind to hit the times. The two blooms can be split 40/60 or 60/40 to lean the cup, as in Kasuya's 4:6. The usual case for it is that a second bloom lets more of the gas out before the main pour, so it is most worth it for very fresh coffee. On the tab: the bloom, the second bloom as the first pour, the main pour.
- Kasuya's 4:6 (Tetsu Kasuya, 2016 World Brewers Cup): 1:15 and coarse, below boiling: 93 °C for a light roast, 88 for a medium, 83 for a dark. The water in five pours of a fifth each, about 45 s apart, done by about 3:30. The first two fifths lean the cup: a smaller first pour for sweetness, a larger one for acidity. The last three fifths set the strength: in three pours for a stronger cup, fewer for a lighter one.
- Rao's V60 (Scott Rao): a finger-made well in the grounds, a bloom of three times the coffee's weight spun hard at once, then at 0:40 a pour to about 60% and a very gentle spin, under a second, just enough to fill the ribs of the cone; when the slurry is about 70% drained, the rest, and another very gentle spin. The stream low, steady and nearly vertical. 1:16.5, 97 °C, 4:00 to 4:30, and a high extraction. On the tab: bloom, two pours, drawdown.
- Winton's five pours (Matt Winton, 2021 World Brewers Cup): bloomed at 93 °C and the rest poured at 88 (on the tab, one temperature: about 90), quite coarse, five pours on a cone, each as the bed runs dry, and no stirring: the turbulence of the kettle's stream does the agitating. A bloom of about 50 g, then the rest in roughly equal pours.

The temperatures above are the ones each technique was written at, kept for the record. They are not this brew's: take the temperature from the coffee, as "The temperature" says, and keep a technique's own only for Kasuya's 4:6. Hoffmann's and Rao's pours work as well at 92 °C with the grind a little finer.

Choosing among them:
- A gentler technique (Hoffmann's V60, Rao's) suits a cup wanted clean and bright; Kasuya's 4:6 with a smaller first pour, a sweeter cup; more, smaller pours (the one-cup, Winton's, 4:6 with three last pours), a fuller one. A double bloom is for coffee that is very fresh, which means days off roast is given and is low.
- What they have brewed of this coffee before comes first: if their best-rated brew of it used a plan, keep its shape and move the figures.
- What the hands do goes on the step it belongs to, in "how": the swirl on the bloom, the gentle spin on the pour it follows, a stir or a last swirl in "drawdown_how". The second bloom of a double bloom says it is a bloom there. Only what the technique you built from does; a step with nothing to it is empty.
- In the summary, name the technique plainly when you built from one ("a double bloom", "Kasuya's 4:6"). Never name one you did not follow.`

/** Appended to the prompt for a pour-over. */
export const TECHNIQUES_PROMPT = `\n\n${TECHNIQUES}`
