import { supabase } from './supabase'
import { looksOffline, reportReachable, reportUnreachable } from './connection'
import { recall, remember } from './readCache'
import { forgetPending } from './queue'
import type {
  Bag,
  BagInput,
  Brew,
  BrewInput,
  BrewWithBag,
  Coffee,
  CoffeeInput,
  CoffeeWithBags,
  Grinder,
  LibraryRecipe,
  Profile,
  Recipe,
} from './types'

/** A brew reaches its coffee through the bag it was made from. */
const BREW_WITH_BAG =
  '*, bag:bags(id, roast_date, coffee:coffees(id, name, roaster, photo_path, roast_level, notes))'

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) throw new Error('You are signed out. Sign in and try again.')
  return data.user.id
}

/** Turns a PostgREST error into something worth showing a person. */
function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message)
  if (result.data === null) throw new Error('No data returned.')
  return result.data
}

/**
 * A read that survives losing the connection.
 *
 * The network always wins: what it answers is what is shown, and what gets
 * kept for next time. Only a failure that looks like the connection falls
 * back to the last kept answer — a row the server refuses, or one that was
 * genuinely deleted, still reads as refused rather than coming back from the
 * cache a day later.
 *
 * `lastGrindForMethod` is deliberately not wrapped: it answers null rather
 * than throwing when something goes wrong, so a failed read is
 * indistinguishable from no suggestion and would be kept as one.
 */
const TIMED_OUT = Symbol('timed out')

/** Long enough for a bad connection to still win, short enough to not be a wait. */
const PATIENCE_MS = 5000

async function cached<T>(key: string, read: () => Promise<T>): Promise<T> {
  // The browser is worth trusting when it says no. `navigator.onLine` is
  // optimistic in the other direction, but a false is a false, and a fetch
  // that cannot leave the phone still takes about seven seconds to admit it —
  // seven seconds of skeleton for an answer already on the device.
  if (!navigator.onLine) {
    const kept = await recall(key)
    if (kept) {
      reportUnreachable()
      return kept.value as T
    }
  }

  const attempt = read()

  // Kept even if nobody is waiting for it any more. A read that lands after
  // the kept answer was shown is still the best thing to show next time.
  void attempt
    .then((fresh) => {
      reportReachable()
      void remember(key, fresh)
    })
    .catch(() => {})

  try {
    return await Promise.race([
      attempt,
      new Promise<never>((_, reject) => setTimeout(() => reject(TIMED_OUT), PATIENCE_MS)),
    ])
  } catch (error) {
    // A refusal from the server is an answer, and answers are not replaced by
    // yesterday's. Only silence is.
    if (error !== TIMED_OUT && !looksOffline(error)) throw error
    if (error !== TIMED_OUT) reportUnreachable()

    const kept = await recall(key)
    // Nothing kept, so there is nothing better to do than wait it out.
    if (!kept) return attempt
    return kept.value as T
  }
}

/** The same, for a read that lives outside this file (lib/work.ts). */
export const cachedRead = cached

/**
 * Every row a list read returned, kept under the key its own detail page will
 * ask for.
 *
 * The list and the detail select the same columns, so a row from one is
 * exactly what the other would have fetched. Seeding them is what makes
 * opening a brew on the underground work without having opened that brew
 * before — the alternative is a list of things none of which can be tapped.
 */
function seedDetails(prefix: 'brew' | 'coffee', rows: { id: string }[]): void {
  for (const row of rows) void remember(`${prefix}:${row.id}`, row)
}

// --- coffees ---------------------------------------------------------------

export async function listCoffees(): Promise<CoffeeWithBags[]> {
  return cached('coffees', async () => {
    const rows = unwrap(
      await supabase
        .from('coffees')
        .select('*, bags(id, user_id, coffee_id, roast_date, finished_at, created_at, updated_at)')
        .order('created_at', { ascending: false }),
    ) as unknown as CoffeeWithBags[]
    seedDetails('coffee', rows)
    return rows
  })
}

export async function getCoffee(id: string): Promise<CoffeeWithBags> {
  return cached(`coffee:${id}`, async () =>
    unwrap(
      await supabase
        .from('coffees')
        .select('*, bags(id, user_id, coffee_id, roast_date, finished_at, created_at, updated_at)')
        .eq('id', id)
        .single(),
    ) as unknown as CoffeeWithBags,
  )
}

export async function createCoffee(input: CoffeeInput & { id?: string }): Promise<Coffee> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('coffees').insert({ ...input, user_id }).select('*').single())
}

/**
 * See the queue: replay must not duplicate a coffee that already arrived.
 *
 * These three take the account the record was queued under and write that,
 * where every other write here stamps whoever is signed in. That is the
 * point: a queued brew belongs to the account that saved it, and stamping the
 * current one is how it used to land in somebody else's journal. If the
 * session is not that account's the policy refuses the row
 * (`auth.uid() = user_id`), so the database holds the line even if the app's
 * own check upstream were somehow got round.
 */
export async function upsertCoffeeIgnoringDuplicate(
  input: CoffeeInput & { id: string },
  user_id: string,
): Promise<void> {
  const { error } = await supabase
    .from('coffees')
    .upsert({ ...input, user_id }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

export async function updateCoffee(id: string, patch: Partial<CoffeeInput>): Promise<Coffee> {
  return unwrap(await supabase.from('coffees').update(patch).eq('id', id).select('*').single())
}

export async function deleteCoffee(id: string): Promise<void> {
  const { error } = await supabase.from('coffees').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// --- bags ------------------------------------------------------------------

export async function createBag(input: BagInput & { id?: string }): Promise<Bag> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('bags').insert({ ...input, user_id }).select('*').single())
}

export async function upsertBagIgnoringDuplicate(
  input: BagInput & { id: string },
  user_id: string,
): Promise<void> {
  const { error } = await supabase
    .from('bags')
    .upsert({ ...input, user_id }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

export async function updateBag(id: string, patch: Partial<BagInput>): Promise<Bag> {
  return unwrap(await supabase.from('bags').update(patch).eq('id', id).select('*').single())
}

/**
 * Take a bag off the shelf, or put it back.
 *
 * Separate from `updateBag` because `finished_at` is not part of `BagInput`:
 * opening a bag never sets it, and a form that could accidentally clear it is
 * worse than a second function. Not queued for offline either, unlike a brew —
 * losing a brew loses work that happened, whereas a bag that failed to be
 * marked finished is one tap to repeat once there is a signal.
 */
export async function setBagFinished(id: string, finished: boolean): Promise<Bag> {
  return unwrap(
    await supabase
      .from('bags')
      .update({ finished_at: finished ? new Date().toISOString() : null })
      .eq('id', id)
      .select('*')
      .single(),
  )
}

export async function deleteBag(id: string): Promise<void> {
  const { error } = await supabase.from('bags').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// --- brews -----------------------------------------------------------------

export async function listBrews(limit = 200): Promise<BrewWithBag[]> {
  return cached(`brews:${limit}`, async () => {
    const rows = unwrap(
      await supabase
        .from('brews')
        .select(BREW_WITH_BAG)
        .order('brewed_at', { ascending: false })
        .limit(limit),
    ) as unknown as BrewWithBag[]
    seedDetails('brew', rows)
    return rows
  })
}

/** Every brew of a coffee, across all the bags of it that have been bought. */
export async function listBrewsForCoffee(coffeeId: string): Promise<BrewWithBag[]> {
  return cached(`brews:coffee:${coffeeId}`, async () => {
    const bagIds = unwrap(await supabase.from('bags').select('id').eq('coffee_id', coffeeId)).map(
      (row: { id: string }) => row.id,
    )
    if (bagIds.length === 0) return []
    const rows = unwrap(
      await supabase
        .from('brews')
        .select(BREW_WITH_BAG)
        .in('bag_id', bagIds)
        .order('brewed_at', { ascending: false }),
    ) as unknown as BrewWithBag[]
    seedDetails('brew', rows)
    return rows
  })
}

export async function getBrew(id: string): Promise<BrewWithBag> {
  return cached(`brew:${id}`, async () =>
    unwrap(
      await supabase.from('brews').select(BREW_WITH_BAG).eq('id', id).single(),
    ) as unknown as BrewWithBag,
  )
}

export async function createBrew(input: BrewInput & { id?: string }): Promise<Brew> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('brews').insert({ ...input, user_id }).select('*').single())
}

export async function upsertBrewIgnoringDuplicate(
  input: BrewInput & { id: string },
  user_id: string,
): Promise<void> {
  const { error } = await supabase
    .from('brews')
    .upsert({ ...input, user_id }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

/**
 * The grind used on the last brew of this method, on this grinder.
 *
 * Scoped to the method on purpose: a grinder number for espresso means
 * nothing on a pour-over, so the most recent brew overall would usually be
 * the wrong thing to suggest. And to the grinder, for the same reason one
 * step further: 18 on the espresso grinder says nothing about the filter one.
 * With no grinder (someone who has not set one up) it is the method alone,
 * as it always was.
 */
export interface LastGrind {
  setting: string
  /** What that brew said to change next time, if anything. */
  advice: 'finer' | 'perfect' | 'coarser' | null
  /**
   * The coffee that grind was dialled on, where the brew was attached to a
   * bag that still names one. Null for a brew logged without a bag, and for
   * a bag whose coffee has since been deleted.
   */
  coffee: string | null
}

export async function lastGrindForMethod(
  method: string,
  grinderId: string | null = null,
): Promise<LastGrind | null> {
  let query = supabase
    .from('brews')
    // The coffee comes along because the setting does not belong to it. This
    // query is scoped to the method and nothing else, so the number handed
    // back was quite possibly dialled on different beans — and a light
    // Ethiopian and a dark Brazilian do not share a grind. Naming the coffee
    // is what lets the number be judged rather than merely obeyed: same bag,
    // trust it; different bag, treat it as a starting point.
    .select('grind_setting, grind_advice, bag:bags(coffee:coffees(name))')
    .eq('method', method)
    .not('grind_setting', 'is', null)
  if (grinderId) query = query.eq('grinder_id', grinderId)
  const { data, error } = await query.order('brewed_at', { ascending: false }).limit(1).maybeSingle()
  if (error || !data?.grind_setting) return null
  const row = data as unknown as {
    grind_setting: string
    grind_advice: string | null
    bag: { coffee: { name: string } | null } | null
  }
  return {
    setting: row.grind_setting,
    advice: (row.grind_advice ?? null) as LastGrind['advice'],
    coffee: row.bag?.coffee?.name ?? null,
  }
}

/* -------------------------------------------------------------------------- */
/* Grinders                                                                    */
/* -------------------------------------------------------------------------- */

/** Every grinder, retired ones too: old brews still name theirs. Oldest first. */
export async function listGrinders(): Promise<Grinder[]> {
  return cached('grinders', async () =>
    unwrap(await supabase.from('grinders').select('*').order('created_at', { ascending: true })),
  )
}

export async function createGrinder(input: { name: string; methods: string[] }): Promise<Grinder> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('grinders').insert({ ...input, user_id }).select('*').single())
}

/**
 * Renaming a grinder forgets how it was looked up: the scale is about the
 * model the name names, and a new name may be a different model.
 */
export async function updateGrinder(
  id: string,
  patch: Partial<Pick<Grinder, 'name' | 'methods' | 'retired_at'>> & { scale?: null },
): Promise<Grinder> {
  return unwrap(await supabase.from('grinders').update(patch).eq('id', id).select('*').single())
}

export async function updateBrew(id: string, patch: Partial<BrewInput>): Promise<Brew> {
  return unwrap(await supabase.from('brews').update(patch).eq('id', id).select('*').single())
}

export async function deleteBrew(id: string): Promise<void> {
  const { error } = await supabase.from('brews').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/**
 * One request rather than one per brew, so a bulk delete either happens or
 * does not — a loop would leave the list half cleared if the connection went
 * during it. RLS still scopes the match to the signed-in user.
 */
export async function deleteBrews(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase.from('brews').delete().in('id', ids)
  if (error) throw new Error(error.message)
}

// --- recipes ---------------------------------------------------------------

/**
 * Every saved recipe, oldest first — so a new one lands at the end of the row
 * instead of shoving the ones already under the thumb along.
 *
 * Cached like any other read: a recipe is exactly the thing you want on the
 * counter at six in the morning with the wifi still asleep.
 */
export async function listRecipes(): Promise<Recipe[]> {
  return cached('recipes', async () =>
    unwrap(
      await supabase.from('recipes').select('*').order('created_at', { ascending: true }),
    ) as Recipe[],
  )
}

/*
 * Writes go straight to the server rather than through the offline queue,
 * for the same reason marking a bag finished does: nothing is lost if one
 * fails. The setup is still sitting in the Brew tab, one tap from being saved
 * again once there is a signal.
 */

export async function createRecipe(
  input: Pick<Recipe, 'name' | 'method' | 'setup'>,
): Promise<Recipe> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('recipes').insert({ ...input, user_id }).select('*').single())
}

export async function updateRecipe(
  id: string,
  patch: Partial<Pick<Recipe, 'name' | 'setup'>>,
): Promise<Recipe> {
  return unwrap(await supabase.from('recipes').update(patch).eq('id', id).select('*').single())
}

export async function deleteRecipe(id: string): Promise<void> {
  const { error } = await supabase.from('recipes').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** The premade recipes, in the owner's order. The same for everyone. */
export async function listLibraryRecipes(): Promise<LibraryRecipe[]> {
  return cached('library', async () =>
    unwrap(
      await supabase
        .from('library_recipes')
        // Everything, not a list of names: `award` and `source` came after the
        // table, and naming a column the database has not got fails the read.
        .select('*')
        .eq('listed', true)
        .order('position', { ascending: true }),
    ) as LibraryRecipe[],
  )
}

/** Every brew that began as a recipe, as just enough to say how each has gone. */
export async function listRecipeRatings(): Promise<{ recipe_id: string; rating: number | null }[]> {
  return cached('recipe-ratings', async () =>
    unwrap(await supabase.from('brews').select('recipe_id, rating').not('recipe_id', 'is', null)),
  )
}

/** The brews that began as this recipe, newest first. */
export async function listBrewsForRecipe(recipeId: string): Promise<BrewWithBag[]> {
  return cached(`brews:recipe:${recipeId}`, async () => {
    const rows = unwrap(
      await supabase
        .from('brews')
        .select(BREW_WITH_BAG)
        .eq('recipe_id', recipeId)
        .order('brewed_at', { ascending: false }),
    ) as unknown as BrewWithBag[]
    seedDetails('brew', rows)
    return rows
  })
}

// --- profile ---------------------------------------------------------------

/** Rows are created lazily: a user who never opens Settings has no profile. */
export async function getProfile(): Promise<Profile | null> {
  return cached('profile', async () => {
    const user_id = await requireUserId()
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user_id)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return data
  })
}

export async function saveProfile(
  patch: Partial<Pick<Profile, 'units' | 'default_grinder' | 'grind_format'>>,
): Promise<Profile> {
  const user_id = await requireUserId()
  return unwrap(
    await supabase
      .from('profiles')
      .upsert({ user_id, ...patch }, { onConflict: 'user_id' })
      .select('*')
      .single(),
  )
}

// --- erasing an account ----------------------------------------------------

/**
 * Removes the account and everything in it.
 *
 * Photos go first, and through the Storage API rather than by deleting rows:
 * `storage.objects` has no foreign key to `auth.users`, so nothing cascades to
 * them, and deleting the row would leave the file itself in the bucket for
 * good. Listing the folders rather than reading `photo_path` off the rows is
 * deliberate — it also catches anything an abandoned save left behind.
 *
 * If the photos fail it stops before touching the account. Of the two ways
 * this can go half-done, leaving a working account with fewer photos is
 * recoverable and leaving orphaned photos with no account is not.
 */
export async function deleteAccount(): Promise<void> {
  const user_id = await requireUserId()

  const paths: string[] = []
  for (const folder of [user_id, `${user_id}/brews`]) {
    const { data, error } = await supabase.storage
      .from('bag-photos')
      .list(folder, { limit: 1000 })
    if (error) throw new Error(error.message)
    for (const entry of data ?? []) {
      // list() returns subfolders alongside files; only files carry an id.
      if (entry.id) paths.push(`${folder}/${entry.name}`)
    }
  }

  if (paths.length > 0) {
    const { error } = await supabase.storage.from('bag-photos').remove(paths)
    if (error) throw new Error(error.message)
  }

  const { error } = await supabase.rpc('delete_account')
  if (error) throw new Error(error.message)

  // A brew still waiting to be sent has nowhere left to go. Left in the
  // queue it would sit on this phone for good, counted by nobody.
  await forgetPending(user_id)
}

// --- the pour ---------------------------------------------------------------

export interface BrewFacts {
  count: number
  /** Coffee ground, in grams. */
  doseG: number
  /** Time spent brewing, in seconds. */
  seconds: number
  /** ISO date of the first brew, or null. */
  firstAt: string | null
  /** Longest run of consecutive days with at least one brew. */
  streak: number
  /** The coffee brewed most often, and how often. */
  favourite: { name: string; count: number } | null
}

/**
 * The numbers behind the mark.
 *
 * Deliberately built from `dose_g` and `actual_time_s` rather than `yield_g`:
 * yield means water in for a pour-over and liquid out for a shot, so summing
 * it across methods produces a total that is quietly wrong. Coffee ground and
 * time spent are the same quantity whatever was brewed.
 *
 * A slim select and a client-side fold rather than an RPC — at the size a
 * personal log reaches, the round trip costs more than the arithmetic.
 */
export async function brewFacts(): Promise<BrewFacts> {
  return cached('facts', async () => {

    const { data, error } = await supabase
      .from('brews')
      .select('dose_g, actual_time_s, brewed_at, bag:bags(coffee:coffees(name))')
      .order('brewed_at', { ascending: true })
    if (error) throw new Error(error.message)

    const rows = data ?? []
    const facts: BrewFacts = {
      count: rows.length,
      doseG: 0,
      seconds: 0,
      firstAt: rows[0]?.brewed_at ?? null,
      streak: 0,
      favourite: null,
    }

    // Local days, not UTC: a brew at eleven at night belongs to the evening it
    // was made, not to tomorrow morning somewhere else.
    const days = new Set<string>()
    // How often each coffee has been made. A rating says what one cup was like;
    // the count says which beans somebody actually reaches for, which is the
    // more telling of the two and the harder one to notice about yourself.
    const timesBrewed = new Map<string, number>()

    for (const row of rows as unknown as {
      dose_g: number | null
      actual_time_s: number | null
      brewed_at: string
      bag: { coffee: { name: string } | null } | null
    }[]) {
      facts.doseG += row.dose_g ?? 0
      facts.seconds += row.actual_time_s ?? 0
      days.add(new Date(row.brewed_at).toLocaleDateString('en-CA'))

      const name = row.bag?.coffee?.name
      if (name) timesBrewed.set(name, (timesBrewed.get(name) ?? 0) + 1)
    }

    for (const [name, count] of timesBrewed) {
      if (count > (facts.favourite?.count ?? 0)) facts.favourite = { name, count }
    }

    facts.streak = longestRun([...days].sort())
    return facts
  })
}

/** Longest run of consecutive dates in a sorted list of `YYYY-MM-DD`. */
function longestRun(sorted: string[]): number {
  let best = 0
  let run = 0
  let previous: number | null = null
  for (const day of sorted) {
    const at = Date.parse(`${day}T00:00:00`)
    run = previous !== null && at - previous === 86_400_000 ? run + 1 : 1
    previous = at
    if (run > best) best = run
  }
  return best
}
