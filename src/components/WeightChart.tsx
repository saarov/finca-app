import { useMemo } from 'react'
import { finalGrams, hasWeights, type WeightCurve } from '../lib/scale/curve'
import { shotFacts } from '../lib/machine/shotFacts'
import { formatClock } from '../lib/format'
import type { Stage } from '../lib/methods'
import { planIsTimed, planSteps } from '../lib/pourPlan'
import { PourChartFrame } from './pour/PourChartFrame'
import { swirlLabel } from './PourGraph'

const WEIGHT_CHART_H = 168
const PROGRAM_NAMES = { p1: 'P1', p2: 'P2', p3: 'P3', man: 'Manual' } as const

/**
 * A saved brew's weight against time, as the scale read it.
 *
 * The same drawing as the live pour graph (`pour/PourChart`), looked at
 * afterwards: the copper line and its fill are what the scale read, and
 * behind them, when the brew was poured against a timed plan, the plan's
 * outline and its weights down the side, exactly as they stood while it was
 * being poured. So where the pour ran ahead of the plan or fell behind it
 * can be seen on the saved brew, which the curve on its own never showed.
 *
 * There is no playhead, because the brew is over; the dot sits where the
 * scale's line ends. A swirl the scale saw keeps its mark, a short wave over
 * the line, where the live graph put it. A brew with no timed plan has nothing to mark the side
 * with, so the one mark is what ended up on the scale.
 *
 * Under it, the two figures worth having that the line does not say out
 * loud: where it finished, and how fast the fastest pour went.
 *
 * An espresso shot the machine pulled (lib/machineSession.tsx) also carries
 * the pump pressure, drawn as a thin blue line under the same clock, with
 * its peak written on it. Under a shot the second figure is the program the
 * machine ran rather than the fastest pour, which for a shot is just its
 * flow. A shot pulled with no scale has no weights at all, and is the
 * pressure line alone.
 *
 * A shot also gets the figures `machine/shotFacts.ts` reads off it, in place
 * of the two lines under a pour, and can be drawn over the shot before it
 * (`previous`), dashed: the comparison that dialling in is.
 */
export function WeightChart({
  curve,
  stages = [],
  targetS = null,
  totalWaterG = 0,
  previous = null,
}: {
  curve: WeightCurve
  /** The shot to compare this one with, and when it was pulled, in words. */
  previous?: { curve: WeightCurve; when: string } | null
  /** The brew's plan, if it had one. Only a timed plan is drawn. */
  stages?: readonly Stage[]
  targetS?: number | null
  /** What the plan's weights are shares of. */
  totalWaterG?: number
}) {
  const total = finalGrams(curve) ?? 0
  const curveSpanS = Math.max(curve.stepS, (curve.g.length - 1) * curve.stepS)
  const peak = peakFlow(curve)
  const weighed = hasWeights(curve)
  const peakBar = curve.bar ? Math.max(0, ...curve.bar.map((v) => v ?? 0)) : null
  const shot = peakBar !== null && peakBar > 0
  const facts = shot ? shotFacts(curve) : null
  const ghost = shot && previous?.curve.bar ? previous.curve : null
  const ghostSpanS = ghost ? (ghost.g.length - 1) * ghost.stepS : 0

  const steps = useMemo(() => {
    if (!planIsTimed(stages) || totalWaterG <= 0) return []
    // The last stage runs to the target; a plan saved without one runs to
    // the end of the pour.
    return planSteps(stages, totalWaterG, targetS ?? curveSpanS)
  }, [stages, totalWaterG, targetS, curveSpanS])

  // Unlike the live graph, nothing is clipped: this is a record, and a pour
  // that went over the plan is drawn as far over as it went.
  const topG = useMemo(
    () =>
      Math.max(
        1,
        steps.length > 0 ? totalWaterG : 0,
        ...curve.g.map((v) => v ?? 0),
        ...(ghost?.g ?? []).map((v) => v ?? 0),
      ),
    [steps, totalWaterG, curve, ghost],
  )
  // A brew stopped short of its target still shows the whole plan, and a
  // shot drawn over a longer one shows all of the longer one.
  const spanS = Math.max(steps.length > 0 ? Math.max(curveSpanS, targetS ?? 0) : curveSpanS, ghostSpanS)

  return (
    <div className="rounded-lg bg-surface px-5 pb-4 pt-5 shadow-sm">
      <PourChartFrame
        label={
          (weighed
            ? `Weight over the brew: ${total} grams after ${formatClock(curveSpanS)}${swirlLabel(curve.swirls ?? [])}`
            : `The shot over ${formatClock(curveSpanS)}`) +
          (shot ? `, the pump pressure peaking at ${peakBar.toFixed(1)} bar` : '')
        }
        height={WEIGHT_CHART_H}
        steps={steps}
        topG={topG}
        spanS={spanS}
        poured={curve.g}
        swirls={curve.swirls}
        stepS={curve.stepS}
        backdrop="surface"
        endMarkG={weighed ? total : null}
        pressure={shot ? curve.bar : undefined}
        ghost={ghost ? { g: ghost.g, bar: ghost.bar } : null}
      />
      {ghost && previous && (
        <p className="mt-2 flex items-center gap-2 text-caption text-muted">
          <svg width="22" height="6" aria-hidden="true" className="shrink-0">
            <line x1="1" x2="21" y1="3" y2="3" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="3 4" />
          </svg>
          The shot before, {previous.when}
        </p>
      )}
      {facts ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-hairline pt-3">
          <Fact label="First drops" value={facts.firstDropsS === null ? '—' : formatClock(facts.firstDropsS)} />
          <Fact
            label="Pre-infusion"
            value={facts.preinfusion ? `${facts.preinfusion.s} s at ${facts.preinfusion.bar.toFixed(1)} bar` : 'none'}
          />
          <Fact label="Pressure" value={facts.pressureBar === null ? '—' : `${facts.pressureBar.toFixed(1)} bar`} />
          <Fact
            label="Peak flow"
            value={facts.peakFlow ? `${facts.peakFlow.value.toFixed(1)} ${facts.peakFlow.unit}` : '—'}
          />
          {weighed && <Fact label="In the cup" value={`${total} g`} />}
          {curve.prog && <Fact label="Program" value={PROGRAM_NAMES[curve.prog]} />}
        </dl>
      ) : (
      <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-hairline pt-3 text-caption">
        {weighed ? (
          <span className="text-muted">
            On the scale <span className="tnum text-ink">{total} g</span>
          </span>
        ) : (
          <span className="text-muted">
            Pressure up to <span className="tnum text-ink">{peakBar?.toFixed(1)} bar</span>
          </span>
        )}
        {shot && curve.prog ? (
          <span className="text-muted">
            Program <span className="text-ink">{PROGRAM_NAMES[curve.prog]}</span>
          </span>
        ) : peak !== null && (
          <span className="text-muted">
            Fastest pour <span className="tnum text-ink">{peak} g/s</span>
          </span>
        )}
      </div>
      )}
    </div>
  )
}

/** A shot's figure: the label over the value, so neither wraps in a half-width column. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="tnum mt-0.5 text-body text-ink">{value}</dd>
    </div>
  )
}

/**
 * The steepest second of the brew. Over a second rather than a single step,
 * because one half-second step catches the splash of the kettle landing and
 * reports a pour nobody could sustain.
 */
function peakFlow(curve: WeightCurve): number | null {
  const span = Math.max(1, Math.round(1 / curve.stepS))
  let best: number | null = null
  for (let i = span; i < curve.g.length; i++) {
    const a = curve.g[i - span]
    const b = curve.g[i]
    if (a === null || b === null) continue
    const rate = (b - a) / (span * curve.stepS)
    if (best === null || rate > best) best = rate
  }
  return best !== null && best > 0 ? Math.round(best * 10) / 10 : null
}
