import { useEffect, useRef } from 'react'
import { useBrewSession, type BrewSetup } from './brewSession'
import { useScale } from './scaleSession'
import { METHODS, iceSplit, stageAt, stageWaterG, targetWaterG } from './methods'
import { elapsedMsOf, type TimerState } from './useTimer'
import { callNative, hasNative } from './native'

/**
 * The running brew as an iOS Live Activity: the clock, the stage and the
 * scale on the Lock Screen and in the Dynamic Island.
 *
 * The activity itself is drawn natively (`ios/App/BrewWidget/`), from a plain
 * description this file sends through `ios/App/App/LiveActivityPlugin.swift`.
 * All the deciding happens here, in the web app, so what the activity says
 * changes with a deploy like everything else; Xcode is only for how it looks.
 *
 * Mounted once, above the router, beside the scale session, for the same
 * reason they are there: the brew keeps running whichever tab is showing.
 * Outside the app, or in an app built before the plugin existed, it does
 * nothing at all.
 */

const PLUGIN = 'FincaLiveActivity'

/**
 * The scale's reading goes out about once a second, which is as fast as a
 * glance at a locked phone can use it and comfortably inside what the system
 * will draw. A reading that has not changed still goes out every few seconds,
 * because the activity drops one it has not heard confirmed in eight (see
 * `BrewActivityAttributes.fresh`) — that is how a scale that has gone quiet
 * stops showing a number that looks live.
 */
const GRAMS_EVERY_MS = 1000
const GRAMS_CONFIRM_MS = 3000
/** After the system refuses to start one, how long before asking again. */
const RETRY_MS = 10_000

/** `BrewActivityAttributes.Step`, with times in milliseconds since 1970. */
interface Step {
  label: string
  grams: number | null
  at?: number
  /** What the hands do, from a suggested recipe (`Stage.how`). */
  how?: string
}

/** `BrewActivityAttributes.ContentState`, the same way. */
export interface ActivityState {
  clockStart: number
  pausedAt: number | null
  targetAt: number | null
  overrunLabel: string | null
  stage: Step | null
  next: Step | null
  summary: string | null
  grams: number | null
  gramsAt: number | null
  goal: string | null
}

/**
 * What the activity should say about this brew at `now`. Worked out the way
 * the Brew tab works out its timer face, from the same setup — so the stage
 * on the Lock Screen is the stage on the screen.
 */
export function describeBrew(
  setup: BrewSetup,
  timer: Exclude<TimerState, { status: 'idle' }>,
  grams: number | null,
  now: number,
): ActivityState {
  const def = METHODS[setup.method]
  const iced = setup.iced && def.supportsIce
  const { brewWaterG } = iceSplit(targetWaterG(setup.doseG, setup.ratio), iced, setup.icePct)
  const staged = setup.useStages && setup.stages.length > 0
  const timedStaged = staged && setup.timedStages
  const targetS = timedStaged || setup.useTarget ? setup.targetS : null

  // The brew's own clock, as a start date the system can count from: moved
  // later by every pause, so wall time minus it is brew time.
  const clockStart = timer.startedAt + timer.pausedTotal
  const { current, next } = stageAt(timedStaged ? setup.stages : [], elapsedMsOf(timer, now) / 1000)

  let summary: string | null = null
  if (staged && !timedStaged) {
    const weights = setup.stages
      .map((s) => stageWaterG(s, brewWaterG))
      .filter((g, i, all): g is number => g !== null && all.indexOf(g) === i)
    if (weights.length > 0) summary = `Pour to ${weights.join(', ')} g`
  }

  return {
    clockStart,
    pausedAt: timer.status === 'paused' ? timer.pausedAt : null,
    targetAt: targetS === null ? null : clockStart + targetS * 1000,
    overrunLabel: targetS === null ? null : def.overrunLabel,
    // The next stage carries its instruction too: the widget moves on to it
    // by itself when its time passes, possibly with the page suspended.
    stage: current ? { label: current.label, grams: stageWaterG(current, brewWaterG), ...howOf(current) } : null,
    next:
      next && next.atS !== null
        ? { label: next.label, grams: stageWaterG(next, brewWaterG), at: clockStart + next.atS * 1000, ...howOf(next) }
        : null,
    summary,
    grams,
    gramsAt: grams === null ? null : now,
    goal: def.yieldMode === 'weight' ? `${brewWaterG} g out` : `${brewWaterG} g to pour`,
  }
}

/**
 * Only when there is one, so a stage without stays the shape an app built
 * before the field existed was sent, and the JSON does not carry a null per
 * stage for nothing. An older app's decoder skips the key either way.
 */
function howOf(stage: { how?: string }): { how?: string } {
  return stage.how ? { how: stage.how } : {}
}

/** Everything but the reading, to tell a change worth sending at once. */
function shape(state: ActivityState): string {
  const { grams: _g, gramsAt: _at, ...rest } = state
  return JSON.stringify(rest)
}

export function BrewActivity() {
  const { setup, timer } = useBrewSession()
  const scale = useScale()
  const grams = scale.status === 'on' ? scale.grams : null

  // The latest of everything, for the sender, which also runs on an interval
  // and must never act on a stale copy.
  const latest = useRef({ setup, timer: timer.state, grams })
  latest.current = { setup, timer: timer.state, grams }

  const sent = useRef<{ shape: string; grams: number | null; at: number } | null>(null)
  const live = useRef(false)
  const refusedAt = useRef(0)
  const supported = useRef<boolean | null>(null)

  const sync = useRef(() => {
    supported.current ??= hasNative(PLUGIN, 'start')
    if (!supported.current) return
    const { setup, timer, grams } = latest.current
    const now = Date.now()

    if (timer.status === 'idle') {
      if (live.current) {
        live.current = false
        sent.current = null
        void callNative(PLUGIN, 'end').catch(warn)
      }
      return
    }

    const state = describeBrew(setup, timer, grams, now)
    const key = shape(state)

    if (!live.current) {
      if (now - refusedAt.current < RETRY_MS) return
      live.current = true
      sent.current = { shape: key, grams, at: now }
      void callNative(PLUGIN, 'start', { method: METHODS[setup.method].label, state }).catch((e) => {
        // Not in the foreground, or the system is out of room for one. The
        // brew goes on without it; ask again in a while.
        live.current = false
        refusedAt.current = Date.now()
        warn(e)
      })
      return
    }

    const last = sent.current
    const gramsDue =
      grams !== null &&
      now - (last?.at ?? 0) >= GRAMS_EVERY_MS &&
      (grams !== last?.grams || now - (last?.at ?? 0) >= GRAMS_CONFIRM_MS)
    const gramsGone = grams === null && last?.grams !== null
    if (key === last?.shape && !gramsDue && !gramsGone) return

    sent.current = { shape: key, grams, at: now }
    void callNative(PLUGIN, 'update', { state }).catch(warn)
  })

  // Every render: a stage change, a pause, a new reading. The brew session
  // renders ten times a second while the clock runs, which is what moves the
  // stage on; the sender itself decides whether any of it is worth sending.
  useEffect(() => sync.current())

  // And on a slow beat of its own, for when nothing renders: the page in the
  // background, where animation frames stop but a scale's readings may still
  // be arriving, and a reading that has not changed still needs confirming.
  const started = timer.state.status !== 'idle'
  useEffect(() => {
    if (!started) return
    const beat = window.setInterval(() => sync.current(), GRAMS_EVERY_MS)
    return () => window.clearInterval(beat)
  }, [started])

  // An activity left by an app quit mid-brew, with no brew restored to own
  // it, goes at launch.
  useEffect(() => {
    if (latest.current.timer.status === 'idle' && hasNative(PLUGIN, 'end')) {
      void callNative(PLUGIN, 'end').catch(warn)
    }
  }, [])

  return null
}

function warn(e: unknown): void {
  console.warn('live activity:', e)
}
