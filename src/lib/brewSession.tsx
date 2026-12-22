import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  DEFAULT_ICE_PCT,
  DEFAULT_METHOD,
  METHODS,
  isMethodId,
  recipeWaterG,
  type MethodId,
  type Stage,
} from './methods'
import { IDLE_TIMER, useTimer, type Timer, type TimerState } from './useTimer'
import { cacheOwner } from './readCache'
import type { Brew } from './types'
import { asBrewGuide, type BrewGuide } from './brewGuide'
import { asWeightCurve, type ShotProgram } from './scale/curve'

/**
 * The brew in progress.
 *
 * Lives above the router so switching to the Beans tab to check a roast date
 * mid-pour does not unmount the timer, and is mirrored into localStorage so a
 * phone lock, an accidental reload, or a service-worker update does not lose
 * the brew either.
 */

export interface BrewSetup {
  method: MethodId
  doseG: number
  ratio: number
  targetS: number
  /**
   * Whether the target time applies at all. Kept separate from `targetS` so
   * switching it off and back on restores the time rather than losing it.
   *
   * A staged pour is often aimed at roughly a time rather than exactly one,
   * and an overrun counter against a number you were never chasing is noise.
   */
  useTarget: boolean
  /** Null until entered — see MethodDef.suggestedTempC. */
  tempC: number | null
  grind: string
  /**
   * Staged pours are the advanced path, off by default: a plain target time
   * is enough for most brews. When off, `stages` is kept so turning it back
   * on restores whatever was last set up rather than the factory defaults.
   */
  useStages: boolean
  /**
   * Whether the stages divide the clock as well as the water.
   *
   * Off, the plan is a list of weights to pour to and nothing counts down to
   * the next one — which is how a pour-over is often actually run, by the
   * scale rather than by the timer. Kept separate from `useStages` so the
   * times survive being switched off, and so turning them back on restores
   * the plan rather than the factory one.
   */
  timedStages: boolean
  /** Keep the pours after the bloom equal — see linkPourWeights. */
  linkPours: boolean
  /** Brewing onto ice: the ice comes out of the water you pour. */
  iced: boolean
  /** Ice as a percentage of the recipe's total water. */
  icePct: number
  stages: Stage[]
  /**
   * The recipe this setup was loaded from, if any: one of the person's own or
   * one of the library's. Saved with the brew (`brews.recipe_id`). Kept after edits, so
   * the tab can say "Morning V60, changed" rather than forgetting where the
   * numbers came from the moment one of them moves. Absent on a session
   * written before recipes existed, which reads the same as null.
   */
  recipeId?: string | null
  /**
   * The coffee a suggested recipe was designed for, when it is one on the
   * shelf, so the finish sheet can start on that bag instead of the newest.
   * Not part of a recipe (see RECIPE_FIELDS): loading a saved one clears it,
   * because a saved recipe is not about any one bag.
   */
  coffeeId?: string | null
  /**
   * The grinder chosen for this brew, when it is not the one the method
   * normally uses. Absent or null means "the method's own" — see
   * `grinderFor` in lib/grinders.ts. Only this brew: saving it, or choosing
   * another method, goes back to the usual one.
   */
  grinderId?: string | null
  /**
   * What each step of a suggested recipe is for, in Claude's words, for the
   * overview to show (lib/brewGuide.ts). It is written about the recipe as
   * suggested and is only shown while the setup is still that recipe; it is
   * kept through an edit all the same, so putting the figure back brings the
   * notes back with it.
   */
  guide?: BrewGuide | null
  /**
   * What Claude called the recipe, when this setup started as one of its
   * suggestions, so the saved brew can say so in History. Unlike the guide it
   * stays true however the figures are changed afterwards: the brew still
   * began as that suggestion. A saved recipe does not carry it (it is not in
   * RECIPE_FIELDS); a recipe has a name of its own.
   */
  suggestedName?: string | null
  /**
   * The Work recipe this setup was loaded from (lib/work.ts), so the Work
   * card can say which coffee and cup are on the tab. Session only, like
   * `coffeeId`: a saved recipe or a repeated brew never carries it.
   */
  workRecipeId?: string | null
  /**
   * The espresso machine's program for this shot (lib/machineSession.tsx):
   * P1–P3 or Manual. Part of a recipe (RECIPE_FIELDS), and brought back by
   * repeating a brew, from the program its saved curve records. Absent until
   * one is chosen on the machine card, never null, so a recipe saved before
   * there was a machine does not read as edited the moment it is loaded.
   */
  program?: ShotProgram
}

const STORAGE_KEY = 'brew:session'
/** A restored session older than this is stale rather than interrupted. */
const MAX_RESTORE_AGE_MS = 12 * 60 * 60 * 1000

export function setupForMethod(method: MethodId): BrewSetup {
  const def = METHODS[method]
  return {
    method,
    doseG: def.defaultDoseG,
    ratio: def.defaultRatio,
    targetS: def.defaultTargetS,
    useTarget: true,
    tempC: null,
    grind: '',
    useStages: false,
    timedStages: true,
    linkPours: false,
    iced: false,
    icePct: DEFAULT_ICE_PCT,
    stages: def.stages.map((s) => ({ ...s })),
    recipeId: null,
  }
}

/**
 * The setup a saved brew was made with, for brewing it again and for saving
 * it as a recipe.
 */
export function setupFromBrew(brew: Brew): BrewSetup {
  const method = isMethodId(brew.method) ? brew.method : DEFAULT_METHOD
  const base = setupForMethod(method)
  const doseG = brew.dose_g ?? base.doseG
  // A saved brew only carries stages if it was run with them, so their
  // presence is what says whether to come back in the advanced mode.
  const hadStages = Boolean(brew.stages?.length)
  // The ratio has to come back the way it was set, not the way it was
  // poured. `yield_g` is what went over the grounds, so on an iced brew it
  // is short by whatever was waiting in the carafe as ice — repeating a
  // 1:16 at 30% ice would otherwise set up 1:11.2, a ratio nobody chose.
  // A brew saved since the ratio was kept says it outright, which matters
  // most when a scale filled in the yield: what it read is the pour, not
  // the plan, and is never quite the plan.
  const water = recipeWaterG(brew)
  return {
    method,
    doseG,
    ratio: brew.ratio ?? (water && doseG ? water / doseG : base.ratio),
    targetS: brew.target_time_s ?? base.targetS,
    useTarget: brew.target_time_s !== null,
    tempC: brew.water_temp_c,
    grind: brew.grind_setting ?? '',
    useStages: hadStages,
    // A brew run by the scale alone saved its stages without times, so
    // repeating it comes back in the same mode.
    timedStages: hadStages ? brew.stages.some((s) => s.atS !== null) : true,
    linkPours: false,
    iced: brew.is_iced,
    icePct: brew.ice_pct ?? DEFAULT_ICE_PCT,
    stages: hadStages ? brew.stages.map((s) => ({ ...s })) : base.stages,
    // A repeat of a brew that began as a recipe is that recipe again, so it
    // counts towards how the recipe has gone.
    recipeId: brew.recipe_id ?? null,
    // Brewing it again means grinding it on the same grinder; its
    // setting is a number on that one's scale.
    grinderId: brew.grinder_id,
    // Claude's notes, when the brew was a suggested recipe. They are
    // only shown while the setup still matches the one they were written
    // for (`liveGuide`), so a brew whose temperature was changed on the
    // finish sheet comes back with them put away, as it should.
    guide: asBrewGuide(brew.guide),
    // Brewing a suggested recipe again is still brewing that suggestion.
    suggestedName: brew.suggested_name ?? null,
    // The machine's program, when the machine pulled it.
    ...(asWeightCurve(brew.weight_curve)?.prog ? { program: asWeightCurve(brew.weight_curve)?.prog } : {}),
  }
}

interface Persisted {
  setup: BrewSetup
  timer: TimerState
  savedAt: number
  /** Whose brew this is. Absent on a session stored before it was recorded. */
  user?: string | null
}

function load(): Persisted | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Persisted
    if (!parsed?.setup || !isMethodId(parsed.setup.method)) return null
    if (Date.now() - (parsed.savedAt ?? 0) > MAX_RESTORE_AGE_MS) return null
    // Somebody else's. Signing out clears this, but a session can also end
    // without anyone signing out (it expires, or is ended from another tab),
    // and the next person in should not open the Brew tab on the last one's
    // recipe. Only when both names are known: the update check asks
    // `brewInProgress()` in the first moments of a launch, possibly before
    // the session has been read, and "not known yet" must never be taken for
    // "nobody is brewing", or the app reloads under a running timer.
    const owner = cacheOwner()
    if (parsed.user && owner && parsed.user !== owner) return null
    // A session written before stage timing could be switched off has no
    // opinion about it. Absent has to mean timed, or every plan already saved
    // would come back stripped of its clock.
    parsed.setup.timedStages = parsed.setup.timedStages ?? true
    return parsed
  } catch {
    return null
  }
}

/** On the way out: the brew on the Brew tab belongs to whoever is leaving. */
export function forgetBrewSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to be done, and nothing that should stop a sign-out.
  }
}

/**
 * Whether a brew is underway right now, readable without the React tree.
 *
 * The update check needs this before it reloads the app, and it runs outside
 * the provider — so the answer comes from the same persisted session the
 * provider restores from, stale sessions and all. A timer that was never
 * started, or one left running past the restore window, is not a brew anybody
 * is standing over.
 */
export function brewInProgress(): boolean {
  return (load()?.timer?.status ?? 'idle') !== 'idle'
}

/**
 * The timer of the brew a reload interrupted, as storage has it, or null.
 *
 * For whatever mounts under the provider and needs to know, on its own first
 * mount, which run is about to come back. The live timer cannot tell it: the
 * provider puts the interrupted timer back in an effect, and a child's
 * effects run before its parent's, so for that one moment the timer still
 * reads idle.
 */
export function interruptedTimer(): Exclude<TimerState, { status: 'idle' }> | null {
  const timer = load()?.timer
  return timer && timer.status !== 'idle' ? timer : null
}

interface BrewSessionValue {
  setup: BrewSetup
  timer: Timer
  patchSetup: (patch: Partial<BrewSetup>) => void
  selectMethod: (method: MethodId) => void
  /** Loads a past brew's parameters back into the tab. Resets the timer. */
  repeat: (brew: Brew) => void
  /** Puts a saved recipe's setup into the tab. Resets the timer. */
  applyRecipe: (setup: BrewSetup) => void
  /** Clears everything back to the method's defaults after a save. */
  clear: () => void
}

const BrewSessionContext = createContext<BrewSessionValue | null>(null)

export function BrewSessionProvider({ children }: { children: ReactNode }) {
  const restored = useMemo(load, [])
  const [setup, setSetup] = useState<BrewSetup>(() => restored?.setup ?? setupForMethod(DEFAULT_METHOD))
  const [timerState, setTimerState] = useState<TimerState>(() => restored?.timer ?? IDLE_TIMER)

  const timer = useTimer(setTimerState)

  // Put the interrupted timer back exactly once, on first mount.
  useEffect(() => {
    if (restored?.timer && restored.timer.status !== 'idle') timer.restore(restored.timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const payload: Persisted = { setup, timer: timerState, savedAt: Date.now(), user: cacheOwner() }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Private mode, or the quota is full. The in-memory session still works.
    }
  }, [setup, timerState])

  const patchSetup = useCallback((patch: Partial<BrewSetup>) => {
    setSetup((prev) => ({ ...prev, ...patch }))
  }, [])

  const selectMethod = useCallback(
    (method: MethodId) => {
      setSetup((prev) => (prev.method === method ? prev : setupForMethod(method)))
      timer.reset()
    },
    [timer],
  )

  const repeat = useCallback(
    (brew: Brew) => {
      setSetup(setupFromBrew(brew))
      timer.reset()
    },
    [timer],
  )

  const applyRecipe = useCallback(
    (next: BrewSetup) => {
      setSetup(next)
      timer.reset()
    },
    [timer],
  )

  // Grind and the stage setup carry over: they describe how you brew, not
  // what you just brewed.
  //
  // A recipe carries over whole, for the same reason and more so — it *is* a
  // description of how you brew. Resetting the dose and ratio to the method's
  // defaults after every save would mean reloading "Morning V60" every
  // morning, which is the one tap the recipe exists to save.
  //
  // A suggested recipe stays whole too, notes and all. It was written for the
  // coffee in the hopper, which is the coffee most likely to be brewed next,
  // and resetting it took the dose, ratio and temperature back to the
  // method's while the pours stayed: a plan nobody designed, and Claude's
  // notes gone from the overview with no way to bring them back short of
  // asking again. Changed figures are kept as they are, and the notes, keyed
  // on the recipe, stay put away until the figures come back.
  const clear = useCallback(() => {
    setSetup((prev) =>
      prev.recipeId || prev.guide || prev.suggestedName
        ? prev
        : {
            ...setupForMethod(prev.method),
            grind: prev.grind,
            useStages: prev.useStages,
            timedStages: prev.timedStages,
            linkPours: prev.linkPours,
            iced: prev.iced,
            icePct: prev.icePct,
            useTarget: prev.useTarget,
            targetS: prev.targetS,
            stages: prev.stages,
            // How the machine pulls it, like the grind: how you brew.
            ...(prev.program ? { program: prev.program } : {}),
          },
    )
    timer.reset()
  }, [timer])

  const value = useMemo<BrewSessionValue>(
    () => ({ setup, timer, patchSetup, selectMethod, repeat, applyRecipe, clear }),
    [setup, timer, patchSetup, selectMethod, repeat, applyRecipe, clear],
  )

  return <BrewSessionContext.Provider value={value}>{children}</BrewSessionContext.Provider>
}

export function useBrewSession(): BrewSessionValue {
  const value = useContext(BrewSessionContext)
  if (!value) throw new Error('useBrewSession must be used inside BrewSessionProvider')
  return value
}
