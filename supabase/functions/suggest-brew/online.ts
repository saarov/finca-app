/**
 * The coffee, looked up on the roaster's own site before the recipe is
 * designed.
 *
 * A bag says what fits on a bag, and what was saved about a coffee is what
 * somebody bothered to type. The roaster's page for it usually says more:
 * the process in detail, the variety, the altitude, how dark it went, and
 * often how the roaster brews it themselves. So before the recipe is asked
 * for, a separate, cheap call finds the coffee's page and reads a few facts
 * off it; the recipe call is handed those facts and searches nothing itself.
 *
 * Why two calls. Until 2026-11-06 the recipe call did its own searching, on
 * Sonnet, and every page a search returned was input to it: a suggestion that
 * searched cost about 30k input tokens where one that did not cost 11k, and a
 * miss sent back for a second look about 80k, since the second turn reads the
 * first one's pages again. A day of trying to find one Unico coffee ran the
 * account dry. Reading pages for facts is extraction, which Haiku 5.5 does at
 * a twentieth of the price (LOOKUP_MODEL in _shared/common.ts), so the lookup
 * is Haiku's, second look and all, and the recipe call is back to its 11k.
 * The searches themselves are paid per search whatever the model, so there
 * are two on the first try and one on the second look, not three and three.
 *
 * The cost is time: two calls in a row rather than one. The lookup is short
 * (low effort, a small answer), and when there is nothing to look up (a
 * style of cup, a bare origin) it answers without searching.
 *
 * What was learnt finding coffees, all of it on 2026-11-06 and all of it
 * kept here:
 *
 * - The roaster's own page, not a shop's. A plain search for a well-known
 *   coffee mostly turns up shops (Onyx's Geometry came back from
 *   gocoffeego.com with Onyx's page a search away). So an answer resting on
 *   a page off the roaster's site is sent back once to look there.
 * - `site:` in a query does nothing: "site:unicoffee.co.il Ethiopia Sidamo"
 *   returns what the plain query does. A search is held to one site only by
 *   the tool's own `allowed_domains`, which is how the second look is held
 *   (`onlyDomain` in callTool).
 * - A small roaster cannot be found by name. No search for Unico, in English
 *   or Hebrew, returned a page of unicoffee.co.il; held to it, the first
 *   search found the coffee. Hence the list in roasters.ts, the address read
 *   off a screenshot, and the domain the lookup names when it knows it.
 * - A screenshot of the page is not the page. Asked to look a coffee up, the
 *   model sometimes took a screenshot of the roaster's page as having looked
 *   (one turn, no searches); an answer that names a coffee and searched
 *   nothing is sent back once.
 * - A coffee too new to be indexed is not found by any search. Unico's El
 *   Diviso Ombligón had no result even held to unicoffee.co.il, while the
 *   category page that links to it did. So the lookup may open pages too
 *   (FETCHES): the roaster's list, then the coffee from its link. The fetch
 *   tool only opens addresses already in the conversation, which is exactly
 *   that route.
 *
 * What is trusted: the label and what they saved win where a page disagrees,
 * and only this exact coffee counts (not a different lot or a similar one).
 * The link is checked rather than asked for: it is kept only if it is one of
 * the pages the lookup really saw (`sources` from callTool), so a remembered
 * or made-up address never reaches the phone. A find with no such link is
 * passed on without one; a find with no page behind it at all is not a find.
 * If the lookup fails for any reason, the recipe is designed without it: a
 * lookup is an extra, never a reason for a suggestion to fail.
 *
 * Not kept. A grinder's scale is looked up once and kept on its row; a coffee
 * could be too, on the shelf, and would save the lookup next time, but that
 * is a column and a decision of its own.
 *
 * Each lookup logs one line (`lookup` in the function logs): turns, searches,
 * fetches, tokens, time, whether it was sent back and whether it found the
 * coffee. Counts only.
 */

import { LOOKUP_MODEL, callTool } from '../_shared/common.ts'
import type { CallUsage, Recheck } from '../_shared/common.ts'
import { ROASTERS_LINE, listedSite } from './roasters.ts'

/** Searches on the lookup's first try. The second look gets one, held to one site. */
export const SEARCHES = 2

/**
 * How many pages the lookup may open. Two: the roaster's list of coffees,
 * then the coffee's own page from a link on it.
 */
export const FETCHES = 2

/** What the lookup reports. Plain strings throughout, "" for nothing. */
const LOOKUP_TOOL = {
  name: 'report_coffee',
  description: "Report what the roaster's page says about this coffee.",
  input_schema: {
    type: 'object',
    properties: {
      coffee: {
        type: 'string',
        description:
          'The particular coffee, as "<roaster> <coffee>" ("Unico Colombia El Diviso Ombligón"); "" when they gave no particular coffee to find (a style of cup, a bare origin, a photo of something else).',
      },
      roaster: { type: 'string', description: 'The roaster as the label or they name it; "" if none.' },
      roaster_site: {
        type: 'string',
        description:
          'The roaster\'s own website as a bare domain ("onyxcoffeelab.com"): from the list, read off the screenshot (an address bar, a link, a footer), or known; "" if none of those. Not a shop that sells their coffee. Fill it even when you found nothing: it is where the next search will look.',
      },
      found: { type: 'boolean', description: 'True only if you found a page about this exact coffee.' },
      facts: {
        type: 'string',
        description:
          'What that page says that is useful for brewing it, as short plain lines, at most 600 characters: process, variety, altitude, roast level, tasting notes, and any brewing advice the roaster gives. Only what the page says; nothing from memory. "" when found is false.',
      },
      source: {
        type: 'string',
        description: 'The URL of that page, exactly as the search or fetch returned it. "" when found is false.',
      },
      shop: {
        type: 'boolean',
        description: "True when the page is a shop's or importer's listing rather than the roaster's own.",
      },
    },
    required: ['coffee', 'roaster', 'roaster_site', 'found', 'facts', 'source', 'shop'],
  },
}

const LOOKUP_PROMPT = `Someone is about to brew a coffee and wants a recipe for it. Your job is only to find what the roaster's own website says about this exact coffee, and report it with the report_coffee tool. Do not design a recipe.

What they gave: {given}

Some roasters' own websites, so you need not know or guess them: ${ROASTERS_LINE}.

How to look:
- If they gave no particular coffee (a style of cup, a bare origin, a photo that is not a coffee bag or a coffee's page), report coffee "" and do not search.
- If the photo shows a web address (an address bar, a link, a footer), that is the roaster's site, even if not the one you would guess.
- Search for the roaster and the coffee by name, in the label's language if it is not English as well as in English, and take the roaster's own page if it is in the results. Writing "site:" into a query does nothing.
- If the results show the roaster's site but not this coffee's page (a new coffee is often not found by search yet), open the roaster's page that lists their coffees with web_fetch and follow its link to this coffee.
- A photo or screenshot of the page is a reason to look, not a reason to skip it: one screen rarely shows the whole page.
- If you could not reach the roaster's page, report anyway, with roaster_site filled in when you know it: you will be given a search held to that site.
- Only this exact coffee counts; a different lot, year or roaster's version of it is not it. Use a shop's listing only if the roaster has no page for it, and say so.
- Report only what a page you saw says.`

/** The lookup's answer as the recipe call is given it. */
export interface Lookup {
  facts: string
  source: string
  shop: boolean
}

/**
 * Looks the coffee up. Null when there was nothing to find, nothing was
 * found, or the call failed: the recipe goes ahead without it either way.
 */
export async function lookUpCoffee(
  apiKey: string,
  given: { image: string | null; mediaType: string; text: string; savedCoffee: Record<string, unknown> | null },
): Promise<Lookup | null> {
  const said = [
    given.savedCoffee ? `A coffee from their shelf: ${JSON.stringify(given.savedCoffee)}` : '',
    given.image ? "A photo: a bag of coffee, or a screenshot of a coffee's page, or something else." : '',
    given.text ? `Their words: """${given.text}"""` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const content: unknown[] = []
  if (given.image) content.push({ type: 'image', source: { type: 'base64', media_type: given.mediaType, data: given.image } })
  content.push({ type: 'text', text: LOOKUP_PROMPT.replace('{given}', said) })
  const savedRoaster = typeof given.savedCoffee?.roaster === 'string' ? given.savedCoffee.roaster : null

  try {
    const answer = await callTool(apiKey, LOOKUP_TOOL, content, {
      model: LOOKUP_MODEL,
      maxTokens: 3000,
      effort: 'low',
      searches: SEARCHES,
      fetches: FETCHES,
      recheck: recheckLookup(savedRoaster),
    })
    if ('failed' in answer) return null
    const found = settleLookup(answer.input, answer.sources)
    console.log('lookup', JSON.stringify({ ...answer.usage, found: Boolean(found) }))
    return found
  } catch (error) {
    console.error('lookup', error instanceof Error ? error.message : String(error))
    return null
  }
}

/**
 * Sends the lookup back, once, in one of two cases. Null to accept it.
 *
 * Never looked: it names a coffee and made no search.
 *
 * Not on the roaster's site: the roaster's domain is known, and it found
 * nothing or settled for a page elsewhere. Sent back with its searches and
 * fetches held to that domain, and one search, which is all one site needs.
 * The domain is the one roasters.ts lists for the roaster when it lists it,
 * over the one the lookup named, which may be a guess. The roaster is the one
 * saved on the shelf or the one the lookup read; never matched in what they
 * typed, where "single origin" would find Origin Coffee.
 */
export function recheckLookup(savedRoaster: string | null) {
  return (input: Record<string, unknown>, used: CallUsage): Recheck | null => decide(input, used, savedRoaster)
}

function decide(input: Record<string, unknown>, used: { searches: number }, savedRoaster: string | null): Recheck | null {
  const coffee = typeof input.coffee === 'string' ? input.coffee.trim() : ''
  if (!coffee) return null
  const site =
    listedSite(savedRoaster, typeof input.roaster === 'string' ? input.roaster : null) ||
    domainOf(typeof input.roaster_site === 'string' ? input.roaster_site : '')
  if (used.searches === 0) {
    return {
      message: site
        ? `You did not look this coffee up. Search for it now; your searches and fetches are limited to ${site}, the roaster's site. If nothing turns up, report that. Then answer with report_coffee again.`
        : "You did not look this coffee up. Search for it now, on the roaster's own site first. If nothing turns up, report that. Then answer with report_coffee again.",
      onlyDomain: site || undefined,
      searches: site ? 1 : SEARCHES,
    }
  }
  if (!site) return null
  const page = input.found === true ? domainOf(typeof input.source === 'string' ? input.source : '') : ''
  if (page && (page === site || page.endsWith(`.${site}`))) return null
  const what = page ? `That page is on ${page}, not the roaster's own site.` : 'You found nothing about this coffee yet.'
  return {
    message: `${what} Look on the roaster's own site now; your searches and fetches are limited to ${site}. If the search shows their list of coffees but not this one, fetch that list and follow its link to this coffee. If their site has no page for it, keep what you had${page ? " and say it was a shop's listing" : ''}. Then answer with report_coffee again.`,
    onlyDomain: site,
    searches: 1,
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
 * The lookup as far as it can be trusted: a find with facts and a page seen
 * behind it, its link only when that page is one it really saw.
 */
export function settleLookup(input: Record<string, unknown>, sources: string[]): Lookup | null {
  if (input.found !== true || sources.length === 0) return null
  const facts = typeof input.facts === 'string' ? input.facts.trim().slice(0, 800) : ''
  if (!facts) return null
  const source = typeof input.source === 'string' ? input.source.trim() : ''
  const seen = new Set(sources.map(normal))
  return { facts, source: source && seen.has(normal(source)) ? source : '', shop: input.shop === true }
}

/** A URL compared without its fragment or a trailing slash, which a quote can add or drop. */
function normal(url: string): string {
  return url.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()
}

/**
 * The recipe tool's `online`: whether the facts were used, and to say so.
 * A required object of a boolean and a string, neither nullable, so the tool
 * stays at its sixteen union-typed fields (see cups.ts).
 */
export const ONLINE_PROPERTY = {
  type: 'object',
  description:
    "Whether you used what was found on the roaster's page. found false, with summary \"\", when nothing was found or you did not use it.",
  properties: {
    found: { type: 'boolean' },
    summary: {
      type: 'string',
      description:
        'One or two short sentences to them ("you"), at most 220 characters: what the page told you that the label or their notes did not, and how it changed the recipe. "" when found is false. No markdown, no URL.',
    },
  },
  required: ['found', 'summary'],
}

/** The paragraph of the recipe request that carries the find. */
export function lookupRequest(lookup: Lookup | null): string {
  if (!lookup) return 'Nothing was found about this coffee online; leave "online" with found false.'
  return `What the ${lookup.shop ? "shop's listing" : "roaster's own page"} says about this coffee, looked up just now. Use it in the recipe; where it and the label or what they saved disagree, trust the label and what they saved. It counts as enough to go on, even where the photo or their words alone would not have been. Fill "online" with what it told you and how it shaped the recipe:\n"""${lookup.facts}"""`
}

/**
 * `online` as it may go to the phone: the recipe's summary of the find, and
 * the lookup's checked link. Nothing when there was no find or it was not used.
 */
export function settleOnline(suggestion: Record<string, unknown>, lookup: Lookup | null): void {
  const raw = suggestion.online as { found?: unknown; summary?: unknown } | undefined
  delete suggestion.online
  if (!lookup || !raw || raw.found !== true) return
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 300) : ''
  if (!summary) return
  suggestion.online = { summary, source: lookup.source }
}
