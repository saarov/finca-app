import { useEffect, useRef, useState } from 'react'
import { curveRuns, finalGrams, type WeightCurve } from '../lib/scale/curve'
import { formatClock } from '../lib/format'

/**
 * A saved brew's weight against time, as the scale read it.
 *
 * The same instrument as the live pour graph and drawn the same way — a line
 * over a soft fill, an 11px figure where it ends — but in the accent rather
 * than the water blue, because this is what was poured and not what was
 * planned: the copper line is the scale's, wherever it appears.
 *
 * Under it, the two figures worth having that the line does not say out
 * loud: where it finished, and how fast the fastest pour went.
 */
export function WeightChart({ curve }: { curve: WeightCurve }) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const runs = curveRuns(curve.g, curve.stepS)
  const total = finalGrams(curve) ?? 0
  const top = Math.max(1, ...curve.g.map((v) => v ?? 0))
  const spanS = Math.max(curve.stepS, (curve.g.length - 1) * curve.stepS)
  const peak = peakFlow(curve)

  const H = 120
  const PAD = { top: 18, right: 4, bottom: 20, left: 4 }
  const innerW = Math.max(0, width - PAD.left - PAD.right)
  const innerH = H - PAD.top - PAD.bottom
  const x = (s: number) => PAD.left + (s / spanS) * innerW
  const y = (g: number) => PAD.top + (1 - Math.max(0, g) / top) * innerH

  const line = runs
    .map((run) => run.map((p, k) => `${k === 0 ? 'M' : 'L'}${x(p.s)},${y(p.g)}`).join(' '))
    .join(' ')
  const area = runs
    .map(
      (run) =>
        `M${x(run[0].s)},${y(0)} ` +
        run.map((p) => `L${x(p.s)},${y(p.g)}`).join(' ') +
        ` L${x(run[run.length - 1].s)},${y(0)} Z`,
    )
    .join(' ')
  const last = runs[runs.length - 1]?.[runs[runs.length - 1].length - 1]

  return (
    <div className="rounded-lg bg-surface px-5 pb-4 pt-5 shadow-sm">
      <div ref={ref} className="w-full">
        {width > 0 && last ? (
          <svg
            width={width}
            height={H}
            role="img"
            aria-label={`Weight over the brew: ${total} grams after ${formatClock(spanS)}`}
            className="block overflow-visible"
          >
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(0)}
              y2={y(0)}
              stroke="var(--hairline)"
              strokeWidth={1}
            />
            <path d={area} fill="var(--accent-soft)" />
            <path
              d={line}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <circle cx={x(last.s)} cy={y(last.g)} r={3} fill="var(--accent)" />
            <text
              x={x(last.s) - 4}
              y={y(last.g) - 7}
              textAnchor="end"
              stroke="var(--surface)"
              strokeWidth={4}
              strokeLinejoin="round"
              paintOrder="stroke"
              className="tnum"
              fontSize={11}
              fontWeight={600}
              fill="var(--accent)"
            >
              {last.g} g
            </text>
            <text x={PAD.left} y={H - 4} className="tnum" fontSize={11} fill="var(--muted)">
              0:00
            </text>
            <text
              x={width - PAD.right}
              y={H - 4}
              textAnchor="end"
              className="tnum"
              fontSize={11}
              fill="var(--muted)"
            >
              {formatClock(spanS)}
            </text>
          </svg>
        ) : (
          <div style={{ height: H }} />
        )}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-hairline pt-3 text-caption">
        <span className="text-muted">
          On the scale <span className="tnum text-ink">{total} g</span>
        </span>
        {peak !== null && (
          <span className="text-muted">
            Fastest pour <span className="tnum text-ink">{peak} g/s</span>
          </span>
        )}
      </div>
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
