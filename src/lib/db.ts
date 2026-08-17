import { supabase } from './supabase'
import type {
  Bag,
  BagInput,
  Brew,
  BrewInput,
  BrewWithBag,
  Coffee,
  CoffeeInput,
  CoffeeWithBags,
  Profile,
} from './types'

/** A brew reaches its coffee through the bag it was made from. */
const BREW_WITH_BAG =
  '*, bag:bags(id, roast_date, coffee:coffees(id, name, roaster, photo_path))'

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

// --- coffees ---------------------------------------------------------------

export async function listCoffees(): Promise<CoffeeWithBags[]> {
  return unwrap(
    await supabase
      .from('coffees')
      .select('*, bags(id, user_id, coffee_id, roast_date, created_at, updated_at)')
      .order('created_at', { ascending: false }),
  ) as unknown as CoffeeWithBags[]
}

export async function getCoffee(id: string): Promise<CoffeeWithBags> {
  return unwrap(
    await supabase
      .from('coffees')
      .select('*, bags(id, user_id, coffee_id, roast_date, created_at, updated_at)')
      .eq('id', id)
      .single(),
  ) as unknown as CoffeeWithBags
}

export async function createCoffee(input: CoffeeInput & { id?: string }): Promise<Coffee> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('coffees').insert({ ...input, user_id }).select('*').single())
}

/** See the queue: replay must not duplicate a coffee that already arrived. */
export async function upsertCoffeeIgnoringDuplicate(
  input: CoffeeInput & { id: string },
): Promise<void> {
  const user_id = await requireUserId()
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

export async function upsertBagIgnoringDuplicate(input: BagInput & { id: string }): Promise<void> {
  const user_id = await requireUserId()
  const { error } = await supabase
    .from('bags')
    .upsert({ ...input, user_id }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

export async function updateBag(id: string, patch: Partial<BagInput>): Promise<Bag> {
  return unwrap(await supabase.from('bags').update(patch).eq('id', id).select('*').single())
}

export async function deleteBag(id: string): Promise<void> {
  const { error } = await supabase.from('bags').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

// --- brews -----------------------------------------------------------------

export async function listBrews(limit = 200): Promise<BrewWithBag[]> {
  return unwrap(
    await supabase
      .from('brews')
      .select(BREW_WITH_BAG)
      .order('brewed_at', { ascending: false })
      .limit(limit),
  ) as unknown as BrewWithBag[]
}

/** Every brew of a coffee, across all the bags of it that have been bought. */
export async function listBrewsForCoffee(coffeeId: string): Promise<BrewWithBag[]> {
  const bagIds = unwrap(await supabase.from('bags').select('id').eq('coffee_id', coffeeId)).map(
    (row: { id: string }) => row.id,
  )
  if (bagIds.length === 0) return []
  return unwrap(
    await supabase
      .from('brews')
      .select(BREW_WITH_BAG)
      .in('bag_id', bagIds)
      .order('brewed_at', { ascending: false }),
  ) as unknown as BrewWithBag[]
}

export async function getBrew(id: string): Promise<BrewWithBag> {
  return unwrap(
    await supabase.from('brews').select(BREW_WITH_BAG).eq('id', id).single(),
  ) as unknown as BrewWithBag
}

export async function createBrew(input: BrewInput & { id?: string }): Promise<Brew> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('brews').insert({ ...input, user_id }).select('*').single())
}

export async function upsertBrewIgnoringDuplicate(input: BrewInput & { id: string }): Promise<void> {
  const user_id = await requireUserId()
  const { error } = await supabase
    .from('brews')
    .upsert({ ...input, user_id }, { onConflict: 'id', ignoreDuplicates: true })
  if (error) throw new Error(error.message)
}

/**
 * The grind used on the last brew of this method.
 *
 * Scoped to the method on purpose: a grinder number for espresso means
 * nothing on a pour-over, so the most recent brew overall would usually be
 * the wrong thing to suggest.
 */
export interface LastGrind {
  setting: string
  /** What that brew said to change next time, if anything. */
  advice: 'finer' | 'perfect' | 'coarser' | null
}

export async function lastGrindForMethod(method: string): Promise<LastGrind | null> {
  const { data, error } = await supabase
    .from('brews')
    .select('grind_setting, grind_advice')
    .eq('method', method)
    .not('grind_setting', 'is', null)
    .order('brewed_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data?.grind_setting) return null
  return { setting: data.grind_setting, advice: data.grind_advice ?? null }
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

// --- profile ---------------------------------------------------------------

/** Rows are created lazily: a user who never opens Settings has no profile. */
export async function getProfile(): Promise<Profile | null> {
  const user_id = await requireUserId()
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', user_id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function saveProfile(
  patch: Partial<Pick<Profile, 'units' | 'default_grinder'>>,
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
}
