import { useMemo } from 'react'
import type { Stage } from '../lib/methods'
import { planLabel, planSteps } from '../lib/pourPlan'
import { CURVE_STEP_S } from '../lib/scale/curve'
import type { Swirl } from '../lib/scale/swirl'
import { formatClock } from '../lib/format'
import { PourChartFrame } from './pour/PourChartFrame'

/**
 * Tall enough that the shape reads from where the kettle is. It was 112px,
 * which left the steps of a three-pour plan about thirty pixels apart.
 */
const POUR_GRAPH_H = 176
/**
 * On a short screen (see `useShortScreen` in Brew.tsx): enough for the steps
 * of a three-pour plan to stay apart, and the difference is what keeps Pause
 * and Stop above the tab bar in Safari with its toolbars showing.
 */
const POUR_GRAPH_COMPACT_H = 136

/**
 * The pour in progress, drawn: water against time, with the clock as the
 * playhead.
 *
 * A timed plan used to run as a table under the timer — a row per stage, the
 * current one in the accent. It said everything, but only to somebody close
 * enough to read five rows of 15px text, and the person it is for is standing
 * at the counter holding a kettle. A shape says the same thing at arm's
 * length: how high the water should be by now, how far off the next pour is,
 * and how much of the brew is left.
 *
 * Nothing the table said is lost. Every pour still shows the weight to pour
 * to, because the reason the table showed every stage — if the timing has
 * drifted, the weight still has to be readable without waiting for the app to
 * agree the stage has started — holds just as well for a graph. The stage's
 * name is already the headline above the clock.
 *
 * Timed plans only. Run by the scale, a plan has no time axis to draw on, and
 * the list (StageTicker) is still the honest way to show it.
 *
 * This is the brew's half of the drawing: what the plan is and where the
 * clock has got to. How it looks, and why, is in `pour/PourChart`, which a
 * saved brew in History draws with too.
 */
export function PourGraph({
  stages,
  targetS,
  totalWaterG,
  elapsedS,
  currentIndex,
  actual = [],
  swirls = [],
  className = 'mt-6',
  compact = false,
}: {
  /** A short screen: the graph gives up some height. */
  compact?: boolean
  /** Spacing above, for the one caller that puts a switch there. */
  className?: string
  stages: Stage[]
  targetS: number
  totalWaterG: number
  elapsedS: number
  currentIndex: number
  /** The scale's readings so far, one per curve step. Empty without a scale. */
  actual?: readonly (number | null)[]
  /** The swirls the scale has seen so far, marked over the line. */
  swirls?: readonly Swirl[]
}) {
  const steps = useMemo(() => planSteps(stages, totalWaterG, targetS), [stages, totalWaterG, targetS])
  const label = useMemo(() => planLabel(steps, stages) + swirlLabel(swirls), [steps, stages, swirls])

  return (
    <div className={`w-full ${className}`}>
      <PourChartFrame
        label={label}
        height={compact ? POUR_GRAPH_COMPACT_H : POUR_GRAPH_H}
        steps={steps}
        topG={totalWaterG}
        // An overpour is drawn as far as a little over the top and no further:
        // the graph is about the plan, and one heavy pour should not shrink it.
        ceilingG={totalWaterG * 1.12}
        // Past the target the axis stretches with the clock rather than
        // letting the playhead run off the edge.
        spanS={Math.max(1, targetS, elapsedS)}
        playheadS={elapsedS}
        over={elapsedS >= targetS}
        currentIndex={currentIndex}
        poured={actual}
        swirls={swirls}
        stepS={CURVE_STEP_S}
        backdrop="ground"
        drawIn
      />
    </div>
  )
}

/** The swirls in words, to go on the end of a graph's label. Nothing when there are none. */
export function swirlLabel(swirls: readonly Swirl[]): string {
  if (swirls.length === 0) return ''
  return `. Swirled at ${swirls.map((swirl) => formatClock(Math.round(swirl.s))).join(' and ')}`
}
