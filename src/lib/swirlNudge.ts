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
 */
const BLOOM_AFTER_S = 15
const FINAL_AFTER_S = 10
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
