/**
 * The coffee, looked up on the roaster's own site before the recipe is
 * designed.
 *
 * A bag says what fits on a bag, and what was saved about a coffee is what
 * somebody bothered to type. The roaster's page for it usually says more:
 * the process in detail, the variety, the altitude, how dark it went, and
 * often how the roaster brews it themselves. So before the recipe is asked
 * for, the coffee is found and a few facts read off its page; the recipe
 * call is handed those facts and searches nothing itself.
 *
 * In three steps, cheapest first:
 *
 * 1. Read which coffee it is. A photo or words go to Haiku 5.5 with no tools
 *    at all (a couple of thousand tokens): the coffee's name, the roaster,
 *    a web address if the screenshot shows one, and a few words to search
 *    the shop with. A coffee from the shelf with nothing else needs no call.
 * 2. Ask the roaster's shop (shops.ts), when its site is known: from the
 *    list in roasters.ts, the shelf's roaster, or the screenshot. Most shops
 *    are WooCommerce or Shopify and answer a product search with the whole
 *    description, for no tokens and no search fee.
 * 3. Only if no shop answered, one web search on Haiku, held to the
 *    roaster's site when it is known. No second look and no opening pages:
 *    those are what made a lookup cost what it did.
 *
 * Why it is built this way, all of it found on 2026-11-06. The recipe call
 * used to search for itself, on Sonnet, and every page a search returned was
 * input to it: a suggestion that searched cost about 30k tokens where one
 * that did not cost 11k, and a miss sent back for a second look about 80k,
 * since the second turn reads the first one's pages again. A day of trying
 * to find one Unico coffee ran the account dry. Moving the same searching
 * to Haiku did not save it: one lookup with a second look and two opened
 * pages read 183k tokens, past Haiku's 100k price break, and still missed,
 * because the coffee (Unico's El Diviso Ombligón) was too new to be indexed
 * at all. Unico's own shop returned it for one word in a second. So the
 * shop is asked first, and the web is a small fallback.
 *
 * Things learnt finding coffees on the web, kept for the fallback and for
 * whoever widens it: a search for a well-known coffee mostly turns up shops
 * that sell it, not the roaster (Onyx's Geometry); `site:` written into a
 * query does nothing, and only the tool's `allowed_domains` holds a search to
 * one site; a small roaster is not found by its name at all (Unico); and a
 * screenshot of the page was sometimes taken as having looked.
 *
 * What is trusted: the label and what they saved win where a page disagrees,
 * and only this exact coffee counts. A shop's answer is the shop's own
 * product, matched by name (shops.ts). A web find's link is kept only if it
 * is one of the pages the search really returned (`sources` from callTool),
 * so a remembered or made-up address never reaches the phone. If any step
 * fails, the recipe is designed without the lookup: it is an extra, never a
 * reason for a suggestion to fail.
 *
 * Not kept. A grinder's scale is looked up once and kept on its row; a coffee
 * could be too, on the shelf, and would save even this, but that is a column
 * and a decision of its own.
 *
 * Each lookup logs one line (`lookup` in the function logs): which step
 * found it or that none did, tokens, searches and time. Counts only.
 */

import { LOOKUP_MODEL, callTool } from '../_shared/common.ts'
import { ROASTERS_LINE, listedSite } from './roasters.ts'
import { askable, findInShop } from './shops.ts'

/** What reading the photo or words reports. */
const READ_TOOL = {
  name: 'read_coffee',
  description: 'Say which coffee this is.',
  input_schema: {
    type: 'object',
    properties: {
      coffee: {
        type: 'string',
        description:
          'The coffee\'s name as the label or page gives it, in English letters: origin, farm or lot, variety ("Colombia El Diviso Ombligón", "Ethiopia Sidamo"). Not the roaster. "" when no particular coffee is named (a style of cup, a bare origin, a photo of something else).',
      },
      roaster: { type: 'string', description: 'The roaster, as the label or they name it; "" if none.' },
      roaster_site: {
        type: 'string',
        description:
          'The roaster\'s own website as a bare domain ("onyxcoffeelab.com"), only if the photo shows it (an address bar, a link, a footer) or it is on the list; "" otherwise. Do not guess.',
      },
      terms: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Up to three single words or short names to search the roaster\'s shop for this coffee, most distinctive first: the farm, lot or variety rather than the country ("Ombligón", "Diviso"), as the label spells them; add the Hebrew spelling if the label is in Hebrew. Empty when coffee is "".',
      },
    },
    required: ['coffee', 'roaster', 'roaster_site', 'terms'],
  },
}

const READ_PROMPT = `Someone wants a recipe for a coffee. Say which coffee it is, with the read_coffee tool. Only read what is in front of you: do not look anything up and do not design a recipe.

What they gave: {given}

Roasters' own websites, for roaster_site: ${ROASTERS_LINE}.`

/** What the web fallback reports. Plain strings, "" for nothing. */
const REPORT_TOOL = {
  name: 'report_coffee',
  description: "Report what the roaster's page says about this coffee.",
  input_schema: {
    type: 'object',
    properties: {
      found: { type: 'boolean', description: 'True only if a search result is a page about this exact coffee.' },
      facts: {
        type: 'string',
        description:
          'What that page says that is useful for brewing it, as short plain lines, at most 600 characters: process, variety, altitude, roast level, tasting notes, and any brewing advice. Only what the page says; nothing from memory. "" when found is false.',
      },
      source: { type: 'string', description: 'That page\'s URL, exactly as the search returned it. "" when found is false.' },
      shop: { type: 'boolean', description: "True when it is a shop's or importer's listing rather than the roaster's own page." },
    },
    required: ['found', 'facts', 'source', 'shop'],
  },
}

const REPORT_PROMPT = `Find what the roaster says about this exact coffee: {coffee}. Make one web search for it{held}, then report with the report_coffee tool. Only this exact coffee counts, not a different lot or a similar coffee; report only what a search result says. Writing "site:" into the query does nothing.`

/** The lookup's answer as the recipe call is given it. */
export interface Lookup {
  facts: string
  source: string
  shop: boolean
}

/**
 * Looks the coffee up. Null when there was nothing to find, nothing was
 * found, or something failed: the recipe goes ahead without it either way.
 */
/** What was given to identify the coffee by. */
export interface Given {
  image: string | null
  mediaType: string
  text: string
  savedCoffee: Record<string, unknown> | null
}

/** Which coffee it is, as read: its name, roaster, site if known, and words to search a shop for it. */
export interface Identity {
  name: string
  roaster: string
  site: string
  terms: string[]
}

/**
 * Looks the coffee up. Null when there was nothing to find, nothing was
 * found, or something failed: the recipe goes ahead without it either way.
 *
 * `known` is what an earlier call already settled, so it is not done twice:
 * the coffee as read by the phone's read step (`readCoffee`), and what the
 * phone found by asking the shop itself (see index.ts, the read step).
 */
export async function lookUpCoffee(
  apiKey: string,
  given: Given,
  known: { identity?: Identity | null; phoneFound?: Lookup | null } = {},
): Promise<Lookup | null> {
  const started = Date.now()
  const log: Record<string, unknown> = {}
  try {
    let found: Lookup | null
    if (known.phoneFound) {
      log.how = 'phone'
      found = known.phoneFound
    } else {
      // Undefined: not read yet. Null: read, and no particular coffee named.
      const identity = known.identity !== undefined ? known.identity : await readCoffee(apiKey, given, log)
      found = identity ? await findCoffee(apiKey, identity, log) : null
    }
    console.log('lookup', JSON.stringify({ ...log, ms: Date.now() - started, found: Boolean(found) }))
    return found
  } catch (error) {
    console.error('lookup', error instanceof Error ? error.message : String(error))
    return null
  }
}

/**
 * Which coffee it is. A shelf coffee alone is already known; a photo or
 * words are read by Haiku with no tools. Null when no particular coffee is
 * named, or the read failed.
 */
export async function readCoffee(apiKey: string, given: Given, log: Record<string, unknown> = {}): Promise<Identity | null> {
  const saved = given.savedCoffee
  const savedName = typeof saved?.name === 'string' ? saved.name : ''
  const savedRoaster = typeof saved?.roaster === 'string' ? saved.roaster : ''
  let name = savedName
  let roaster = savedRoaster
  let shown = ''
  let terms: string[] = []
  if (given.image || given.text) {
    const said = [
      saved ? `A coffee from their shelf: ${JSON.stringify(saved)}` : '',
      given.image ? "A photo: a bag of coffee, a screenshot of a coffee's page, or something else." : '',
      given.text ? `Their words: """${given.text}"""` : '',
    ]
      .filter(Boolean)
      .join(' ')
    const content: unknown[] = []
    if (given.image) content.push({ type: 'image', source: { type: 'base64', media_type: given.mediaType, data: given.image } })
    content.push({ type: 'text', text: READ_PROMPT.replace('{given}', said) })
    const read = await callTool(apiKey, READ_TOOL, content, { model: LOOKUP_MODEL, maxTokens: 1500, effort: 'low' })
    if ('failed' in read) return null
    log.read = { inputTokens: read.usage.inputTokens, outputTokens: read.usage.outputTokens }
    const r = read.input
    name = savedName || (typeof r.coffee === 'string' ? r.coffee.trim() : '')
    roaster = savedRoaster || (typeof r.roaster === 'string' ? r.roaster.trim() : '')
    shown = typeof r.roaster_site === 'string' ? domainOf(r.roaster_site) : ''
    terms = Array.isArray(r.terms) ? r.terms.filter((t): t is string => typeof t === 'string').slice(0, 3) : []
  }
  if (!name) {
    log.how = 'nothing to find'
    return null
  }
  const site = listedSite(savedRoaster, roaster) || (askable(shown) ? shown : '')
  return { name: name.slice(0, 120), roaster: roaster.slice(0, 80), site, terms: terms.map((t) => t.slice(0, 40)) }
}

/**
 * An identity as the phone sends it back from the read step: only plain
 * strings of sensible length, and a site only if it may be asked. Null for
 * anything else, which means reading again.
 */
export function cleanIdentity(raw: unknown): Identity | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 120) : ''
  if (!name) return null
  const site = typeof r.site === 'string' ? r.site.trim().toLowerCase() : ''
  return {
    name,
    roaster: typeof r.roaster === 'string' ? r.roaster.trim().slice(0, 80) : '',
    site: askable(site) ? site : '',
    terms: Array.isArray(r.terms)
      ? r.terms.filter((t): t is string => typeof t === 'string').slice(0, 3).map((t) => t.slice(0, 40))
      : [],
  }
}

/**
 * What the phone found in the roaster's shop, as far as it is taken: facts
 * of a sensible length, and a link only on the site the read step named.
 * The phone could send anything here, but it can only steer its own recipe
 * with it, so this is about keeping it the right shape, not about trust.
 */
export function cleanPhoneFind(raw: unknown, identity: Identity | null): Lookup | null {
  if (!raw || typeof raw !== 'object' || !identity?.site) return null
  const r = raw as Record<string, unknown>
  const facts = typeof r.facts === 'string' ? r.facts.trim().slice(0, 1500) : ''
  if (!facts) return null
  const source = typeof r.source === 'string' ? r.source.trim() : ''
  let host = ''
  try {
    const url = new URL(source)
    host = url.protocol === 'https:' ? url.hostname.replace(/^www\./, '') : ''
  } catch {
    host = ''
  }
  const onSite = host === identity.site || host.endsWith(`.${identity.site}`)
  return { facts, source: onSite ? source : '', shop: false }
}

/** Finds the coffee: its shop, then one web search. */
async function findCoffee(apiKey: string, identity: Identity, log: Record<string, unknown>): Promise<Lookup | null> {
  const { name, roaster, site, terms } = identity
  // 2. The roaster's shop.
  log.terms = terms.length
  if (site) {
    const trace: string[] = []
    const found = await findInShop(site, name, terms, trace)
    log.shop = trace
    if (found) {
      log.how = 'shop'
      return { facts: found.facts, source: found.source, shop: false }
    }
  }

  // 3. One web search, held to the site when it is known.
  const coffee = [roaster, name].filter(Boolean).join(' ')
  const prompt = REPORT_PROMPT.replace('{coffee}', coffee).replace('{held}', site ? ` (it is held to ${site}, the roaster's site)` : '')
  const answer = await callTool(apiKey, REPORT_TOOL, [{ type: 'text', text: prompt }], {
    model: LOOKUP_MODEL,
    maxTokens: 2000,
    effort: 'low',
    searches: 1,
    onlyDomain: site || undefined,
  })
  if ('failed' in answer) return null
  log.how = 'web'
  log.web = { inputTokens: answer.usage.inputTokens, searches: answer.usage.searches }
  return settleLookup(answer.input, answer.sources)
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
 * A web find as far as it can be trusted: facts with a page seen behind
 * them, its link only when that page is one the search really returned.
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
  return `What the ${lookup.shop ? "shop's listing" : "roaster's own page"} says about this coffee, looked up just now (it may be in another language; read it all the same). Use it in the recipe; where it and the label or what they saved disagree, trust the label and what they saved. It counts as enough to go on, even where the photo or their words alone would not have been. Fill "online" with what it told you and how it shaped the recipe:\n"""${lookup.facts}"""`
}

/**
 * `online` as it may go to the phone: the recipe's summary of the find, and
 * the lookup's link. Nothing when there was no find or it was not used.
 */
export function settleOnline(suggestion: Record<string, unknown>, lookup: Lookup | null): void {
  const raw = suggestion.online as { found?: unknown; summary?: unknown } | undefined
  delete suggestion.online
  if (!lookup || !raw || raw.found !== true) return
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 300) : ''
  if (!summary) return
  suggestion.online = { summary, source: lookup.source }
}
