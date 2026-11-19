import { supabase } from './supabase'
import { askForRecipe } from './brewSuggest'
import { WORK_CUPS, type WorkCoffee, type WorkCup } from './work'

/**
 * The admin's side of Work mode: what the shop has, and adding a coffee from
 * it with recipes written by Claude.
 *
 * Only the admin screen imports this, so it rides in that lazy chunk. Every
 * write goes through the tables' own policies, which let an admin and
 * nobody else write (schema.sql, "Work").
 *
 * ## The shop is read from the phone
 *
 * Unico refuses Supabase's servers (see shopFind.ts) and answers a phone, and
 * WooCommerce's Store API lets any page read it. The specialty category is
 * the list the bar brews from; its id is the shop's, so a renamed category
 * keeps working and a deleted one shows an empty list rather than the whole
 * shop.
 *
 * ## Recipes cost what a suggestion costs
 *
 * Each cup is one ordinary suggestion through suggest-brew, claimed from the
 * same daily allowance, so a coffee is six (the three cups, the double
 * bloom, the iced one, and the 2-cup one at twice the house dose). The house dose is set on what
 * comes back rather than trusted to the prompt: the pours are kept as shares
 * of the last one (`pourStages`), so changing the dose scales the plan and
 * the ratio, the times and the reasons stay true.
 *
 * The grinder is the café's EK43, which is not a row in anybody's grinders:
 * a row would put it on the owner's own Brew tab. So the request names it
 * and carries an id that matches no row, which is what makes the function
 * take the name it was sent over the profile's grinder. How an EK43 is set
 * is looked up on the first and sent back on the rest (`grinder_scale`), so one coffee pays for one lookup at most.
 */

const SHOP = 'unicoffee.co.il'
const SPECIALTY_CATEGORY = 233
export const HOUSE_DOSE_G = 15
const EK43 = 'Mahlkönig EK43'
/** An id that is no grinder's; see above. */
const NO_ROW = '00000000-0000-0000-0000-000000000000'

export interface ShopCoffee {
  shopId: number
  /** As the app will show it: "Kigasali", not the shop's whole title. */
  name: string
  origin: string | null
  process: string | null
  inStock: boolean
  link: string
  /** The shop's description, in plain text, for Claude to design from. */
  facts: string
}

function plain(html: string): string {
  const text = new DOMParser().parseFromString(html.replace(/<(br|\/p|\/li)[^>]*>/gi, '\n$&'), 'text/html').body
    .textContent ?? ''
  return text.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
}

const titleCase = (word: string) =>
  word.length <= 3 && word === word.toUpperCase() && /\d|AA|PB/.test(word)
    ? word
    : word.charAt(0) + word.slice(1).toLowerCase()

/**
 * The shop titles its specialty coffees "Specialty Coffee | COUNTRY | Farm |
 * Variety or process". The farm and the variety are the name; the country is
 * the origin. A title in any other shape is kept whole as the name.
 */
export function readTitle(title: string): { name: string; origin: string | null; process: string | null } {
  const parts = plain(title).split('|').map((part) => part.trim()).filter(Boolean)
  if (parts[0]?.toLowerCase().startsWith('specialty coffee')) parts.shift()
  if (parts.length >= 2 && parts[0] === parts[0].toUpperCase() && !/\s/.test(parts[0])) {
    const origin = titleCase(parts[0])
    const rest = parts.slice(1)
    const processy = /washed|natural|honey|anaerobic|process/i
    const process = rest.length > 1 && processy.test(rest[rest.length - 1]) ? rest.pop()! : null
    return { name: rest.join(' ').slice(0, 60), origin, process }
  }
  return { name: parts.join(' ').slice(0, 60), origin: null, process: null }
}

/** The specialty coffees on the shop, in stock or not. Throws when it cannot be read. */
export async function readShop(): Promise<ShopCoffee[]> {
  const res = await fetch(
    `https://${SHOP}/wp-json/wc/store/v1/products?category=${SPECIALTY_CATEGORY}&per_page=100`,
    { signal: AbortSignal.timeout(10_000), credentials: 'omit' },
  )
  if (!res.ok) throw new Error(`The shop answered ${res.status}.`)
  const data: unknown = await res.json()
  if (!Array.isArray(data)) throw new Error('The shop’s answer was not a list.')
  return data
    .filter((p) => p && typeof p.id === 'number' && typeof p.name === 'string')
    .map((p) => {
      const { name, origin, process } = readTitle(p.name)
      return {
        shopId: p.id as number,
        name,
        origin,
        process,
        inStock: p.is_in_stock !== false,
        link: typeof p.permalink === 'string' ? p.permalink : '',
        facts: plain(`${p.short_description ?? ''}\n${p.description ?? ''}`).slice(0, 1500),
      }
    })
}

/** Everything on the bar's list, hidden ones too, for the admin. Not cached. */
export async function loadWorkCoffees(): Promise<WorkCoffee[]> {
  const { data, error } = await supabase
    .from('work_coffees')
    .select('*, work_recipes(*)')
    .order('position', { ascending: true })
    .order('name', { ascending: true })
  if (error) throw error
  return (data ?? []) as WorkCoffee[]
}

export async function updateWorkCoffee(id: string, patch: Partial<Pick<WorkCoffee, 'listed' | 'in_stock'>>) {
  const { error } = await supabase.from('work_coffees').update(patch).eq('id', id)
  if (error) throw error
}

export async function addWorkCoffee(coffee: ShopCoffee, position: number): Promise<WorkCoffee> {
  const { data, error } = await supabase
    .from('work_coffees')
    .insert({
      shop_id: coffee.shopId,
      name: coffee.name,
      origin: coffee.origin,
      process: coffee.process,
      link: coffee.link || null,
      in_stock: coffee.inStock,
      listed: true,
      position,
    })
    .select('*, work_recipes(*)')
    .single()
  if (error) throw error
  return data as WorkCoffee
}

let ek43Scale: unknown = null

/**
 * Asks Claude for one cup of one coffee and keeps it. Throws a SuggestError
 * with a sentence to show when the function refuses, as the sheet's does.
 */
export async function writeWorkRecipe(coffee: WorkCoffee, facts: string, cup: WorkCup): Promise<void> {
  // The double bloom is not one of the function's cups, which would drop it
  // as unknown, so it is asked for in words: the function's techniques list
  // already has Standout's, and the prompt says to name the one built from.
  const double = cup === 'double'
  const iced = cup === 'iced'
  const two = cup === 'two'
  const dose = two ? HOUSE_DOSE_G * 2 : HOUSE_DOSE_G
  const text = [
    `${coffee.name}${coffee.origin ? `, ${coffee.origin}` : ''}, from Unico (${SHOP}).`,
    `A ${two ? 'two' : 'one'}-cup V60 at a café: ${dose} g of coffee.`,
    double ? 'Build it as the double bloom (Standout Coffee), and call it "Double bloom".' : null,
    iced ? 'Call it "Iced V60".' : null,
    two ? 'Build it as Hoffmann’s V60 at its own size (30 g to 500 g), and call it "2-cup V60".' : null,
    facts,
  ].filter(Boolean).join('\n')
  const data = (await askForRecipe(
    {
      method: 'pourover',
      image: null,
      media_type: 'image/jpeg',
      text,
      saved_coffee: null,
      cup: double || iced || two ? null : cup,
      // The suggester's own Iced button, which asks for the Japanese method.
      ...(iced ? { iced: true } : {}),
      explain: true,
      context: {
        grinder: EK43,
        grinder_id: NO_ROW,
        grinder_scale: ek43Scale,
        grind_format: 'numbers',
        grind_examples: [],
        brews: [],
        shelf: [],
      },
    },
    'text',
  )) as { suggestion?: unknown; grinder_scale?: unknown } | null
  if (data?.grinder_scale) ek43Scale = data.grinder_scale
  const suggestion = data?.suggestion
  if (!suggestion || typeof suggestion !== 'object') throw new Error('Claude sent no recipe.')
  const kept = { ...(suggestion as Record<string, unknown>), dose_g: dose, cup, written_by: 'claude' }
  const { error } = await supabase
    .from('work_recipes')
    .upsert({ coffee_id: coffee.id, cup, suggestion: kept }, { onConflict: 'coffee_id,cup' })
  if (error) throw error
}

/** The cups a coffee has no recipe for yet, in order. */
export function missingCups(coffee: WorkCoffee): WorkCup[] {
  return WORK_CUPS.map((cup) => cup.id).filter((cup) => !coffee.work_recipes.some((r) => r.cup === cup))
}
