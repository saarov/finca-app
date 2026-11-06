/**
 * The coffee, looked up on the roaster's own site while the recipe is
 * designed.
 *
 * A bag says what fits on a bag, and what was saved about a coffee is what
 * somebody bothered to type. The roaster's page for it usually says more:
 * the process in detail, the variety, the altitude, how dark it went, and
 * often how the roaster brews it themselves. So the recipe call may search
 * the web, up to three times, and is asked to look on the roaster's site
 * first and to use what it finds — and then to say what it found, in
 * `online`, so the sheet can tell the person the recipe leans on it.
 *
 * In the recipe call, not a call of its own before it like the grinder's.
 * The grinder is known before anything is asked; the coffee is often not,
 * since for a photo its roaster is only known once the label has been read,
 * and that happens inside this call. One call also means one wait.
 *
 * Not kept. A grinder's scale is looked up once and kept on its row; a
 * coffee could be too, on the shelf, and would save the search next time,
 * but that is a column and a decision of its own. For now it is looked up
 * each time it is asked about.
 *
 * The roaster's site is asked for as an order of searches, not a preference.
 * Asked only to look there "first", the first real try took a shop's listing
 * that the first search turned up and stopped: Onyx's Geometry came back from
 * gocoffeego.com with Onyx's own page a search away. So it is: the roaster
 * and coffee by name, taking the roaster's own page if it is in the results;
 * then the roaster's domain with `site:`; and a shop only after both, said so.
 *
 * Even as an order, the second step was skipped: one search, a shop's page,
 * done, in 12 s. A plain search for Onyx's Geometry turns up only shops; a
 * search of onyxcoffeelab.com finds Onyx's own page at once. So it is
 * checked, not asked for (`recheckOnline`): Claude names the roaster's
 * domain, and an answer whose page is on another site is sent back once,
 * with the `site:` search spelled out, while searches remain. That turn is
 * only paid for when the first answer settled for a shop, and it is dear:
 * the second turn re-reads the first one's pages, and Geometry took 36 s
 * and 74k input tokens that way. So the prompt asks for the `site:` search
 * first, when the domain is known, and the check is only a backstop. With
 * that, Geometry came from onyxcoffeelab.com in one turn and one search:
 * 14 s in the function, 26k tokens in. A suggestion with no search at all
 * was five to ten seconds; the search is most of the difference, and
 * keeping what was found on the shelf coffee is what would take it away.
 *
 * All of that rested on a mistake, found on 2026-11-06: the search ignores a
 * `site:` written into the query. Geometry came from Onyx in one search
 * because Onyx's pages rank anyway, not because of the operator. The send-
 * back now holds the turn's searches to the domain itself (`onlyDomain` in
 * callTool), and the prompt no longer asks for `site:`.
 *
 * A small roaster may only be findable by its address. Unico's site is
 * unicoffee.co.il, and no plain search for it, in English or Hebrew, by the
 * roaster or by the coffee, returned a page of it (2026-11-06): directories,
 * Instagram, other Unicos. Only a search held to unicoffee.co.il did. Claude knows
 * DAK's domain and not Unico's, which is the whole difference between the
 * two screenshots. So a web address shown in the screenshot, or typed, is
 * read as the roaster's site and searched first.
 *
 * Each call logs one line (`suggest` in the function logs): turns, searches,
 * tokens, time, and whether it was sent back. Counts only.
 *
 * What is trusted: the label and what they saved win where a page disagrees,
 * and only this exact coffee counts (not a different lot or a similar one).
 * The link is the one thing that is checked rather than asked for: it is
 * kept only if it is one of the pages the searches really returned
 * (`sources` from callTool), so a remembered or made-up address never
 * reaches the phone. A find with no such link is still passed on, without
 * one; a find with no search behind it at all is not a find.
 *
 * `online` is a required object of a boolean and two strings, none of them
 * nullable, so the tool stays at its sixteen union-typed fields (see
 * cups.ts); "nothing found" is false and two empty strings.
 */

import type { CallUsage, Recheck } from '../_shared/common.ts'
import { ROASTERS_LINE, listedSite } from './roasters.ts'

/** How many searches one suggestion may make. */
export const SEARCHES = 3

/**
 * How many pages it may open. Two: the roaster's list of coffees, then the
 * coffee's own page from a link on it. A coffee too new to be indexed is
 * only reachable that way (Unico's El Diviso Ombligón, 2026-11-06: no search
 * held to unicoffee.co.il returned its page; the specialty-coffee category
 * page, which the search did return, links to it).
 */
export const FETCHES = 2

export const ONLINE_PROPERTY = {
  type: 'object',
  description:
    'What you found online about this exact coffee and used in the recipe. found false, with summary and source both "", if you did not search, found nothing about this coffee, or found only a different lot or a similar coffee.',
  properties: {
    found: { type: 'boolean' },
    summary: {
      type: 'string',
      description:
        'One or two short sentences to them ("you"), at most 220 characters: what the page told you that the label or their notes did not, and how it changed the recipe. "" when found is false. No markdown, no URL.',
    },
    source: {
      type: 'string',
      description: 'The URL of the page it came from, exactly as the search returned it. "" when found is false.',
    },
    roaster_site: {
      type: 'string',
      description:
        'The roaster\'s own website, as a bare domain ("onyxcoffeelab.com"), when you know it or can read it in the photo (an address bar, a link, a footer); "" when you do not. Not a shop or marketplace that sells their coffee. Fill it even when you found nothing: it is where the next search will look.',
    },
  },
  required: ['found', 'summary', 'source', 'roaster_site'],
}

export const ONLINE_PROMPT = `

Looking it up:
- Some roasters' own websites, so you need not know or guess them: ${ROASTERS_LINE}. For a roaster on this list, that is its site: put it in "roaster_site".
- When the photo, the coffee they chose or their words name a particular coffee, look it up before designing, on the roaster's own website. In this order, and stop as soon as you have the roaster's page:
  0. If the screenshot shows a web address (the browser's address bar, a link, the page's footer) or they wrote one, that is the roaster's website, even if it is not the address you would have guessed from the roaster's name. Put it in "roaster_site". A small roaster is often only findable this way.
  1. Search for the roaster and the coffee by name, and take the roaster's own page from the results if it is there (their domain, not a shop or marketplace selling their coffee). A plain search for a well-known coffee mostly turns up shops selling it.
  2. If that did not give you the roaster's own page, answer anyway with "roaster_site" filled in when you know it: you will then be given a search held to that site. Writing "site:" into a query does nothing.
  3. If a search turns up the roaster's own site but not this coffee's page (a new coffee is often not found by search yet), open the roaster's page that lists their coffees with web_fetch, and follow its link to this coffee. Up to ${FETCHES} pages.
  4. Only if the roaster's site has no page for it, use a shop's or importer's listing for this coffee, and say in "online" that it was a shop's listing.
- A photo or screenshot of the roaster's page is a reason to search, not a reason to skip it: one screen of a page rarely shows all of it, and the rest (altitude, the roaster's own brew guide) is what is worth finding. If the page or label is in another language, Hebrew say, search in that language too, with the coffee's name as it is written there.
- Look for what the label or their notes leave out — process, variety, altitude, roast level, tasting notes — and any brewing advice the roaster gives. Up to ${SEARCHES} searches. Do not search when there is no particular coffee to find (a style of cup, a bare origin).
- Only this exact coffee counts. A different lot, year or roaster's version of it is not it.
- Where a page and the label or what they saved disagree, trust the label and what they saved.
- A coffee you could not place from what they gave counts as enough to go on once a search finds its page.
- Use what you find in the recipe, and fill "online": what you found and how it shaped the recipe, and the page's URL.`

/**
 * Sends an answer back, once, in one of two cases. Null to accept it.
 *
 * Never looked: a photo of a bag or of a roaster's page, a recipe given, and
 * not one search made. A screenshot of the page itself turned out to be the
 * case most likely to be answered unsearched (Unico, 2026-11-06: one turn,
 * no searches, 22 s), as if having a screen of the page were having the page,
 * where a DAK screenshot the same way had been looked up. The prompt says a
 * screenshot is no substitute; this is the backstop, for photos only, since
 * a photo always names a particular coffee and words or a saved coffee may
 * not. The second turn re-reads only the photo and the prompt, so it costs a
 * turn's wait and not the 74k tokens a re-read of searched pages does.
 *
 * Not on the roaster's site: the roaster's domain known, and the answer
 * either found nothing or settled for a page elsewhere (a shop's). Sent back
 * with its searches held to that domain (`onlyDomain`), since a `site:` in
 * the query does nothing. This is the one that finds a small roaster: no
 * plain search reaches unicoffee.co.il, and one held to it finds the coffee's
 * page at once. It costs a second turn that re-reads the first one's pages,
 * so roughly double the tokens, and only when the first turn missed.
 *
 * If both apply, never looked and the site known, the first send-back is
 * held to the site as well; there is only ever one.
 *
 * Which site: the one roasters.ts lists for the roaster, when it lists it,
 * over the one Claude named, which may be a guess. The roaster is the one
 * saved on the shelf (`savedRoaster`) or read off the label; never matched
 * in what they typed, where "single origin" would find Origin Coffee.
 */
export function recheckOnline(savedRoaster: string | null) {
  return (input: Record<string, unknown>, used: CallUsage): Recheck | null => decide(input, used, savedRoaster)
}

function decide(input: Record<string, unknown>, used: { searches: number }, savedRoaster: string | null): Recheck | null {
  if (input.verdict !== 'ok') return null
  const online = input.online as { found?: unknown; source?: unknown; roaster_site?: unknown } | undefined
  const label = input.label as { roaster?: unknown } | null | undefined
  const site =
    listedSite(savedRoaster, typeof label?.roaster === 'string' ? label.roaster : null) ||
    domainOf(typeof online?.roaster_site === 'string' ? online.roaster_site : '')
  const photo = input.photo_shows === 'coffee_bag' || input.photo_shows === 'coffee_page'
  if (photo && used.searches === 0) {
    return {
      message: site
        ? `You did not look this coffee up. Search for it now; your searches are limited to ${site}, the roaster's site. Use the coffee's name as the label or page writes it, and in English. If nothing turns up, keep the recipe and say nothing was found. Then answer with the suggest_recipe tool again.`
        : `You did not look this coffee up. Before settling, search for it as "Looking it up" says: on the roaster's own site first, in the language of the label or page as well as in English. If nothing turns up, keep the recipe and say nothing was found. Then answer with the suggest_recipe tool again.`,
      onlyDomain: site || undefined,
    }
  }
  if (!site) return null
  const page = online?.found === true ? domainOf(typeof online.source === 'string' ? online.source : '') : ''
  if (page && (page === site || page.endsWith(`.${site}`))) return null
  const what = page ? `That page is on ${page}, not the roaster's own site.` : 'You found nothing about this coffee yet.'
  return {
    message: `${what} Search the roaster's own site for it now; your searches and fetches are limited to ${site}. Try the coffee's name as the label or page writes it, and in English. If the search shows their list of coffees but not this one, fetch that list and follow its link to this coffee. If their site has a page for this coffee, use it; if not, keep what you had${page ? " and say it was a shop's listing" : ''}. Then answer with the suggest_recipe tool again.`,
    onlyDomain: site,
  }
}

/** A bare domain from a URL or a domain as written, without "www.". "" if it is neither. */
function domainOf(value: string): string {
  const text = value.trim().toLowerCase()
  if (!text) return ''
  try {
    return new URL(text.includes('://') ? text : `https://${text}`).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * `online` as it may go to the phone: a find with its summary, and its link
 * only when the searches really returned it; otherwise nothing at all.
 */
export function settleOnline(suggestion: Record<string, unknown>, sources: string[]): void {
  const raw = suggestion.online as { found?: unknown; summary?: unknown; source?: unknown } | undefined
  delete suggestion.online
  if (!raw || raw.found !== true || sources.length === 0) return
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 300) : ''
  if (!summary) return
  const source = typeof raw.source === 'string' ? raw.source.trim() : ''
  const searched = new Set(sources.map(normal))
  suggestion.online = { summary, source: source && searched.has(normal(source)) ? source : '' }
}

/** A URL compared without its fragment or a trailing slash, which a quote can add or drop. */
function normal(url: string): string {
  return url.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()
}
