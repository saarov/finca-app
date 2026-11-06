/**
 * Roasters whose own websites are known, so the coffee can be looked up there
 * without Claude having to know or guess the address.
 *
 * Why a list: the search finds a big roaster's pages from its name, and a
 * small one's not at all. Unico's site is unicoffee.co.il, and no search for
 * "Unico" and a coffee, in English or Hebrew, returned a page of it; held to
 * that domain, the first search found the coffee. Claude knows DAK's address
 * and Onyx's, and guessed or did not know Unico's, which is the difference
 * between a screenshot that was found and one that was not (2026-11-06).
 *
 * How it is used (online.ts): the roaster read off the label or saved on
 * the shelf is looked up here, and its shop is asked for the coffee
 * (shops.ts); failing that, the one web search is held to this site. A
 * roaster that is not here is asked at an address read off the screenshot,
 * if there is one, and otherwise searched for on the web by name.
 *
 * Every address was checked on 2026-11-06 by loading it and reading its title
 * as the roaster's own site, not a shop or a parked domain. Names that were
 * tried and did not load to the roaster (Jera, Mae, Café Olle, Roasters) are
 * left out on purpose: a wrong address here is worse than none, since it
 * holds the second search somewhere the coffee can never be. Add one the
 * same way: load it first.
 *
 * No name may be a phrase other roasters' names contain: "Coffee Lab" for
 * Coffeelab took Onyx Coffee Lab to Tel Aviv. Hence "Heart Coffee" and
 * "Ona Coffee" rather than the bare words.
 *
 * `names` are matched as whole words, case aside, in the roaster as read off
 * the label, the roaster saved on the shelf, or what they typed. Hebrew names
 * are matched as written, since the label is read in Hebrew before it is
 * translated and a person may type either.
 */
export const ROASTERS: { names: string[]; site: string }[] = [
  // Israel
  { names: ['Unico', 'יוניקו'], site: 'unicoffee.co.il' },
  { names: ['Nahat', 'נחת'], site: 'nahatcoffee.com' },
  { names: ['Cafelix', 'קפליקס'], site: 'cafelix.co.il' },
  { names: ['Agrocafe', 'Agro Cafe', 'אגרוקפה'], site: 'agrocafe.co.il' },
  { names: ['Coffeelab', 'קופילאב'], site: 'coffeelab.co.il' },
  // Europe
  { names: ['DAK'], site: 'dakcoffeeroasters.com' },
  { names: ['Tim Wendelboe'], site: 'timwendelboe.no' },
  { names: ['La Cabra'], site: 'lacabra.dk' },
  { names: ['Coffee Collective'], site: 'coffeecollective.dk' },
  { names: ['Friedhats'], site: 'friedhats.com' },
  { names: ['April'], site: 'aprilcoffeeroasters.com' },
  { names: ['Square Mile'], site: 'squaremilecoffee.com' },
  { names: ['Colonna'], site: 'colonnacoffee.com' },
  { names: ['Origin'], site: 'origincoffee.co.uk' },
  { names: ['Assembly'], site: 'assemblycoffee.co.uk' },
  { names: ['Dark Arts'], site: 'darkartscoffee.co.uk' },
  { names: ['Nomad'], site: 'nomadcoffee.es' },
  { names: ['Hoppenworth', 'Hoppenworth & Ploch'], site: 'hoppenworth-ploch.de' },
  { names: ['Bonanza'], site: 'bonanzacoffee.de' },
  { names: ['The Barn'], site: 'thebarn.de' },
  // North America
  { names: ['Onyx'], site: 'onyxcoffeelab.com' },
  { names: ['Sey'], site: 'seycoffee.com' },
  { names: ['Heart Coffee', 'Heart Roasters'], site: 'heartroasters.com' },
  { names: ['Stumptown'], site: 'stumptowncoffee.com' },
  { names: ['Counter Culture'], site: 'counterculturecoffee.com' },
  { names: ['Intelligentsia'], site: 'intelligentsia.com' },
  { names: ['Blue Bottle'], site: 'bluebottlecoffee.com' },
  { names: ['Prodigal'], site: 'getprodigal.com' },
  { names: ['Hydrangea'], site: 'hydrangea.coffee' },
  { names: ['Black & White', 'Black and White'], site: 'blackwhiteroasters.com' },
  { names: ['Passenger'], site: 'passengercoffee.com' },
  { names: ['George Howell'], site: 'georgehowellcoffee.com' },
  { names: ['Sweet Bloom'], site: 'sweetbloomcoffee.com' },
  { names: ['Verve'], site: 'vervecoffee.com' },
  { names: ['Tandem'], site: 'tandemcoffee.com' },
  { names: ['Pilot Coffee'], site: 'pilotcoffeeroasters.com' },
  { names: ['Phil & Sebastian', 'Phil and Sebastian'], site: 'philsebastian.com' },
  { names: ['Subtext'], site: 'subtext.coffee' },
  { names: ['Luna Coffee'], site: 'enjoylunacoffee.com' },
  // Asia and Australia
  { names: ['Manhattan Coffee'], site: 'manhattancoffeeroasters.com' },
  { names: ['Kurasu'], site: 'kurasu.kyoto' },
  { names: ['Glitch'], site: 'glitchcoffee.com' },
  { names: ['Ona Coffee'], site: 'onacoffee.com.au' },
  { names: ['Market Lane'], site: 'marketlane.com.au' },
  { names: ['Rumble'], site: 'rumblecoffee.com.au' },
]

/** The list as the prompt gives it: one line, name and site. */
export const ROASTERS_LINE = ROASTERS.map((r) => `${r.names[0]} ${r.site}`).join('; ')

/**
 * The listed site of the first roaster named in any of these, or "".
 * Whole words for Latin names, so "Heart Coffee" is not found in
 * "Heartland Coffee"; Hebrew as a plain substring, since \b knows only
 * ASCII word characters.
 */
export function listedSite(...texts: (string | null | undefined)[]): string {
  const said = texts.filter((t): t is string => typeof t === 'string' && t.trim() !== '').join(' \n ')
  if (!said) return ''
  for (const roaster of ROASTERS) {
    for (const name of roaster.names) {
      const found = /[A-Za-z]/.test(name)
        ? new RegExp(`(^|[^A-Za-z0-9])${name.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}($|[^A-Za-z0-9])`, 'i').test(said)
        : said.includes(name)
      if (found) return roaster.site
    }
  }
  return ''
}
