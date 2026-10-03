import { useEffect, useId, useRef, useState } from 'react'
import { stageWaterG, type Stage } from '../lib/methods'
import { formatClock } from '../lib/format'
import { curveRuns } from '../lib/scale/curve'

/**
 * The pour, drawn: water against time, with the clock as the playhead.
 *
 * A timed plan used to run as a table under the timer — a row per stage, the
 * current one in the accent. It said everything, but only to somebody close
 * enough to read five rows of 15px text, and the person it is for is standing
 * at the counter holding a kettle. A step line says the same thing as a shape:
 * how high the water should be by now, how far off the next pour is, and how
 * much of the brew is left, all at arm's length.
 *
 * Nothing the table said is lost. Each step still carries the weight to pour
 * to, because the reason the table showed every stage — if the timing has
 * drifted, the weight still has to be readable without waiting for the app to
 * agree the stage has started — holds just as well for a graph. The stage's
 * name is already the headline above the clock.
 *
 * Timed plans only. Run by the scale, a plan has no time axis to draw on, and
 * the list (StageTicker) is still the honest way to show it.
 *
 * The water is the water token, the same blue the ice panel and the Iced
 * badge use, so "this line is water" needs no legend. The part of the line
 * already behind the playhead is drawn at full strength and the part ahead is
 * lighter: the brew fills the graph in as it goes.
 *
 * With a scale connected, what is actually on the scale is drawn over the
 * plan in the accent: the line to pour along and the line actually poured,
 * on one set of axes, so "ahead" and "behind" are a gap you can see rather
 * than a sum to do.
 */
export function PourGraph({
  stages,
  targetS,
  totalWaterG,
  elapsedS,
  currentIndex,
  actual = [],
  className = 'mt-6',
}: {
  /** Spacing above, for the one caller that puts a switch there. */
  className?: string
  stages: Stage[]
  targetS: number
  totalWaterG: number
  elapsedS: number
  currentIndex: number
  /** The scale's readings so far, one per curve step. Empty without a scale. */
  actual?: readonly (number | null)[]
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  // Clip-path ids are document-global; a colon in one breaks url(#…).
  const uid = useId().replace(/:/g, '')

  // Measured, so the labels stay 11px on every phone instead of scaling with
  // a viewBox.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const H = 112
  const PAD = { top: 20, right: 4, bottom: 20, left: 4 }
  const innerW = Math.max(0, width - PAD.left - PAD.right)
  const innerH = H - PAD.top - PAD.bottom
  // Past the target the axis stretches with the clock rather than letting
  // the playhead run off the edge.
  const spanS = Math.max(1, targetS, elapsedS)
  const x = (s: number) => PAD.left + (Math.min(s, spanS) / spanS) * innerW
  const y = (g: number) => PAD.top + (1 - g / Math.max(1, totalWaterG)) * innerH
  // An overpour is drawn as far as a little over the top and no further: the
  // graph is about the plan, and one heavy pour should not shrink it.
  const yActual = (g: number) => y(Math.max(0, Math.min(g, totalWaterG * 1.12)))
  const poured = curveRuns(actual)
    .map((run) => run.map((p, k) => `${k === 0 ? 'M' : 'L'}${x(p.s)},${yActual(p.g)}`).join(' '))
    .join(' ')

  // Each stage as a flat run at the level it pours to, from its start to the
  // next stage's. A stage that pours nothing (a drawdown) holds the level
  // before it.
  const steps: { i: number; start: number; end: number; level: number; label: number | null }[] = []
  let level = 0
  stages.forEach((stage, i) => {
    const start = stage.atS ?? 0
    const end = stages[i + 1]?.atS ?? targetS
    const water = stageWaterG(stage, totalWaterG)
    if (water !== null) level = water
    steps.push({ i, start, end: Math.max(end, start), level, label: water })
  })

  const path = steps
    .map((st, k) => `${k === 0 ? `M${x(st.start)},${y(0)} ` : ''}L${x(st.start)},${y(st.level)} L${x(st.end)},${y(st.level)}`)
    .join(' ')
  const area = `${path} L${x(steps[steps.length - 1]?.end ?? targetS)},${y(0)} Z`
  const playX = x(elapsedS)

  // A weight over the start of every step, always — including the ones not
  // reached yet, because what to pour to next is exactly what somebody glances
  // over to find out. This used to drop a label that landed within 40px of
  // the one before it unless its stage was current, which on a plan with two
  // pours close together hid the second pour's weight until the moment it
  // was needed, too late to be any use.
  //
  // So nothing is dropped. Labels only collide when they are close in both
  // directions, and each step sits higher than the last, so a clash is fixed
  // by lifting the later label clear of the earlier one. A label that would
  // run off the right edge is set to end at the step instead of starting
  // there.
  const LABEL_W = 44
  const LINE_H = 14
  const labels: { i: number; x: number; y: number; text: string; anchor: 'start' | 'end' }[] = []
  for (const st of steps) {
    if (st.label === null) continue
    const atRight = x(st.start) + 3 + LABEL_W > width - PAD.right
    const lx = atRight ? Math.min(x(st.end), width - PAD.right) - 3 : x(st.start) + 3
    let ly = y(st.level) - 6
    for (const prev of labels) {
      const left = (l: { x: number; anchor: 'start' | 'end' }) => (l.anchor === 'start' ? l.x : l.x - LABEL_W)
      const overlapX = Math.abs(left({ x: lx, anchor: atRight ? 'end' : 'start' }) - left(prev)) < LABEL_W
      if (overlapX && Math.abs(ly - prev.y) < LINE_H) ly = prev.y - LINE_H
    }
    labels.push({ i: st.i, x: lx, y: ly, text: `${st.label} g`, anchor: atRight ? 'end' : 'start' })
  }

  return (
    <div ref={ref} className={`w-full ${className}`}>
      {width > 0 ? (
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`Pour plan: ${steps
            .filter((st) => st.label !== null)
            .map((st) => `${stages[st.i].label} to ${st.label} grams at ${formatClock(st.start)}`)
            .join(', ')}`}
          className="block overflow-visible"
        >
          <defs>
            {/* What is behind the playhead, and what is still ahead. */}
            <clipPath id={`${uid}-done`}>
              <rect x={0} y={0} width={Math.max(0, playX)} height={H} />
            </clipPath>
            <clipPath id={`${uid}-ahead`}>
              <rect x={playX} y={0} width={Math.max(0, width - playX)} height={H} />
            </clipPath>
          </defs>

          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={y(0)}
            y2={y(0)}
            stroke="var(--hairline)"
            strokeWidth={1}
          />

          <path d={area} fill="var(--water-soft)" clipPath={`url(#${uid}-ahead)`} />
          <path
            d={area}
            fill="color-mix(in oklab, var(--water) 22%, var(--water-soft))"
            clipPath={`url(#${uid}-done)`}
          />
          <path
            d={path}
            fill="none"
            stroke="color-mix(in oklab, var(--water) 45%, var(--surface))"
            strokeWidth={2}
            strokeLinejoin="round"
            clipPath={`url(#${uid}-ahead)`}
          />
          <path
            d={path}
            fill="none"
            stroke="var(--water)"
            strokeWidth={2}
            strokeLinejoin="round"
            clipPath={`url(#${uid}-done)`}
          />

          {poured && (
            <path
              d={poured}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Stage starts along the foot, so the time of the next pour can be
              read off the same axis the playhead is moving along. */}
          {steps.map((st) =>
            st.i === 0 ? null : (
              <text
                key={st.i}
                x={x(st.start)}
                y={H - 4}
                textAnchor="middle"
                className="tnum"
                fontSize={11}
                fill={st.i === currentIndex ? 'var(--ink)' : 'var(--muted)'}
              >
                {formatClock(st.start)}
              </text>
            ),
          )}

          {/* The playhead: the clock, standing in the graph. */}
          <line
            x1={playX}
            x2={playX}
            y1={PAD.top - 8}
            y2={y(0)}
            stroke="var(--ink)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
          <circle cx={playX} cy={y(0)} r={3.5} fill="var(--ink)" />

          {/* Drawn after the playhead, with a halo of the page colour, so the
              clock's line passes behind a weight rather than striking
              through it — at the start of every brew it sits right on the
              bloom's. */}
          {labels.map((label) => (
            <text
              key={label.i}
              x={label.x}
              y={label.y}
              textAnchor={label.anchor}
              stroke="var(--ground)"
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
              className="tnum"
              fontSize={label.i === currentIndex ? 13 : 11}
              fontWeight={label.i === currentIndex ? 600 : 500}
              fill={label.i === currentIndex ? 'var(--accent)' : 'var(--muted)'}
            >
              {label.text}
            </text>
          ))}
        </svg>
      ) : (
        <div style={{ height: H }} />
      )}
    </div>
  )
}
