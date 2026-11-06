/**
 * The coffee, found by asking the roaster's shop from this phone.
 *
 * The suggester looks a coffee up on the roaster's own shop before designing
 * a recipe (supabase/functions/suggest-brew/online.ts and shops.ts). Some
 * shops refuse requests from Supabase's servers: Unico answered 403 to both
 * of its search addresses on 2026-11-06. To the same shop a phone is
 * somebody browsing, and WooCommerce's Store API lets any page read its
 * answers (`access-control-allow-origin: *`), so the phone asks instead and
 * sends what it found along with the request for the recipe.
 *
 * WooCommerce only. Shopify's product search sends no such header, so a
 * page cannot read it; those shops are asked by the function, which they do
 * not refuse. A shop that is neither, refuses, or has no match leaves this
 * null, and the function looks the coffee up itself as it always did.
 *
 * The matching is the function's (shops.ts), copied because the app's build
 * cannot reach supabase/: one word at a time, since WooCommerce searches the
 * phrase and "El Diviso Ombligon" finds nothing where "Ombligon" finds it;
 * and every product scored by how much of the coffee's name its title holds,
 * which is what tells El Diviso Ombligón from El Diviso Gesha. Keep the two
 * in step: a change to the scoring belongs in both files.
 *
 * What the shop learns is what anyone searching its site would: one word,
 * from this phone.
 */

const MAX_QUERIES = 3
const TIMEOUT_MS = 5000
const MAX_FACTS = 1500

const COMMON = new Set([
  'coffee', 'specialty', 'speciality', 'single', 'origin', 'blend', 'roast', 'roasters', 'roastery',
  'light', 'medium', 'dark', 'filter', 'espresso', 'natural', 'washed', 'honey', 'anaerobic', 'process',
  'lot', 'the', 'and', 'with', 'from', 'by', 'de', 'la', 'el', 'los', 'las', 'del', 'farm', 'finca',
])

export interface ShopFind {
  facts: string
  source: string
}

function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9֐-׿]+/)
    .filter(Boolean)
}

function distinctive(name: string): string[] {
  return [...new Set(words(name).filter((w) => w.length >= 4 && !COMMON.has(w)))].sort((a, b) => b.length - a.length)
}

export function score(title: string, name: string): number {
  const wanted = new Set(words(name).filter((w) => !COMMON.has(w)))
  const marks = new Set(distinctive(name))
  const have = words(title).filter((w) => !COMMON.has(w))
  const matched = have.filter((w) => wanted.has(w))
  if (matched.length < Math.min(2, wanted.size) || !matched.some((w) => marks.has(w))) return 0
  return matched.length - 0.1 * (have.length - matched.length)
}

/** HTML to plain text, short. DOMParser rather than patterns: the phone has one, and it reads entities properly. */
function plain(html: string): string {
  const withBreaks = html.replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, '\n$&')
  const text = new DOMParser().parseFromString(withBreaks, 'text/html').body.textContent ?? ''
  return text.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, MAX_FACTS)
}

/** One search of a WooCommerce shop, or null when it is not one, or will not answer. */
async function query(site: string, term: string): Promise<{ name: string; permalink: string; html: string }[] | null> {
  try {
    const res = await fetch(
      `https://${site}/wp-json/wc/store/v1/products?search=${encodeURIComponent(term)}&per_page=8`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' },
    )
    if (!res.ok) return null
    const data: unknown = await res.json()
    if (!Array.isArray(data)) return null
    return data
      .filter((p) => p && typeof p.name === 'string' && typeof p.permalink === 'string')
      .map((p) => ({
        name: p.name as string,
        permalink: p.permalink as string,
        html: `${typeof p.short_description === 'string' ? p.short_description : ''}\n${typeof p.description === 'string' ? p.description : ''}`,
      }))
  } catch {
    return null
  }
}

/** The coffee in the roaster's WooCommerce shop, or null. Never throws. */
export async function findInShop(site: string, name: string, terms: string[]): Promise<ShopFind | null> {
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site) || !name.trim()) return null
  const tries = [...new Set([...terms.map((t) => t.trim()).filter(Boolean), ...distinctive(name)])].slice(0, MAX_QUERIES)
  let best: { name: string; permalink: string; html: string; points: number } | null = null
  for (const term of tries) {
    const products = await query(site, term)
    if (products === null) return null
    for (const product of products) {
      const points = score(plain(product.name), name)
      if (points > 0 && (!best || points > best.points)) best = { ...product, points }
    }
    if (best && best.points >= words(name).filter((w) => !COMMON.has(w)).length) break
  }
  if (!best) return null
  const facts = plain(best.html)
  return facts ? { facts, source: best.permalink } : null
}
