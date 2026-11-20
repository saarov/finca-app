/**
 * A swirl, read off the scale: the brewer picked up or spun where it stands,
 * and put down again with nothing added.
 *
 * Two are looked for in a pour-over, the two the owner does every brew: one
 * during the bloom and one after the last pour. Both happen on the scale and
 * last a few seconds. Anything between them is left alone, which is where a
 * kettle rests on the rim and pours stop and start, and where a wobble is
 * least likely to be a swirl.
 *
 * What gives a swirl away is that the reading comes back down. Water only
 * ever goes in: through every pour, fast or slow or in pulses, the reading
 * climbs or holds, and the stream landing is worth about a gram. A brewer
 * being spun throws its weight about, so the reading swings both ways
 * around where it was. Two shapes, then:
 *
 * - **A wobble.** The reading turns round (`SWING_G` back the other way from
 *   wherever it had got to) at least `MIN_TURNS` times, no two turns more
 *   than `GAP_MS` apart, over at least `MIN_MS`. One knock of the counter is
 *   a turn or two and over in a moment; three turns kept up for most of a
 *   second is somebody doing it on purpose. It does not need a still reading
 *   first, because a bloom is often swirled the instant the kettle lifts.
 * - **A lift.** The reading falls well below where it just was (`LIFT_G`),
 *   stays down for at least `LIFT_MIN_MS`, and is back within `LIFT_MAX_MS`:
 *   the brewer swirled in the hand. Left off longer than that it is the
 *   dripper coming off for good, which is autoStop.ts's business and not a
 *   swirl.
 *
 * Both are measured from the brewer's weight just before the swirl began:
 * the highest the reading stood in the `BEFORE_MS` up to it (`levelBefore`).
 * The highest, because water only goes in and a hand on the brewer only
 * takes weight off it. The first version measured a lift from a level that
 * had held still for a whole second and placed a wobble by the middle of its
 * own readings, and both failed the way the owner brews: the bloom swirled
 * the moment the kettle lifts, with water still standing in the cone. There
 * was no still second yet, so a lift there was never seen at all; and a
 * swirl in the hand reads low throughout, so its middle could fall below
 * the bloom's window and be thrown away. The final swirl hid both, because
 * by then the bed has usually stood still for a moment.
 *
 * Which of the two swirls it was is decided by the weight it happened at
 * (`swirlKind`): the bloom's is before the second pour has got going, the
 * final one once nearly all the water is in. The watcher itself knows
 * nothing about the brew; it reports the level and the session asks.
 *
 * A wobble is reported twice. `swirling` as soon as it is sure, while the
 * brewer is still moving, so the phone can say it saw it; `swirl` once the
 * reading has been left alone for `GAP_MS`, with where it began and ended,
 * which is what the curve is tidied over and what the graph marks.
 *
 * Like the stop detector's, these numbers are a starting point. They hold
 * against the scripted swirls in scripts/check-swirl.mjs, and how hard a
 * real Dot or Pearl swings under a real swirl, after whatever smoothing the
 * scale does itself, is something only brews on the scale can say. If swirls
 * go unseen, `SWING_G` is the first to bring down.
 */

/** How far back the other way the reading has to come for it to count as having turned. */
const SWING_G = 2
/** Turns it takes to be a swirl and not a knock. */
const MIN_TURNS = 3
/** And the least time they are spread over. */
const MIN_MS = 600
/** Turns further apart than this are separate things; this long without one, the swirl is over. */
const GAP_MS = 1500
/** After the last turn, how long the reading is given to come to rest. */
const REST_MS = 800

/** How far back "just before" reaches, for the brewer's weight before a swirl. */
const BEFORE_MS = 1500
/** For where a wobble came to rest: the readings over this last stretch. */
const REST_WINDOW_MS = 500
/** A fall of this much from where the reading just stood is the brewer coming up off the scale. */
const LIFT_G = 25
/** Down for less than this is a nudge, not a swirl in the hand. */
const LIFT_MIN_MS = 1000
/** Longer than this and it was not coming back: the dripper is off. */
const LIFT_MAX_MS = 12_000
/** Back to within this of the level it left. */
const LIFT_BACK_G = 4

/** The least weight a bloom swirl can happen at: under this there is no bloom on the scale yet. */
const BLOOM_FLOOR_G = 8
/** With no plan to say where the bloom ends: under this share of the water. */
const BLOOM_SHARE = 0.35
/** The last pour is in once this share of the water is (the stop detector's own line). */
const FINAL_SHARE = 0.9

export type SwirlKind = 'bloom' | 'final'

/** A swirl kept with the brew: when, in seconds of brew time, and which. */
export interface Swirl {
  s: number
  e: number
  k: SwirlKind
}

export type SwirlVerdict =
  | { kind: 'none' }
  /**
   * A wobble under way. `fresh` the once, when it has just been recognised;
   * `lastTurnAt` so the caller can tell moving from coming to rest.
   */
  | { kind: 'swirling'; fresh: boolean; startAt: number; lastTurnAt: number; levelG: number }
  /** Over. `told` when `swirling` already announced it (a lift never is). */
  | { kind: 'swirl'; startAt: number; endAt: number; levelG: number; told: boolean }

interface Sample {
  at: number
  g: number
}

/**
 * Where the two swirls can happen, in grams on the scale. `pourLevels` is
 * what the scale reads at the end of each pour of the plan, in order; empty
 * for a brew with no stages.
 */
export interface SwirlWindows {
  /** A bloom swirl is at or above this… */
  bloomFromG: number
  /** …and below this: halfway from the bloom's weight to the next pour's. */
  bloomBelowG: number
  /** A final swirl is at or above this. */
  finalFromG: number
}

export function swirlWindows(pourLevels: readonly number[], brewWaterG: number): SwirlWindows {
  const finalFromG = brewWaterG * FINAL_SHARE
  const bloom = pourLevels[0]
  const next = pourLevels.find((g) => g > bloom)
  // With a bloom and a pour after it, the line is halfway between the two:
  // a swirl done as the second pour starts is still the bloom's, one done
  // once that pour is mostly in is not. A plan of one pour has no bloom to
  // tell from the rest, and no plan at all says nothing, so both fall back
  // to a share of the water that a bloom never reaches.
  const bloomBelowG = bloom !== undefined && next !== undefined ? bloom + (next - bloom) / 2 : brewWaterG * BLOOM_SHARE
  return { bloomFromG: BLOOM_FLOOR_G, bloomBelowG: Math.min(bloomBelowG, finalFromG), finalFromG }
}

/** Which swirl one at this weight is, or null for one in between. */
export function swirlKind(levelG: number, windows: SwirlWindows): SwirlKind | null {
  if (levelG >= windows.finalFromG) return 'final'
  if (levelG >= windows.bloomFromG && levelG < windows.bloomBelowG) return 'bloom'
  return null
}

/**
 * Fed every reading of a running brew, in order. One per brew: `reset` when
 * a new one starts.
 */
export class SwirlWatcher {
  /** The last several seconds, for the level a wobble happened at and where it came to rest. */
  private recent: Sample[] = []
  /** Which way the reading is heading, and the furthest it has got that way. */
  private dir: -1 | 0 | 1 = 0
  private extreme: Sample | null = null
  private low: Sample | null = null
  private high: Sample | null = null
  /** The turns of the wobble in progress. */
  private turns: number[] = []
  private told = false
  private toldLevel = 0
  private lift: { at: number; levelG: number } | null = null

  reset(): void {
    this.recent = []
    this.dir = 0
    this.extreme = null
    this.low = null
    this.high = null
    this.turns = []
    this.told = false
    this.toldLevel = 0
    this.lift = null
  }

  feed(at: number, g: number): SwirlVerdict {
    const recent = this.recent
    recent.push({ at, g })
    while (recent.length > 0 && at - recent[0].at > LIFT_MAX_MS + GAP_MS) recent.shift()

    /* A lift ---------------------------------------------------------------- */

    if (this.lift) {
      const lift = this.lift
      if (g >= lift.levelG - LIFT_BACK_G) {
        this.lift = null
        if (at - lift.at >= LIFT_MIN_MS) {
          // The fall and the return are turns too; they belong to this.
          this.forgetWobble({ at, g })
          return { kind: 'swirl', startAt: lift.at, endAt: at, levelG: lift.levelG, told: false }
        }
      } else if (at - lift.at > LIFT_MAX_MS) {
        this.lift = null
        this.forgetWobble({ at, g })
      }
    } else if (!this.told) {
      // From the highest the reading stood just before this one, so a lift
      // straight after a pour, with nothing yet held still, is seen too. The
      // reading with the dripper off is steady, but nothing is measured from
      // it while a lift is under way, and once one has timed out the fall is
      // long past.
      const before = this.levelBefore(at - 1, BEFORE_MS)
      if (before !== null && g <= before - LIFT_G) this.lift = { at, levelG: before }
    }

    /* A wobble -------------------------------------------------------------- */

    this.track({ at, g })

    const turns = this.turns
    if (turns.length > 0 && at - turns[turns.length - 1] > GAP_MS) {
      const startAt = turns[0]
      const lastTurnAt = turns[turns.length - 1]
      const told = this.told
      const levelG = this.toldLevel
      this.turns = []
      this.told = false
      if (told) {
        // Where the movement stopped: the last reading that was still away
        // from where it has since come to rest, and no later than a moment
        // after the last turn, so a pour started straight after is not
        // taken for part of it.
        const rest = median(recent.filter((s) => at - s.at <= REST_WINDOW_MS).map((s) => s.g))
        let endAt = lastTurnAt
        for (const s of recent) {
          if (s.at > lastTurnAt && s.at <= lastTurnAt + REST_MS && Math.abs(s.g - rest) > 1) endAt = s.at
        }
        return { kind: 'swirl', startAt, endAt, levelG, told: true }
      }
    }

    if (turns.length >= MIN_TURNS && turns[turns.length - 1] - turns[0] >= MIN_MS) {
      const fresh = !this.told
      if (fresh) {
        this.told = true
        const lift = this.lift
        if (lift) {
          // Wobbling while lifted: the brewer is being swirled in a hand that
          // still rests it on the scale. That is a swirl now, not once it is
          // put down, so it is said now and finished as a wobble, from where
          // the lift began and at the weight it began from. Only a lift clear
          // of the scale, which reads steady, waits for the brewer to come
          // back; at the end of a brew that wait is also what keeps the
          // dripper coming off for good from being called a swirl.
          // A hard swirl on the scale can dip far enough for a moment to
          // begin a lift of its own partway through, so it starts at
          // whichever came first, the lift or the first turn.
          this.lift = null
          if (lift.at < turns[0]) turns.unshift(lift.at)
          this.toldLevel = Math.max(lift.levelG, this.levelBefore(turns[0], BEFORE_MS) ?? -Infinity)
        } else {
          // The weight it is happening at: where the brewer stood as it
          // began, up to and including the first turn. The middle of its own
          // readings is only the answer when there is nothing before it.
          const since = recent.filter((s) => s.at >= turns[0]).map((s) => s.g)
          this.toldLevel = this.levelBefore(turns[0], BEFORE_MS) ?? median(since)
        }
      }
      return { kind: 'swirling', fresh, startAt: turns[0], lastTurnAt: turns[turns.length - 1], levelG: this.toldLevel }
    }
    return { kind: 'none' }
  }

  /** The highest reading in the `spanMs` up to and including `at`, or null with none there. */
  private levelBefore(at: number, spanMs: number): number | null {
    let best: number | null = null
    for (const s of this.recent) {
      if (s.at > at || at - s.at > spanMs) continue
      if (best === null || s.g > best) best = s.g
    }
    return best
  }

  /**
   * Follows the reading up and down, and notes each time it turns: comes
   * back `SWING_G` from the furthest it had got. The turn is put at the
   * moment the reading left that point, not when it first reached it, so a
   * level held for half a minute and then swirled turns when the swirl
   * starts.
   */
  private track(sample: Sample): void {
    const { at, g } = sample
    if (this.dir === 0) {
      // Not heading anywhere yet: wait for it to move SWING_G from the lowest
      // or highest it has been.
      if (!this.low || g <= this.low.g) this.low = sample
      if (!this.high || g >= this.high.g) this.high = sample
      if (g - this.low.g >= SWING_G) {
        this.dir = 1
        this.extreme = sample
      } else if (this.high.g - g >= SWING_G) {
        this.dir = -1
        this.extreme = sample
      }
      return
    }
    const extreme = this.extreme as Sample
    const beyond = this.dir === 1 ? g >= extreme.g : g <= extreme.g
    if (beyond) {
      this.extreme = sample
    } else if (Math.abs(g - extreme.g) <= 0.5) {
      // Still at it, near enough: it has not left yet.
      this.extreme = { at, g: extreme.g }
    } else if (Math.abs(g - extreme.g) >= SWING_G) {
      const turnAt = extreme.at
      const last = this.turns[this.turns.length - 1]
      if (last !== undefined && turnAt - last > GAP_MS && !this.told) this.turns = []
      this.turns.push(turnAt)
      this.dir = this.dir === 1 ? -1 : 1
      this.extreme = sample
    }
  }

  private forgetWobble(sample: Sample): void {
    this.turns = []
    this.told = false
    this.dir = 0
    this.extreme = null
    this.low = sample
    this.high = sample
  }
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = values.slice().sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
