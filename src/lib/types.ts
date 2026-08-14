import type { MethodId, Stage } from './methods'

export interface Bag {
  id: string
  user_id: string
  name: string
  roaster: string | null
  region: string | null
  process: string | null
  variety: string | null
  roast_level: string | null
  roast_date: string | null
  photo_path: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface Brew {
  id: string
  user_id: string
  bag_id: string | null
  method: MethodId | string
  dose_g: number | null
  yield_g: number | null
  water_temp_c: number | null
  grind_setting: string | null
  /** A note left for the next brew: 'finer' | 'perfect' | 'coarser'. */
  grind_advice: string | null
  grinder: string | null
  target_time_s: number | null
  actual_time_s: number | null
  stages: Stage[]
  rating: number | null
  tasting_notes: string[]
  notes: string | null
  photo_path: string | null
  is_iced: boolean
  /** Ice as a percentage of the recipe's total water. Null unless iced. */
  ice_pct: number | null
  brewed_at: string
  created_at: string
}

/** A brew joined to the bag it was made from, for the History feed. */
export interface BrewWithBag extends Brew {
  bag: Pick<Bag, 'id' | 'name' | 'roaster' | 'photo_path'> | null
}

export interface Profile {
  user_id: string
  units: 'metric' | 'imperial'
  default_grinder: string | null
  created_at: string
  updated_at: string
}

export type BagInput = Omit<Bag, 'id' | 'user_id' | 'created_at' | 'updated_at'>
export type BrewInput = Omit<Brew, 'id' | 'user_id' | 'created_at'>
