/**
 * What changed, in each release, for the people using it.
 *
 * Add an entry here whenever something goes to production, newest first, and
 * name the release the same way `npm run release` does.
 *
 * Two rules about what to write:
 *
 * - Say it the way someone who brews coffee would say it, not the way the
 *   commit does. "The timer keeps counting past the target" — not "fix
 *   overrun state in useTimer".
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
    version: 'v1.7',
    date: '2026-08-30',
    notes: [
      'A brew can be shared as a picture. Save one and Finca offers it; the offer waits until you take it or dismiss it, so nothing has to be caught before it vanishes. Any brew already in your journal has a Share this brew button of its own, under Brew this again. Choose a story, which fills a phone screen, or a card, which is the shape of a post. Both carry the coffee, the time, the recipe, what you set the grinder to and how you rated it, with your tasting notes in their own colours.',
      'Every picture comes in a few backgrounds: the photograph of the brew, the photograph of the bag, or none at all. The plain ones have no background of their own, so they sit on whatever you put behind them — there are two of those for a story, one drawn to go on something light and one on something dark.',
      'The story version is laid out to clear the space Instagram puts its own buttons in, at the top and the bottom, so nothing you meant to show gets covered by the reply box.',
    ],
  },
  {
    version: 'v1.6',
    date: '2026-08-30',
    notes: [
      'A pour-over has as many pours as you brew it with. Under the stage list there is a counter — three to start with, five at the most, one at the least — and adding or removing one re-divides the time and the water to fit. Pours you have already dragged keep their shape; the new one comes in on an even share of what is there, and taking it away again gives the plan back exactly as it was.',
    ],
  },
  {
    version: 'v1.5',
    date: '2026-08-30',
    notes: [
      'About seventy tasting notes, in seven families. Blackcurrant and bergamot, molasses and marzipan, and the mouthfeel words too — juicy, silky, lingering. Tap along the row to move between families; one shows at a time. Every note is coloured like the thing it names, so caramel and cocoa are easy to pick out without reading every word.',
      'Tasted something that is not on the list? Type it in and it becomes a note like any other — coloured, saved with the brew, and listed beside the rest on your journal.',
      'Finca now says when it has updated. A note appears above the tab bar naming the version you have just moved to, and tapping it opens this page. Ignore it and it takes itself away after a few seconds; either way it only ever appears once per release.',
      'Rating a brew is a slider. Drag along the track, poor at the left and excellent at the right, with the ten points of the scale marked underneath. The colour under any point never moves, so the same shade always means the same score. Clear sits beside the label if you would rather not leave a rating at all.',
    ],
  },
  {
    version: 'v1.4.1',
    date: '2026-08-29',
    notes: [
      'The grind note says which coffee that setting came off. Finca remembers the last grind you used on each brewer, but it does not remember it per bag — so the number it hands back has often been dialled on different beans, and a grind that suited a dark Brazilian is the wrong place to start a light Ethiopian. The note now names the coffee it came from. Same bag, trust it; different bag, treat it as a starting point.',
    ],
  },
  {
    version: 'v1.4',
    date: '2026-08-22',
    notes: [
      'A dial-in assistant, next to the grind. On the brew screen it explains which way to move the grinder and why — sour and fast means finer, bitter and slow means coarser — with the guidance written for the method you are actually brewing. On the save screen it asks how the cup tasted instead, and sets the note for next time from your answer.',
      'Bags can be marked finished. A finished bag stops being offered when you log a brew, so the list is the coffee actually on your counter rather than everything you have ever bought. Nothing is finished for you, and a finished bag can be reopened; your old brews keep the bag they were made from.',
    ],
  },
  {
    version: 'v1.3',
    date: '2026-08-20',
    notes: [
      'Finca works without a connection. Your shelf, your log, and any brew you open are the last ones this phone saw — photos and all — so a kitchen with no signal, or a train underground, is no longer an empty screen. Brewing and timing never needed one.',
      'A line above the tab bar says when you are offline, and takes itself away when you are back. Brews logged in the meantime are kept on the phone and sent on their own, as they always were.',
    ],
  },
  {
    version: 'v1.2',
    date: '2026-08-20',
    notes: [
      'The app keeps itself up to date. It looks for a new version every time you come back to it and takes one up within a second or two — never while a brew is timing. Until now an update could sit unnoticed for days unless you force quit twice.',
      'Bag photos come off the phone instead of being fetched again. They were being downloaded afresh on every launch, which is why the Beans tab sometimes took a second or two to fill in and sometimes filled in at once.',
      'A photo left on screen for hours no longer turns into a broken picture. It fetches itself again without being asked.',
    ],
  },
  {
    version: 'v1.1',
    date: '2026-08-19',
    notes: [
      'Repeating an iced brew now brings back the recipe you actually set. "Brew this again" was leaving the ice out of the ratio, so a 1:16 at 30% ice came back as 1:11.2 — and repeating that again shrank it further. Your saved brews were always recorded correctly; only the repeat was wrong.',
      'This page. Settings links to what changed in each release, and marks the one you are running.',
    ],
  },
  {
    version: 'v1.0',
    date: '2026-08-19',
    notes: [
      'The first public release.',
      'Brew timers that know the method: staged pours with water targets for filter, AeroPress and French press, and a live ratio for espresso that keeps counting past the target so overrun is visible.',
      'A shelf for every bag — roaster, region, process, roast date, and the days off roast counted for you.',
      'A log of every brew, tied to the bag it came from, with ratings and tasting notes. Each bag pins its best brew as the recipe to reach for, and one tap brews it again.',
      'Settings now shows which version you are running.',
    ],
  },
]
