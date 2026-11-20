import type { Stage } from './methods'
import type { SwirlKind } from './scale/swirl'

/**
 * When to say "give it a swirl": a step of the plan says to, a scale is
 * watching, and it has seen none.
 *
 * Only a suggested recipe says what the hands do (`Stage.how`), so only one
 * of those can be nudged about; a plan built by hand asks for no swirl and
 * gets no reminder of one. And only the two swirls the scale looks for
 * (scale/swirl.ts): the bloom's and the last. A spin asked for after a
 * middle pour is not watched, so its absence is not known.
 *
 * The moment is early enough to still act on. At the end of the step would
 * be the honest reading of "missed", and useless: by the end of the bloom
 * the next pour is going in.
 *
 * - **The bloom**, when the first step says to swirl: `BLOOM_AFTER_S` in, or
 *   halfway through a bloom shorter than twice that. The water is in by
 *   then and there is still rest left to swirl in.
 * - **The last**, when the drawdown says to, or the last pour does ("Gentle
 *   spin after"): `FINAL_AFTER_S` into the drawdown, since a swirl asked for
 *   on the last pour is done once it is in. A plan whose last pour runs to
 *   the target has no drawdown step to wait for, and is nudged three
 *   quarters of the way through that pour.
 *
 * Those are the latest it comes. With the scale's curve to read (`afterPours`)
 * it comes sooner, a moment after the pour it follows has actually stopped:
 * the owner swirls the bloom the instant the kettle lifts, with water still
 * standing in the cone, and a reminder fifteen seconds later arrived after
 * the moment had passed. "Stopped" is the reading having reached most of
 * that pour's weight and held still for `STILL_S` (`pourSettledS`); the nudge
 * then waits `AFTER_STILL_S` more, which is time to start a swirl and for the
 * scale to see it, so somebody who swirls straight away never sees it.
 */
const BLOOM_AFTER_S = 15
const FINAL_AFTER_S = 10
/** A pour has stopped once the reading has reached this share of its weight… */
const POURED_SHARE = 0.9
/** …and stayed within this… */
const STILL_G = 2
/** …for this long. */
const STILL_S = 1.5
/** Then this long to start swirling before being reminded to. */
const AFTER_STILL_S = 2.5
/** How long the nudge stays on the tab. A swirl seen takes it down sooner. */
export const NUDGE_FOR_S = 8

const SAYS_SWIRL = /\b(swirl|spin)/i

export interface SwirlNudge {
  kind: SwirlKind
  /** Seconds of brew time at which it is due. */
  dueS: number
}

export function swirlNudges(stages: readonly Stage[], targetS: number): SwirlNudge[] {
  if (stages.length === 0 || stages.some((stage) => stage.atS === null)) return []
  const startOf = (i: number) => stages[i].atS as number
  const lengthOf = (i: number) => Math.max(0, (i + 1 < stages.length ? startOf(i + 1) : targetS) - startOf(i))
  const says = (i: number) => SAYS_SWIRL.test(stages[i]?.how ?? '')

  const nudges: SwirlNudge[] = []
  if (says(0) && stages.length > 1) {
    nudges.push({ kind: 'bloom', dueS: startOf(0) + Math.min(BLOOM_AFTER_S, lengthOf(0) / 2) })
  }

  let lastPour = -1
  stages.forEach((stage, i) => {
    if (stage.waterPct !== null) lastPour = i
  })
  // The bloom is its own swirl; a plan that is only a bloom has no last one.
  if (lastPour > 0) {
    const drawdown = lastPour + 1 < stages.length ? lastPour + 1 : null
    if (drawdown !== null && (says(drawdown) || says(lastPour))) {
      nudges.push({ kind: 'final', dueS: startOf(drawdown) + Math.min(FINAL_AFTER_S, lengthOf(drawdown) / 2) })
    } else if (drawdown === null && says(lastPour)) {
      nudges.push({ kind: 'final', dueS: startOf(lastPour) + lengthOf(lastPour) * 0.75 })
    }
  }
  return nudges
}

/**
 * When the reading had reached `levelG` (or most of it) and held still, in
 * seconds of brew time, read off the curve the scale is recording; null if it
 * has not yet. Steps with no reading break a stillness rather than count
 * towards one.
 */
export function pourSettledS(steps: readonly (number | null)[], stepS: number, levelG: number): number | null {
  if (levelG <= 0) return null
  const span = Math.max(1, Math.round(STILL_S / stepS))
  for (let i = 0; i + span < steps.length; i++) {
    const first = steps[i]
    if (first === null || first < levelG * POURED_SHARE) continue
    const run = steps.slice(i, i + span + 1)
    if (run.some((g) => g === null)) continue
    const values = run as number[]
    if (Math.max(...values) - Math.min(...values) <= STILL_G) return (i + span) * stepS
  }
  return null
}

/**
 * The nudges brought forward to a moment after the pour each follows has
 * stopped, where the curve says so. Never later than `swirlNudges` put them.
 * `levels` is the weight on the scale once that pour is in: the bloom's for
 * the bloom swirl, the brew water for the final one.
 */
export function afterPours(
  nudges: readonly SwirlNudge[],
  steps: readonly (number | null)[],
  stepS: number,
  levels: Record<SwirlKind, number | null>,
): SwirlNudge[] {
  return nudges.map((nudge) => {
    const level = levels[nudge.kind]
    const settled = level === null ? null : pourSettledS(steps, stepS, level)
    return settled === null ? nudge : { ...nudge, dueS: Math.min(nudge.dueS, settled + AFTER_STILL_S) }
  })
}
