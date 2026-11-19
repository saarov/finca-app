import { useEffect, useState, useSyncExternalStore } from 'react'
import { useAuth } from './auth'
import { supabase } from './supabase'
import { cacheOwner } from './readCache'
import { cachedRead } from './db'
import { toSetup } from './brewSuggest'
import { guideFrom } from './brewGuide'
import type { BrewSetup } from './brewSession'

/**
 * Work mode: the Brew tab for brewing behind a bar.
 *
 * It is for brewing V60s behind a bar, with the coffees on the bar and
 * a few recipes for each ready to start, instead of a journal. So Work mode
 * is the Brew tab reduced to that: pick the coffee, pick the cup, Start. V60
 * only, nothing saved, and the Beans and History tabs out of the way.
 *
 * ## Who sees it
 *
 * The coffees and recipes are shared by everyone who works there, which no
 * other rows in the app are: the "Work" block of schema.sql lets an account
 * read them when it has the `cafe` role (or is the admin), and only the
 * admin write them. Settings asks `works_here()` before it shows the switch,
 * the way it asks `is_admin()` before it shows the admin screen: a courtesy,
 * with the policy as the lock.
 *
 * ## The switch is per phone and per account
 *
 * Kept in localStorage with the account it was turned on for, so a phone
 * that someone else signs in on does not open in somebody else's Work mode.
 * It needs no clearing on sign-out for the same reason. The lineup itself
 * goes through the read cache, which is per account and thrown away on
 * sign-out like any other kept read, and is what lets the bar work on the
 * café's patchy wifi.
 *
 * ## A recipe is a suggestion
 *
 * Each recipe is kept as the suggest-brew function's own answer and turned
 * into a setup here with the suggester's code, so a recipe written by hand
 * for the first lineup and one asked of Claude later are the same thing to
 * the app, clamped and checked the same way, with the same notes in the
 * overview.
 */

export type WorkCup = 'clarity' | 'sweetness' | 'body' | 'double' | 'iced' | 'two'
/** `short` is for a row too narrow for the label (see RecipeRow in WorkCard.tsx). */
export const WORK_CUPS: { id: WorkCup; label: string; short?: string }[] = [
  { id: 'clarity', label: 'Clarity' },
  { id: 'sweetness', label: 'Sweetness', short: 'Sweet' },
  { id: 'body', label: 'Body' },
  // Not a cup like the other three but a technique, Standout Coffee's, which
  // the owner wanted at the bar for every coffee. It sits in the same row
  // because to whoever is brewing it is the same choice: which recipe.
  { id: 'double', label: 'Double bloom', short: 'Double' },
  // Brewed onto ice, which comes from the recipe: Work mode has no Iced
  // switch, so the four above are always hot and this one always iced.
  { id: 'iced', label: 'Iced' },
  // The one recipe for more than a cup: Hoffmann's V60 at 30 g, its own
  // recipe rather than another's doubled. A V60 is never made for more than
  // two at the bar, which is why this replaced a 1-to-3 cups stepper.
  { id: 'two', label: '2 cups' },
]

export interface WorkRecipe {
  id: string
  coffee_id: string
  cup: WorkCup
  suggestion: Record<string, unknown>
  updated_at: string
}

export interface WorkCoffee {
  id: string
  shop_id: number | null
  name: string
  origin: string | null
  process: string | null
  roast: string | null
  flavours: string | null
  link: string | null
  /** What the coffee is, in English and Hebrew; absent before the columns existed. */
  about_en?: string | null
  about_he?: string | null
  in_stock: boolean
  listed: boolean
  position: number
  work_recipes: WorkRecipe[]
}

/** The coffees on the bar, each with its recipes in cup order. */
export async function listWorkLineup(): Promise<WorkCoffee[]> {
  const coffees = await cachedRead('work:lineup', async () => {
    const { data, error } = await supabase
      .from('work_coffees')
      .select('*, work_recipes(*)')
      .eq('listed', true)
      .order('position', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw error
    return (data ?? []) as WorkCoffee[]
  })
  const order = WORK_CUPS.map((cup) => cup.id)
  return coffees.map((coffee) => ({
    ...coffee,
    work_recipes: [...coffee.work_recipes].sort((a, b) => order.indexOf(a.cup) - order.indexOf(b.cup)),
  }))
}

/** What a recipe is called on the card: the name Claude, or the hand, gave it. */
export function recipeName(recipe: WorkRecipe): string {
  const name = recipe.suggestion.name
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : 'V60'
}

export function recipeSummary(recipe: WorkRecipe): string {
  const summary = recipe.suggestion.summary
  return typeof summary === 'string' ? summary.trim().slice(0, 400) : ''
}

/** The Brew tab's setup for a recipe, through the suggester's own reading of it. */
export function setupForWorkRecipe(recipe: WorkRecipe): BrewSetup {
  const raw = recipe.suggestion
  const name = recipeName(recipe)
  const setup = toSetup('pourover', raw)
  return {
    ...setup,
    guide: guideFrom(raw, setup, { name, summary: recipeSummary(recipe) }),
    workRecipeId: recipe.id,
  }
}

/* -------------------------------------------------------------------------- */

let answered: { user: string; yes: boolean } | null = null

async function ask(user: string): Promise<boolean> {
  if (answered?.user === user) return answered.yes
  const { data, error } = await supabase.rpc('works_here')
  // A failure says nothing about who is asking, and a database without the
  // function yet (before the schema block) is simply nobody working here.
  if (error) return false
  answered = { user, yes: data === true }
  return answered.yes
}

/** Whether this account works at the café: true or false once known, null while asking. */
export function useWorksHere(): boolean | null {
  const { user } = useAuth()
  const id = user?.id ?? null
  const [yes, setYes] = useState<boolean | null>(() =>
    id === null ? false : answered?.user === id ? answered.yes : null,
  )
  useEffect(() => {
    if (id === null) {
      setYes(false)
      return
    }
    let active = true
    void ask(id).then((answer) => {
      if (active) setYes(answer)
    })
    return () => {
      active = false
    }
  }, [id])
  return yes
}

const KEY = 'finca:work'
const listeners = new Set<() => void>()

function readSwitch(): boolean {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return false
    const saved = JSON.parse(raw) as { user?: string; on?: boolean }
    const owner = cacheOwner()
    return saved.on === true && !!owner && saved.user === owner
  } catch {
    return false
  }
}

export function setWorkMode(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, JSON.stringify({ user: cacheOwner(), on: true }))
    else localStorage.removeItem(KEY)
  } catch {
    // Private mode: the switch simply does not stick.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Whether the app is in Work mode on this phone, for this account. Also asks
 * the role, so an account that has lost it falls back to the ordinary app
 * the next time the question is answered, without anyone touching the switch.
 */
export function useWorkMode(): boolean {
  const on = useSyncExternalStore(subscribe, readSwitch, () => false)
  const works = useWorksHere()
  return on && works !== false
}
