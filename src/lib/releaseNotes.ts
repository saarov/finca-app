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
    version: 'v1.5',
    date: '2026-08-30',
    notes: [
      'Tasting notes, rebuilt. There are about seventy of them now instead of twenty-six — blackcurrant, bergamot, molasses, the words a bag actually uses — and the section they live in got shorter rather than longer, because one family is on screen at a time instead of all of them at once. Every note is coloured like the thing it names, so you can find caramel without reading every chip. And if you tasted something Finca has never heard of, type it: it becomes a proper note, with the rest of them, rather than a sentence in a box.',
      'Rating a brew is a slider now. The old half-circle dial looked the part but asked you to swing a thumb around a curve, one-handed, on a form that was already scrolling — so it is a straight track you can drag along instead, red at the low end and green at the high one. The scale under your thumb never moves, so the same colour always means the same thing. Drag anywhere on it, or clear a rating you would rather not have given.',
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
