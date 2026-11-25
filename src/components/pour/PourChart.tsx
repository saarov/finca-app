import { useId, useMemo } from 'react'
import { AxisBottom } from '@visx/axis'
import { RectClipPath } from '@visx/clip-path'
import { curveMonotoneX, curveStepAfter } from '@visx/curve'
import { LinearGradient } from '@visx/gradient'
import { Group } from '@visx/group'
import { useParentSize } from '@visx/responsive'
import { scaleLinear } from '@visx/scale'
import { AreaClosed, LinePath } from '@visx/shape'
import { formatClock } from '../../lib/format'
import { jugMarks, planLevelAt, spreadMarks, type PlanStep } from '../../lib/pourPlan'

/**
 * The pour, drawn: water against time. One drawing for both places a pour is
 * shown, the brew in progress and the brew looked back on, so the graph
 * somebody poured against is the graph they find in History afterwards.
 *
 * It reads as a jug seen from the side.
 *
 * The plan is an outline, a thin step line in the water blue: how high the
 * water should stand, and when. The fill is only ever what has actually been
 * poured. With no scale that is the plan as far as the clock has got, in the
 * same blue, because the clock is all there is to go on. With a scale it is
 * what the scale read, in the accent: the copper line is the scale's wherever
 * it appears. There is never more than one fill, so there is never a question
 * about which shape is the brew. "Ahead" and "behind" are the gap between the
 * copper and the outline, which can be seen rather than worked out.
 *
 * The weights stand down the right-hand side like the marks on the jug. They
 * used to sit on the steps themselves, each over the start of its own, which
 * reads well for three pours a minute apart and falls into a pile for five
 * pours a few seconds apart: the labels had to be stacked clear of each other
 * and haloed against the lines running under them. On the side they are a
 * column in the order they are poured, every one of them always there, and a
 * dotted line carries each back to its step.
 *
 * Built on visx rather than by hand. It is still SVG, so every colour is a
 * theme token and the dark theme costs nothing, and the type is set in real
 * pixels against a measured width instead of scaling with a viewBox, which is
 * what keeps a weight 11px on every phone. This is the only file that imports
 * the library, and it is fetched as a chunk of its own (see `PourChartFrame`)
 * so none of it is in the first paint.
 */
export interface PourChartProps {
  /** What the graph says, for whoever cannot see it. */
  label: string
  height: number
  /** The plan. Empty for a brew that was not poured against one. */
  steps: readonly PlanStep[]
  /** The weight at the top of the plot. */
  topG: number
  /**
   * The highest a reading is drawn. The live graph is about the plan, and one
   * heavy pour should not shrink it, so an overpour is drawn a little over the
   * top and no further.
   */
  ceilingG?: number
  /** The time at the right-hand edge. */
  spanS: number
  /** Where the clock is. Null for a brew that is over. */
  playheadS?: number | null
  /** Past the target: the playhead takes the colour the timer does. */
  over?: boolean
  currentIndex?: number | null
  /** The scale's readings, one per step of `stepS`. Null where it read nothing. */
  poured?: readonly (number | null)[]
  stepS?: number
  /** What the chart stands on, for the ring that lifts the dot off the lines. */
  backdrop: 'ground' | 'surface'
  /**
   * Swirls the scale saw, in seconds of brew time (scale/swirl.ts). Each is
   * marked over the line where it happened.
   */
  swirls?: readonly { s: number; e: number }[]
  /** With no plan to mark the side, the one weight worth marking. */
  endMarkG?: number | null
  /** Draw the outline in, for a graph arriving as the brew starts. */
  drawIn?: boolean
  /**
   * An espresso machine's pump pressure, bar, one per step of `stepS`
   * (lib/machineSession.tsx). Drawn as a thin water-blue line on a scale of
   * its own, nought to twelve bar up the same height, with its peak written
   * over it: the copper line stays the weight, as it is everywhere.
   */
  pressure?: readonly (number | null)[]
  /**
   * Another shot to compare against, at the same step: its weight and its
   * pressure, drawn dashed and faint under this one's, so a shot being dialled
   * in can be held against the one before it.
   */
  ghost?: { g?: readonly (number | null)[]; bar?: readonly (number | null)[] } | null
}

const PAD = { top: 24, bottom: 22, left: 4 }
/**
 * Room on the right for the widest weight, "1000 g" at the larger size, and
 * a little more: past the target the dot stands at the plot's edge, right
 * beside the top mark.
 */
const GUTTER = 54
/** The swirl mark: how wide, and how far each wave rises and falls. */
const SWIRL_MARK_W = 18
const SWIRL_MARK_RISE = 3.5

/** Three waves, centred on (cx, cy). */
function swirlWave(cx: number, cy: number): string {
  const half = SWIRL_MARK_W / 6
  let d = `M${(cx - SWIRL_MARK_W / 2).toFixed(1)} ${cy.toFixed(1)}`
  for (let i = 0; i < 6; i++) {
    const rise = i % 2 === 0 ? -SWIRL_MARK_RISE : SWIRL_MARK_RISE
    d += ` q${(half / 2).toFixed(2)} ${rise * 2} ${half.toFixed(2)} 0`
  }
  return d
}

const MARK_LINE = 15
const TICK_ROOM = 34
/** The pressure scale's top: a shot runs at nine, and a little room over it. */
const PRESSURE_TOP_BAR = 12

interface Reading {
  s: number
  g: number | null
}

export function PourChart({
  label,
  height,
  steps,
  topG,
  ceilingG = Infinity,
  spanS,
  playheadS = null,
  over = false,
  currentIndex = null,
  poured = [],
  stepS = 0.5,
  backdrop,
  swirls = [],
  endMarkG = null,
  drawIn = false,
  pressure = [],
  ghost = null,
}: PourChartProps) {
  // No debounce: the first measurement is the first frame the graph can be
  // drawn in, and holding it back 300ms would open every brew on a blank box.
  const { parentRef, width } = useParentSize<HTMLDivElement>({
    debounceTime: 0,
    ignoreDimensions: ['height', 'top', 'left'],
  })
  // Gradient and clip-path ids are document-global; a colon in one breaks url(#…).
  const uid = useId().replace(/:/g, '')

  const marks = useMemo(() => {
    const planned = jugMarks(steps)
    if (planned.length > 0 || endMarkG === null) return planned
    return [{ grams: endMarkG, steps: [] }]
  }, [steps, endMarkG])

  const plotLeft = PAD.left
  const plotRight = Math.max(plotLeft, width - (marks.length > 0 ? GUTTER : PAD.left))
  const plotTop = PAD.top
  const plotBottom = height - PAD.bottom

  const x = useMemo(
    () => scaleLinear<number>({ domain: [0, Math.max(1, spanS)], range: [plotLeft, plotRight], clamp: true }),
    [spanS, plotLeft, plotRight],
  )
  const y = useMemo(
    () => scaleLinear<number>({ domain: [0, Math.max(1, topG)], range: [plotBottom, plotTop] }),
    [topG, plotBottom, plotTop],
  )
  const yReading = (g: number) => y(Math.max(0, Math.min(g, ceilingG)))

  // The plan as points for a step-after line: up from the baseline at the
  // first stage, across each stage at its level, and held to the edge, since
  // past the last stage the water stays where the plan left it.
  const planPoints = useMemo(() => {
    if (steps.length === 0) return []
    const last = steps[steps.length - 1]
    return [
      { s: steps[0].start, g: 0 },
      ...steps.map((st) => ({ s: st.start, g: st.level })),
      { s: Math.max(last.end, spanS), g: last.level },
    ]
  }, [steps, spanS])

  const readings = useMemo<Reading[]>(() => poured.map((g, i) => ({ s: i * stepS, g })), [poured, stepS])
  let lastReading: { s: number; g: number } | null = null
  for (let i = readings.length - 1; i >= 0; i--) {
    const g = readings[i].g
    if (g !== null) {
      lastReading = { s: readings[i].s, g }
      break
    }
  }
  const hasPoured = lastReading !== null

  // The weight the water should be standing at now: the last pour the clock
  // has reached, which stays the answer through a drawdown.
  let currentPour: number | null = null
  if (currentIndex !== null) {
    for (const st of steps) {
      if (st.i > currentIndex) break
      if (st.pourTo !== null) currentPour = st.i
    }
  }

  // Everything that only changes when the plan, the stage or the width does.
  // The clock moves ten times a second and the scale's line four; none of
  // this needs redrawing for either.
  const still = useMemo(() => {
    if (width <= 0) return null

    const markY = spreadMarks(
      marks.map((m) => y(m.grams) + 4),
      MARK_LINE,
      12,
      plotBottom + 4,
    )

    // Stage starts along the foot, on the axis the playhead moves along, so
    // the time of the next pour can be read off it. Two starts too close to
    // print side by side keep the one that matters now.
    const ticks: { s: number; current: boolean }[] = []
    if (steps.length === 0) {
      ticks.push({ s: 0, current: false }, { s: spanS, current: false })
    } else {
      for (const st of steps) {
        if (st.i === 0) continue
        const tick = { s: st.start, current: st.i === currentIndex }
        const prev = ticks[ticks.length - 1]
        if (!prev || x(tick.s) - x(prev.s) >= TICK_ROOM) ticks.push(tick)
        else if (tick.current && !prev.current) ticks[ticks.length - 1] = tick
      }
    }
    const tickAt = new Map(ticks.map((t) => [t.s, t]))

    return (
      <>
        {/* Each weight carried across to its mark. */}
        {marks.map((mark) => {
          // From where the plan leaves this level, which is after any stage
          // that only holds it. The last level runs to the edge by itself.
          const first = steps.findIndex((st) => st.i === mark.steps[0])
          if (first < 0) return null
          let held = first
          while (held + 1 < steps.length && steps[held + 1].level === steps[first].level) held++
          if (held === steps.length - 1 || x(steps[held].end) >= plotRight - 1) return null
          return (
            <line
              key={mark.grams}
              x1={x(steps[held].end)}
              x2={plotRight}
              y1={y(mark.grams)}
              y2={y(mark.grams)}
              stroke="var(--hairline)"
              strokeWidth={1}
              strokeDasharray="2 4"
            />
          )
        })}

        <AxisBottom
          scale={x}
          top={plotBottom}
          tickValues={ticks.map((t) => t.s)}
          tickFormat={(v) => formatClock(Number(v))}
          stroke="var(--hairline)"
          tickStroke="var(--hairline)"
          tickLength={5}
          tickLabelProps={(v) => ({
            fill: tickAt.get(Number(v))?.current ? 'var(--ink)' : 'var(--muted)',
          })}
          tickComponent={({ x: tx, y: ty, fill, formattedValue }) => (
            // A time at either end is set against the edge, not centred on it
            // and half off the graph.
            <text
              x={tx}
              y={ty}
              textAnchor={tx < 16 ? 'start' : tx > width - 16 ? 'end' : 'middle'}
              className="tnum"
              fontSize={11}
              fill={fill}
            >
              {formattedValue}
            </text>
          )}
        />

        {planPoints.length > 0 && (
          <LinePath
            data={planPoints}
            x={(d) => x(d.s)}
            y={(d) => y(d.g)}
            curve={curveStepAfter}
            stroke="var(--water)"
            strokeOpacity={0.5}
            strokeWidth={1.5}
            strokeLinejoin="round"
            pathLength={drawIn ? 1 : undefined}
            className={drawIn ? 'plan-draw' : undefined}
          />
        )}

        {marks.map((mark, k) => {
          const current =
            mark.steps.length === 0 || (currentPour !== null && mark.steps.includes(currentPour))
          return (
            <text
              key={mark.grams}
              x={width}
              y={markY[k]}
              textAnchor="end"
              className="jug-mark tnum"
              fontSize={current ? 13 : 11}
              fontWeight={current ? 600 : 500}
              fill={current ? 'var(--ink)' : 'var(--muted)'}
            >
              {mark.grams} g
            </text>
          )
        })}
      </>
    )
  }, [width, marks, steps, planPoints, x, y, plotBottom, plotRight, spanS, currentIndex, currentPour, drawIn])

  // Each swirl as a place to draw its mark: over the middle of it, a little
  // above the line, which by then has been drawn straight through it (see
  // `CurveRecorder.swirl`). One with no reading under it, a swirl done with
  // the brewer lifted off just before the stop, stands over the last reading
  // before it.
  const swirlMarks = swirls.map((swirl) => {
    const mid = (swirl.s + swirl.e) / 2
    let g: number | null = null
    for (let i = Math.min(readings.length - 1, Math.round(mid / stepS)); i >= 0 && g === null; i--) g = readings[i].g
    return {
      key: swirl.s,
      // Kept clear of both edges and of the top, whatever it is over.
      x: Math.min(Math.max(x(mid), plotLeft + SWIRL_MARK_W / 2), plotRight - SWIRL_MARK_W / 2),
      y: Math.max(8, yReading(g ?? 0) - 13),
    }
  })

  // The pressure line, and its peak, the one figure on it worth writing.
  const pressureTop = Math.max(
    PRESSURE_TOP_BAR,
    ...pressure.map((v) => v ?? 0),
    ...(ghost?.bar ?? []).map((v) => v ?? 0),
  )
  const ghostG = (ghost?.g ?? []).map((g, i) => ({ s: i * stepS, g }))
  const ghostBar = (ghost?.bar ?? []).map((bar, i) => ({ s: i * stepS, bar }))
  const yBar = (bar: number) => plotBottom - (Math.max(0, bar) / pressureTop) * (plotBottom - plotTop)
  const pressurePoints = pressure.map((bar, i) => ({ s: i * stepS, bar }))
  let peak: { s: number; bar: number } | null = null
  for (const point of pressurePoints) {
    if (point.bar !== null && (peak === null || point.bar > peak.bar)) peak = { s: point.s, bar: point.bar }
  }

  const playX = playheadS === null ? null : x(playheadS)
  const dot = lastReading
    ? { x: x(lastReading.s), y: yReading(lastReading.g), fill: 'var(--accent)' }
    : playheadS !== null && steps.length > 0
      ? { x: x(playheadS), y: y(planLevelAt(steps, playheadS)), fill: over ? 'var(--overrun)' : 'var(--water)' }
      : null

  return (
    <div ref={parentRef} className="w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} className="block overflow-visible">
          <defs>
            {/* Both fills fade towards the baseline, measured against the plot
                and not against the shape, so the fade stays put while the
                shape under it grows. */}
            <LinearGradient
              id={`${uid}-water`}
              from="var(--water)"
              to="var(--water)"
              fromOpacity={0.34}
              toOpacity={0.06}
              gradientUnits="userSpaceOnUse"
              x1={0}
              x2={0}
              y1={plotTop}
              y2={plotBottom}
            />
            <LinearGradient
              id={`${uid}-poured`}
              from="var(--accent)"
              to="var(--accent)"
              fromOpacity={0.3}
              toOpacity={0.04}
              gradientUnits="userSpaceOnUse"
              x1={0}
              x2={0}
              y1={plotTop}
              y2={plotBottom}
            />
            {/* What is behind the playhead. */}
            <RectClipPath id={`${uid}-done`} x={0} y={0} width={Math.max(0, playX ?? 0)} height={height} />
          </defs>

          {hasPoured ? (
            <AreaClosed<Reading>
              data={readings}
              x={(d) => x(d.s)}
              y={(d) => yReading(d.g ?? 0)}
              yScale={y}
              defined={(d) => d.g !== null}
              curve={curveMonotoneX}
              fill={`url(#${uid}-poured)`}
            />
          ) : (
            playX !== null &&
            planPoints.length > 0 && (
              <AreaClosed
                data={planPoints}
                x={(d) => x(d.s)}
                y={(d) => y(d.g)}
                yScale={y}
                curve={curveStepAfter}
                fill={`url(#${uid}-water)`}
                clipPath={`url(#${uid}-done)`}
              />
            )
          )}

          {still}

          {/* Without a scale the plan behind the clock is drawn at full
              strength: the brew fills the outline in as it goes. With one,
              the copper line is what has happened and the outline stays an
              outline all the way along. */}
          {!hasPoured && playX !== null && planPoints.length > 0 && (
            <LinePath
              data={planPoints}
              x={(d) => x(d.s)}
              y={(d) => y(d.g)}
              curve={curveStepAfter}
              stroke="var(--water)"
              strokeWidth={2}
              strokeLinejoin="round"
              clipPath={`url(#${uid}-done)`}
            />
          )}

          {/* The clock, standing in the graph. Moved, not redrawn. */}
          {playX !== null && (
            <Group left={playX}>
              <line
                // To just above where an overpour is drawn to, so the dot
                // never sits clear of the top of its own line.
                y1={plotTop - 18}
                y2={plotBottom}
                stroke={over ? 'var(--overrun)' : 'var(--ink)'}
                strokeOpacity={over ? 0.7 : 0.22}
                strokeWidth={1}
              />
            </Group>
          )}

          {/* Monotone, so the half-second steps of the scale read as one pour
              rather than a staircase of their own, and so the line never
              swings past a reading to do it: a smoother curve would draw
              weights the scale never showed. A dropout stays a gap. */}
          {hasPoured && (
            <LinePath<Reading>
              data={readings}
              x={(d) => x(d.s)}
              y={(d) => yReading(d.g ?? 0)}
              defined={(d) => d.g !== null}
              curve={curveMonotoneX}
              stroke="var(--accent)"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* The shot to compare against, under this one: dashed, and fainter. */}
          {ghostBar.some((d) => d.bar !== null) && (
            <LinePath<{ s: number; bar: number | null }>
              data={ghostBar}
              x={(d) => x(d.s)}
              y={(d) => yBar(d.bar ?? 0)}
              defined={(d) => d.bar !== null}
              curve={curveMonotoneX}
              stroke="var(--water)"
              strokeOpacity={0.45}
              strokeWidth={1.5}
              strokeDasharray="3 4"
            />
          )}
          {ghostG.some((d) => d.g !== null) && (
            <LinePath<{ s: number; g: number | null }>
              data={ghostG}
              x={(d) => x(d.s)}
              y={(d) => yReading(d.g ?? 0)}
              defined={(d) => d.g !== null}
              curve={curveMonotoneX}
              stroke="var(--accent)"
              strokeOpacity={0.45}
              strokeWidth={1.75}
              strokeDasharray="3 4"
            />
          )}

          {peak && peak.bar > 0 && (
            <>
              <LinePath<{ s: number; bar: number | null }>
                data={pressurePoints}
                x={(d) => x(d.s)}
                y={(d) => yBar(d.bar ?? 0)}
                defined={(d) => d.bar !== null}
                curve={curveMonotoneX}
                stroke="var(--water)"
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <text
                x={Math.min(Math.max(x(peak.s), plotLeft + 24), plotRight - 24)}
                y={Math.max(11, yBar(peak.bar) - 8)}
                textAnchor="middle"
                className="tnum"
                fontSize={11}
                fontWeight={500}
                fill="var(--water)"
              >
                {peak.bar.toFixed(1)} bar
              </text>
            </>
          )}

          {/* A swirl: a short wave over the line where the brewer was spun.
              A wave because that is what the reading did, and because nothing
              else on the graph is one, so it needs no key. Drawn twice, the
              first time wide and in the colour of what the chart stands on,
              which lifts it off the plan's outline and the playhead where it
              crosses them. Plain coordinates and no transform: this graph has
              been caught out before by what Safari will not draw. */}
          {swirlMarks.map((mark) => {
            const d = swirlWave(mark.x, mark.y)
            return (
              <g key={mark.key} className="swirl-mark" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d={d} stroke={backdrop === 'surface' ? 'var(--surface)' : 'var(--ground)'} strokeWidth={5.5} />
                <path d={d} stroke="var(--accent)" strokeWidth={1.75} />
              </g>
            )
          })}

          {dot && (
            <circle
              cx={dot.x}
              cy={dot.y}
              r={4.5}
              fill={dot.fill}
              stroke={backdrop === 'surface' ? 'var(--surface)' : 'var(--ground)'}
              strokeWidth={2}
            />
          )}
        </svg>
      )}
    </div>
  )
}
