import { supabase } from './supabase'
import type { Bag, BagInput, Brew, BrewInput, BrewWithBag, Profile } from './types'

const BREW_WITH_BAG = '*, bag:bags(id, name, roaster, photo_path)'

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

// --- bags ------------------------------------------------------------------

/** The whole collection, freshest roast first. */
export async function listBags(): Promise<Bag[]> {
  return unwrap(
    await supabase
      .from('bags')
      .select('*')
      .order('roast_date', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false }),
  )
}

export async function getBag(id: string): Promise<Bag> {
  return unwrap(await supabase.from('bags').select('*').eq('id', id).single())
}

export async function createBag(input: BagInput & { id?: string }): Promise<Bag> {
  const user_id = await requireUserId()
  return unwrap(await supabase.from('bags').insert({ ...input, user_id }).select('*').single())
}

/**
 * Replay path for a queued row: inserts under a client-generated id and does
 * nothing if that id is already there, so a retry cannot duplicate a bag that
 * in fact reached the server the first time.
 */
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

export async function listBrewsForBag(bagId: string): Promise<BrewWithBag[]> {
  return unwrap(
    await supabase
      .from('brews')
      .select(BREW_WITH_BAG)
      .eq('bag_id', bagId)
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

/** See upsertBagIgnoringDuplicate — same idempotent replay, for brews. */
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
