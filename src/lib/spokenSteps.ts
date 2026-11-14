import type { Stage } from './methods'

/**
 * What the voice says through a brew (lib/voice.ts), as words and nothing
 * else, so it can be read and tested without a phone speaking.
 *
 * It is for whoever is reading a kitchen scale and watching a kettle, with
 * the phone somewhere on the counter: the things the screen says under the
 * clock, said at the moment they become true. So it says little. A step as
 * it starts: its name, the weight to pour to, and what the hands do when a
 * suggested recipe says (`Stage.how`). A warning ten seconds before the pour
 * that follows a wait, because a wait is the one time nobody is looking at
 * anything. And the target. It never counts, never reads the clock, and
 * never repeats itself.
 */

/** A step, as it starts: "Bloom. Pour to 45 grams. Swirl hard, then rest." */
export function stageLine(stage: Stage, waterG: number | null): string {
  const parts = [stage.label]
  if (waterG !== null) parts.push(`Pour to ${Math.round(waterG)} grams`)
  if (stage.how) parts.push(stage.how)
  return parts.map((part) => part.trim().replace(/[.!]+$/, '')).join('. ') + '.'
}

/** How long before the next step it is announced. */
export const HEADS_UP_S = 10
/** Only in a wait at least this long; in a shorter one the step itself has barely finished being said. */
const HEADS_UP_MIN_STAGE_S = 25
/** Later than this and the step is nearly here: it will say so itself. */
const HEADS_UP_LATEST_S = 5

/**
 * Whether the warning for `next` is due: the running stage is one whose
 * length is the instruction (a bloom, a steep; `Stage.countdown`), it is
 * long enough to be worth interrupting, and the next step is ten seconds
 * off or a little less.
 */
export function headsUpDue(stage: Stage | null, next: Stage | null, elapsedS: number): boolean {
  if (!stage?.countdown || stage.atS === null || !next || next.atS === null) return false
  if (next.atS - stage.atS < HEADS_UP_MIN_STAGE_S) return false
  const left = next.atS - elapsedS
  return left <= HEADS_UP_S && left > HEADS_UP_LATEST_S
}

export function headsUpLine(next: Stage): string {
  return `${next.label} in ten seconds.`
}

export const TARGET_LINE = 'That’s the target.'
export const SWIRL_LINE = 'Give it a swirl.'
export const VOICE_ON_LINE = 'Spoken steps on.'
