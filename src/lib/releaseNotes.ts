/**
 * What changed, in each release, for the people using it.
 *
 * Add an entry here whenever something goes to production, newest first, and
 * name the release the same way `npm run release` does.
 *
 * Four rules about what to write:
 *
 * - Say it the way someone who brews coffee would say it, not the way the
 *   commit does. "The timer keeps counting past the target" — not "fix
 *   overrun state in useTimer".
 * - Keep it light. These are read by whoever is holding the phone, not by
 *   whoever built the thing, so they sound like a friend pointing something
 *   out: warm, plain, now and then a little playful, and still professional —
 *   no emoji, no pile of exclamation marks, no joke that needs explaining.
 *   (From v1.16 on; the older entries predate this and are left alone.)
 * - Keep it short. A note is a sentence or two: what is there now, and what
 *   you can do with it. Whoever opens this page is deciding whether anything
 *   here matters to them, and a paragraph explaining how a thing was built is
 *   a paragraph they scroll past — along with the line underneath it that
 *   they would have wanted. Everything that did not fit belongs in the commit
 *   message and the comments, where the person who asked for it will look.
 * - Anything to do with security, or with a fix whose details would help
 *   somebody attack the app, gets a plain line and no specifics. Telling
 *   everyone exactly what was wrong helps whoever has not updated yet least
 *   of all. `GENERIC_FIX` is the wording for that.
 */

export interface Release {
  /** As it appears in Settings: v1, v1.1, v1.1.2. */
  version: string
  /** ISO date, the day it went to production. */
  date: string
  notes: string[]
}

/** For security and performance work, where specifics do not belong. */
export const GENERIC_FIX = 'Under-the-hood improvements to keep things quick and safe.'

export const RELEASES: Release[] = [
  {
    version: 'v1.27',
    date: '2026-12-22',
    notes: [
      'There’s a recipe library on the Brew tab. Tap Browse recipes, pick a flavour you’re after, and Brew this puts the whole recipe on the timer.',
      'Eleven world champions are in there too, under Champions. Each recipe is the one that won, with a link to where it was published.',
      'Made something good? Open it in History and tap Save as recipe.',
      'Recipes keep score. Each one shows how often you’ve brewed it, your average rating and your best cup so far, counting from this version on.',
    ],
  },
  {
    version: 'v1.26.3',
    date: '2026-12-09',
    notes: [
      'Creating an account from Finca on your Home Screen is smoother. The confirmation link opens in your browser, which now tells you to head back to the app, and the app signs you in when you get there.',
    ],
  },
  {
    version: 'v1.26.2',
    date: '2026-12-09',
    notes: [
      'At a cupping, only whoever set the table can reveal the coffees, and when they do, the names appear on every phone and on the results screen together. No peeking.',
      'The simple sheet now says what a 1 and a 5 mean. Score how much you notice each thing, and save what you think of it for Overall.',
    ],
  },
  {
    version: 'v1.26.1',
    date: '2026-11-30',
    notes: [
      'The links in Finca\'s emails, for confirming an account, signing in or setting a new password, now open fincacafe.casa directly. If one has expired or was already used, the sign-in screen says so.',
    ],
  },
  {
    version: 'v1.26',
    date: '2026-11-30',
    notes: [
      'Work mode has a Cupping tab. Set a table from the coffees on the bar, share its code, and everyone cups the same bowls blind, scoring on a simple sheet or the SCA form, with a clock that calls each step.',
      'Send your sheet and the whole table comes together on one screen, ready for a television, with the favourite, the bowl that split the room and everyone\'s notes. The coffees stay hidden until you reveal them.',
    ],
  },
  {
    version: 'v1.25.2',
    date: '2026-11-27',
    notes: [
      'In Work mode, tap a country above the coffees to see only its coffees. Your cup stays as it was, and All brings the whole bar back.',
    ],
  },
  {
    version: 'v1.25.1',
    date: '2026-11-27',
    notes: [
      'In Work mode, swipe through the coffees on the bar instead of picking from a list. The cup you chose comes along with you, and Bensa Bombe and Descanso La Palma have joined the lineup.',
    ],
  },
  {
    version: 'v1.25',
    date: '2026-11-25',
    notes: [
      'In the iOS app, Finca can now run a Sanremo YOU over Wi-Fi. Pick P1, P2, P3 or Manual on the espresso tab and press Start. The clock follows the pump, pressure draws live in the middle of the screen, and with a scale the shot stops at your yield.',
      'Each shot is kept with its pressure, and History shows when the first drops came, how long the pre-infusion ran and at what pressure, drawn over your last shot so you can see what changed.',
      'On espresso, Suggest now sits beside Adjust. And a small pill beside Settings shows at a glance whether your scale is connected.',
    ],
  },
  {
    version: 'v1.24.1',
    date: '2026-11-20',
    notes: [
      'The scale now catches a bloom swirl done the moment you finish pouring, whether you swirl on the scale, in your hand or lift the brewer off. And if a recipe asks for a swirl you skip, the reminder comes right after the pour instead of well into the bloom.',
    ],
  },
  {
    version: 'v1.24',
    date: '2026-11-19',
    notes: [
      'Suggested recipes get the water temperature righter. A heavily fermented coffee (anaerobic, thermal shock) now brews cooler, around 90 to 92 °C, with the grind a touch finer to make up for it, and a 4:6 sticks to Kasuya’s own 93.',
      'Work mode has grown: every coffee on the bar now has a double bloom, an iced recipe and a 2-cup recipe, plus the story of where it comes from, in English or Hebrew. "Go over the steps" sits right on the card.',
    ],
  },
  {
    version: 'v1.23',
    date: '2026-11-16',
    notes: [
      'Work mode, for a café bar. Pick the coffee, pick a cup (Clarity, Sweetness or Body), and the V60 recipe is ready to start. Nothing you brew in it is saved, and it lives in Settings for whoever works there.',
    ],
  },
  {
    version: 'v1.22',
    date: '2026-11-16',
    notes: [
      'With a scale, Finca can tare for your bean cup. Weigh the empty cup once in Settings, and from then on it zeroes by itself whenever the cup goes on, ready for the beans.',
    ],
  },
  {
    version: 'v1.21',
    date: '2026-11-14',
    notes: [
      'With a scale, a pour-over now notices your swirls: the one in the bloom and the one after the last pour. A tick under the timer says it saw it, and each gets a small wave on the pour graph, kept with the brew.',
      'A swirl no longer shows up as a burst of flow or a jagged line. And if a suggested recipe asks for a swirl and the scale sees none, it gives you a quiet nudge while there is still time.',
    ],
  },
  {
    version: 'v1.20.4',
    date: '2026-11-07',
    notes: [
      'A suggested recipe now stays on the Brew tab after you log it, Claude’s notes included, ready for the next cup of the same coffee.',
    ],
  },
  {
    version: 'v1.20.3',
    date: '2026-11-07',
    notes: [
      'Suggested pour-overs now draw on the named ways of brewing a V60: Hoffmann’s, Kasuya’s 4:6, Rao’s, Winton’s five pours, and a double bloom for very fresh beans. The summary says which one.',
      'Each step of a suggested pour-over now tells you what to do with your hands, a swirl or a gentle spin, right under the timer as it comes round.',
    ],
  },
  {
    version: 'v1.20.2',
    date: '2026-11-06',
    notes: [
      'Claude now asks the roaster’s own shop for your coffee before suggesting a recipe, so it finds new arrivals and smaller roasters it used to miss. Unico’s newest bags included.',
    ],
  },
  {
    version: 'v1.20.1',
    date: '2026-10-24',
    notes: [
      'A running brew now fits on one screen: the clock, the plan, the recipe in a line, and Pause and Stop, with nothing to scroll. Start takes you to the top so it is all in view.',
      'With a scale, a pour-over now stops itself when you lift the dripper off, and opens the log. Swirl away; it waits until the last pour, and putting the dripper back carries on.',
    ],
  },
  {
    version: 'v1.20',
    date: '2026-10-24',
    notes: [
      'Brews you made from one of Claude’s suggestions now wear a little sparkle in History, and the brew’s page names the recipe.',
      'Want it iced? Flip Iced when you ask for a suggestion and Claude designs it to be poured straight onto ice.',
      'Claude now looks your coffee up on the roaster’s site before suggesting a recipe, and tells you what it found and how it shaped the brew.',
      'Going over the steps of an iced brew now starts with the ice: how much goes in the carafe before you pour.',
      'Sharing a brew with no photo? You can add one right on the share screen, and it is saved with the brew too.',
    ],
  },
  {
    version: 'v1.19.5',
    date: '2026-10-24',
    notes: [
      'Brew a suggested recipe again and it comes back exactly as Claude wrote it, notes on every step included, even when your scale says you poured a few grams over. Brews saved before today repeat the way they used to.',
    ],
  },
  {
    version: 'v1.19.4',
    date: '2026-10-18',
    notes: [
      'No bag to hand? A screenshot of the roaster’s page for the coffee works too, for a suggested recipe and for reading the label into your Beans.',
    ],
  },
  {
    version: 'v1.19.3',
    date: '2026-10-15',
    notes: [
      'Tare your scale and the phone gives a short beep and a tap once it reads zero, so you know it took without looking.',
    ],
  },
  {
    version: 'v1.19.2',
    date: '2026-10-15',
    notes: [
      'Tare works on the Timemore Dot now, from the button and from Start. And connecting it no longer zeroes it by itself.',
    ],
  },
  {
    version: 'v1.19.1',
    date: '2026-10-10',
    notes: [GENERIC_FIX],
  },
  {
    version: 'v1.19',
    date: '2026-10-07',
    notes: [
      'Asking for a pour-over recipe? You can now say which cup you’re after: clarity, sweetness or body. Skip it and you get what suits the coffee best.',
      'New under Start on a staged pour-over: go over the steps first. Every pour, when it comes and what the scale should read. On a recipe from Claude, each step also says what it’s doing for your cup.',
    ],
  },
  {
    version: 'v1.18',
    date: '2026-10-06',
    notes: [
      'Now and then a short note from me may pop up in the app. Never mid-brew: it waits until you’re done.',
    ],
  },
  {
    version: 'v1.17.4',
    date: '2026-10-05',
    notes: [
      'The Acaia Pearl joins the Lunar and the Dot. Connect it in Settings and it does everything they do: the weight up top, the clock starting with the water, and every pour kept with its brew.',
    ],
  },
  {
    version: 'v1.17.3',
    date: '2026-10-04',
    notes: [
      'The pour graph has a new look. The line is your plan, the fill is what you’ve poured so far, and every weight sits down the side like the marks on a jug.',
      'On a scale? The weight is now the big number, with the clock and your flow right under it, all readable from where the kettle is.',
      'Your pour is drawn in copper right over the plan, so ahead or behind is something you can see.',
      'Brews saved from the scale show the plan behind the pour in History, too.',
      'And if the app reloads mid-brew, the scale’s line picks up where it left off.',
    ],
  },
  {
    version: 'v1.17.2',
    date: '2026-10-04',
    notes: [
      'A round of visual improvements here and there. Things should feel a little more polished.',
    ],
  },
  {
    version: 'v1.17.1',
    date: '2026-10-04',
    notes: [
      'When the scale starts the clock, your phone gives a little buzz to say so, so your eyes can stay on the kettle. The count-in taps are gentler too.',
    ],
  },
  {
    version: 'v1.17',
    date: '2026-10-03',
    notes: [
      'Brewing on a Timemore Black Mirror Dot or an Acaia Lunar? Connect it in Settings and its weight sits right under the timer. Press Start, pour, and the clock starts with the water.',
      'Weighing your beans on it? Tap “Use” beside the dose and the number’s in.',
      'Brews made on the scale keep their pour. Open one in History to see the curve, what ended up on the scale and your fastest pour.',
      'Scales connect from Chrome on Android, and on a computer in Chrome.',
    ],
  },
  {
    version: 'v1.16.2',
    date: '2026-10-03',
    notes: [
      'Sharing a pour-over as a story now shows your pours too: bloom, each pour and the drawdown, laid out under your time just like on the card.',
    ],
  },
  {
    version: 'v1.16.1',
    date: '2026-09-30',
    notes: [
      'Found a bug, got a question, or wish Finca did something it doesn’t? Settings → About now has an address for exactly that: dev@fincacafe.casa. It comes straight to me.',
    ],
  },
  {
    version: 'v1.16',
    date: '2026-09-30',
    notes: [
      'Ink, the dark theme, has had a fresh roast: softer on the eyes, easier to read, with buttons that glow copper and tasting notes that finally show their colours.',
      'Rating a brew is now a tap. Pick a cell from 1 to 10, or slide your finger along the row, and tap your score again to clear it.',
      'Long shelf? When you save a brew, your coffees show five at a time, with “Show more” for the rest.',
      'Took a photo with a brew? It now shows beside that brew in History and on the coffee’s page, so you can spot it at a glance.',
      'Saving a brew now starts with the good part. Your time, coffee and recipe sit in one small card at the top, each a tap from changing, and underneath it just asks how it was.',
    ],
  },
  {
    version: 'v1.15',
    date: '2026-09-29',
    notes: [
      'The Numbers / Words switch is gone from Settings: the grind field now brings up the right keyboard for the grinder you are brewing on, and a setting like 1.6.1 on a Chestnut stays exactly as you type it.',
    ],
  },
  {
    version: 'v1.14',
    date: '2026-09-29',
    notes: [
      'Add every grinder you own in Settings and say which methods each is for. The Brew tab grinds on the right one — tap its name to use another for one brew — and grind notes and suggested recipes go by that grinder’s own settings.',
      'Settings shows how each grinder is adjusted, as Finca looked it up, so you can check it got yours right.',
    ],
  },
  {
    version: 'v1.13',
    date: '2026-09-29',
    notes: [
      '“Suggest a recipe” can start from a coffee already in your Beans: pick it, and Claude designs the recipe from what you saved about it — reading the bag’s photo too, if it has one.',
      'Suggested grinds are given on your own grinder’s scale. The first suggestion looks up how your grinder is set, so it takes a few seconds longer; if nothing can be found about it, the grind comes in words, like “Medium-fine”, and the note says so.',
    ],
  },
  {
    version: 'v1.12.3',
    date: '2026-09-29',
    notes: ['The app has been improved, and bugs have been fixed.'],
  },
  {
    version: 'v1.12.2',
    date: '2026-09-26',
    notes: [
      'A new sign-in page: tabs for signing in or creating an account, “Forgot?” right on the password field, a Show button to check what you typed, and a clear “Check your email” screen when a link is on its way.',
    ],
  },
  {
    version: 'v1.12.1',
    date: '2026-09-26',
    notes: [
      '“Suggest a recipe” has its own place at the top of the Brew tab, and a suggestion now shows the grind on its own line, with where it came from — in your grinder’s own notation, like 1.6.1 on a Chestnut.',
      'A photo that is not a coffee bag, a label too far away to read, or words that are not about coffee now get a note saying what to change, instead of a made-up recipe.',
      'A suggestion only links to a coffee in your Beans when it is clearly that coffee, and “Not this coffee” undoes it.',
    ],
  },
  {
    version: 'v1.12',
    date: '2026-09-26',
    notes: [
      '“Suggest a recipe” on the Brew tab: photograph the bag or describe the coffee, and Claude sets up a recipe for the method you have chosen, grind included, worked out from your own recent brews. Nothing changes until you tap “Use this recipe”.',
      'Photograph a bag that is not in Beans yet and it offers to add it, photo and all, so you do not have to take the picture twice.',
    ],
  },
  {
    version: 'v1.11',
    date: '2026-09-26',
    notes: [
      'Adding a coffee, take a photo of the bag and tap “Read the label”: the name, roaster, origin, process, tasting notes and roast date are filled in for you to check. It only fills empty fields, and the photo is sent to Claude, by Anthropic, to be read.',
    ],
  },
  {
    version: 'v1.10',
    date: '2026-09-26',
    notes: [
      'A brew’s page shows where it sits on its coffee’s dial-in chart. Until a coffee has enough rated brews, its chart waits blurred and says how many more it needs.',
      'The recipe card on the Brew tab no longer jumps as it loads, and the grind note under it is a single line.',
      'Bags with a photo show their photo straight away, instead of flashing a drawn cover first.',
    ],
  },
  {
    version: 'v1.9',
    date: '2026-09-26',
    notes: [
      'Easier to read everywhere, especially in the dark theme — the buttons, the smaller grey text and the rating scores all have more contrast.',
      'A timed pour-over now shows the pour as a graph while you brew: the water you should be at, with the clock moving across it.',
      'History reads like a journal, and the brew you just saved is highlighted the first time you open it.',
      'Each brew’s page takes on the colour of its coffee, and adding a photo when you save a brew has more room.',
    ],
  },
  {
    version: 'v1.8',
    date: '2026-09-25',
    notes: [
      'Save a recipe and load it in one tap. The card above the timer shows the recipe, the numbers it comes to, and what your last brew said about the grind — tap the name to pick, save or edit a recipe.',
      'Each coffee has a dial-in chart: every rated brew placed by grind and rating, so you can see where it tastes best. Tap a dot to open that brew.',
      'Coffees without a photo get a cover of their own, coloured by their tasting notes.',
      'In Settings, choose whether you write grind settings as numbers or words. Numbers is the default and brings up the number pad; the chart needs it.',
    ],
  },
  {
    version: 'v1.7.1',
    date: '2026-09-01',
    notes: [
      'Share pictures show more of your photograph. The story sets its numbers smaller over a lighter wash, and the card is paper you can see the coffee through. The plain ones are unchanged.',
    ],
  },
  {
    version: 'v1.7',
    date: '2026-08-30',
    notes: [
      'Any brew can be shared as a picture. Save one and Finca offers it; open an old one and there is a Share this brew button on it. Choose a story, which fills a phone screen, or a card, which is the shape of a post — both carry the coffee, the time, the recipe, the grind and your tasting notes.',
      'Each comes with a few backgrounds: the photo of the brew, the photo of the bag, or none at all. The plain ones sit on whatever you put behind them.',
      'A pour-over has as many pours as you brew it with — three to start, five at most. Adding or removing one re-divides the time and the water to fit.',
    ],
  },
  {
    version: 'v1.5',
    date: '2026-08-30',
    notes: [
      'About seventy tasting notes, in seven families: blackcurrant and bergamot, molasses and marzipan, and the mouthfeel words too. Each is coloured like the thing it names, so they are easy to pick out without reading every word.',
      'Tasted something that is not on the list? Type it in and it becomes a note like any other.',
      'Finca says when it has updated. A note above the tab bar names the version you have moved to and opens this page; ignore it and it takes itself away.',
      'Rating a brew is a slider — poor at the left, excellent at the right, the ten points marked underneath. Clear sits beside it if you would rather not leave a rating.',
    ],
  },
  {
    version: 'v1.4.1',
    date: '2026-08-29',
    notes: [
      'The grind note says which coffee that setting came off. Same bag, trust it; different bag, treat it as a starting point.',
    ],
  },
  {
    version: 'v1.4',
    date: '2026-08-22',
    notes: [
      'A dial-in assistant, next to the grind. On the brew screen it says which way to move the grinder and why; on the save screen it asks how the cup tasted, and sets the note for next time from your answer.',
      'Bags can be marked finished. A finished bag stops being offered when you log a brew, and can be reopened whenever you like.',
    ],
  },
  {
    version: 'v1.3',
    date: '2026-08-20',
    notes: [
      'Finca works without a connection. Your shelf, your log and any brew you open are the last ones this phone saw — photos and all.',
      'A line above the tab bar says when you are offline. Brews logged in the meantime are kept and sent on their own.',
    ],
  },
  {
    version: 'v1.2',
    date: '2026-08-20',
    notes: [
      'The app keeps itself up to date. It looks for a new version every time you come back to it, and never takes one up while a brew is timing.',
      'Bag photos come off the phone instead of being fetched again, which is why the Beans tab sometimes took a second or two to fill in.',
      'A photo left on screen for hours no longer turns into a broken picture.',
    ],
  },
  {
    version: 'v1.1',
    date: '2026-08-19',
    notes: [
      'Repeating an iced brew brings back the recipe you actually set — the ice was being left out of the ratio. Your saved brews were always recorded correctly; only the repeat was wrong.',
      'This page. Settings links to what changed in each release, and marks the one you are running.',
    ],
  },
  {
    version: 'v1.0',
    date: '2026-08-19',
    notes: [
      'The first public release.',
      'Brew timers that know the method: staged pours with water targets for filter, AeroPress and French press, and a live ratio for espresso that keeps counting past the target.',
      'A shelf for every bag — roaster, region, process, roast date, and the days off roast counted for you.',
      'A log of every brew, tied to the bag it came from, with ratings and tasting notes. Each bag pins its best brew, and one tap brews it again.',
    ],
  },
]
