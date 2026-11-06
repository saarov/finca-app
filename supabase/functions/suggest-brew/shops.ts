/**
 * A coffee, found by asking the roaster's own shop.
 *
 * Most roasters sell through WooCommerce or Shopify, and both answer a
 * product search with plain JSON to anybody: WooCommerce's Store API
 * (`/wp-json/wc/store/v1/products?search=`) and Shopify's predictive search
 * (`/search/suggest.json`). Each answer carries the product's title, its
 * address and its whole description. Asking there costs no tokens and no
 * search fee, takes a fraction of a second, and finds a coffee the day it is
 * listed, where a web search finds it only once it is indexed. On 2026-11-06
 * a web search on Haiku spent 183k tokens and did not find Unico's new El
 * Diviso Ombligón; Unico's Store API returned it for "Ombligon" at once.
 *
 * Which shops answered that day: WooCommerce at Unico and Agrocafe; Shopify
 * at Onyx, La Cabra, Sey and Tim Wendelboe. Nahat and Cafelix are WooCommerce
 * but returned nothing for "coffee" (their products may be named in Hebrew);
 * Friedhats, DAK and Coffeelab run something else. A shop that answers
 * neither way is left to the web search fallback in online.ts.
 *
 * How a coffee is matched. WooCommerce searches the phrase, so "El Diviso
 * Ombligon" found nothing while "Ombligon" alone found it, accent or not. So
 * the search is one distinctive word at a time (the lookup's own terms first,
 * then the name's longest words), at most MAX_QUERIES, and every product
 * returned is scored by how much of the coffee's name its title holds. That
 * is what tells El Diviso Ombligón from El Diviso Gesha, and Ethiopia Sidamo
 * from Unico's green-bean Sidamo: the better match, with fewer words the
 * name does not have, wins. A product that shares fewer than two of the
 * name's words, or none of its distinctive ones, is not taken.
 *
 * The phone has a copy of this matching (src/lib/shopFind.ts), for shops
 * that refuse Supabase's servers and answer a phone; the app's build cannot
 * import from here. A change to the scoring belongs in both files.
 *
 * The address comes from the roaster list, the shelf, or a screenshot read
 * by the model, so it is checked before anything is asked: a plain domain
 * name, never an IP address or a local name, over https only, with a short
 * timeout. The function sends nothing of the person to it, only the words.
 */

/** Queries per shop, and how long each may take. */
const MAX_QUERIES = 3
const TIMEOUT_MS = 5000

/** How much of a description goes to the recipe. */
const MAX_FACTS = 1500

/** Words in nearly every coffee's name, which tell one coffee from another not at all. */
const COMMON = new Set([
  'coffee', 'specialty', 'speciality', 'single', 'origin', 'blend', 'roast', 'roasters', 'roastery',
  'light', 'medium', 'dark', 'filter', 'espresso', 'natural', 'washed', 'honey', 'anaerobic', 'process',
  'lot', 'the', 'and', 'with', 'from', 'by', 'de', 'la', 'el', 'los', 'las', 'del', 'farm', 'finca',
])

export interface ShopFind {
  title: string
  facts: string
  source: string
}

/** A domain that may be asked: a plain public name, nothing local, no address. */
export function askable(site: string): boolean {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site)) return false
  if (/^[0-9.]+$/.test(site)) return false
  return !/(^|\.)(localhost|local|internal|lan|home|arpa|test|example|invalid)$/.test(site)
}

/** Lowercase, accents off, letters and digits only. Hebrew letters stay. */
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9֐-׿]+/)
    .filter(Boolean)
}

/** The words that set this coffee apart, longest first. */
function distinctive(name: string): string[] {
  return [...new Set(words(name).filter((w) => w.length >= 4 && !COMMON.has(w)))].sort((a, b) => b.length - a.length)
}

/** How well a product's title matches the coffee's name, or 0 for not at all. */
export function score(title: string, name: string): number {
  const wanted = new Set(words(name).filter((w) => !COMMON.has(w)))
  const marks = new Set(distinctive(name))
  const have = words(title).filter((w) => !COMMON.has(w))
  const matched = have.filter((w) => wanted.has(w))
  if (matched.length < Math.min(2, wanted.size) || !matched.some((w) => marks.has(w))) return 0
  return matched.length - 0.1 * (have.length - matched.length)
}

/** HTML to plain text, short. */
function plain(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
    .slice(0, MAX_FACTS)
}

/**
 * What each request to a shop came back as, for the lookup's log line: an
 * HTTP status, "html" for a page where JSON was asked for, or the error's
 * name. Counts and codes only. It is how a shop that answers from here but
 * not from Supabase's servers shows itself.
 */
export type Trace = string[]

async function getJson(url: string, trace: Trace): Promise<unknown> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; Finca coffee app)' },
    })
    const json = (res.headers.get('content-type') ?? '').includes('json')
    trace.push(res.ok && !json ? `${res.status} html` : String(res.status))
    if (!res.ok || !json) return null
    return await res.json()
  } catch (error) {
    trace.push(error instanceof Error ? error.name : 'error')
    return null
  }
}

/**
 * One query, either kind of shop: the products it returned, as title,
 * description and address. Null when neither kind of shop answered at all,
 * which is a site not worth asking a second word.
 */
async function query(site: string, term: string, trace: Trace): Promise<{ title: string; html: string; url: string }[] | null> {
  const q = encodeURIComponent(term)
  const woo = await getJson(`https://${site}/wp-json/wc/store/v1/products?search=${q}&per_page=8`, trace)
  if (Array.isArray(woo)) {
    return woo
      .filter((p) => p && typeof p.name === 'string' && typeof p.permalink === 'string')
      .map((p) => ({
        title: plain(p.name),
        html: `${typeof p.short_description === 'string' ? p.short_description : ''}\n${typeof p.description === 'string' ? p.description : ''}`,
        url: p.permalink,
      }))
  }
  const shopify = (await getJson(
    `https://${site}/search/suggest.json?q=${q}&resources%5Btype%5D=product&resources%5Blimit%5D=8`,
    trace,
  )) as { resources?: { results?: { products?: unknown[] } } } | null
  const products = shopify?.resources?.results?.products
  if (!Array.isArray(products)) return null
  return products
    .filter((p): p is { title: string; url: string; body?: string } => {
      const r = p as { title?: unknown; url?: unknown }
      return typeof r.title === 'string' && typeof r.url === 'string'
    })
    .map((p) => ({
      title: p.title,
      html: typeof p.body === 'string' ? p.body : '',
      url: `https://${site}${p.url.split('?')[0]}`,
    }))
}

/**
 * The coffee on the roaster's shop, or null: not a shop that answers, or no
 * product close enough to the name.
 */
export async function findInShop(site: string, name: string, terms: string[], trace: Trace = []): Promise<ShopFind | null> {
  if (!askable(site) || !name.trim()) return null
  const tries = [...new Set([...terms.map((t) => t.trim()).filter(Boolean), ...distinctive(name)])].slice(0, MAX_QUERIES)
  let best: { title: string; html: string; url: string; points: number } | null = null
  for (const term of tries) {
    const products = await query(site, term, trace)
    if (products === null) return null
    for (const product of products) {
      const points = score(product.title, name)
      if (points > 0 && (!best || points > best.points)) best = { ...product, points }
    }
    // A match on every word the name has is as good as it gets.
    if (best && best.points >= words(name).filter((w) => !COMMON.has(w)).length) break
  }
  if (!best) return null
  const facts = plain(best.html)
  return facts ? { title: best.title, facts, source: best.url } : null
}
