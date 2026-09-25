import { useRef, useState } from 'react'
import { IconLink } from './Icons'

/**
 * A bar divided into consecutive segments that always fill it exactly.
 *
 * The segments are defined by their interior cut points: N segments have N−1
 * boundaries, with 0 and `total` fixed at the ends. Dragging a boundary moves
 * only that one, so exactly two segments change and everything beyond stays
 * put — growing a stage takes its time from the stage after it.
 *
 * Handles are also focusable sliders driven by the arrow keys, which is the
 * only practical way to set an exact value on a bar a few hundred pixels wide.
 */
export function SegmentedBar({
  total,
  boundaries,
  onChange,
  labels,
  shortLabels,
  minSegment,
  snap = 1,
  disabled = false,
  locked,
  marker = null,
  tint = 'var(--accent)',
  formatValue,
}: {
  total: number
  /** Interior cut points, ascending, strictly between 0 and total. */
  boundaries: number[]
  onChange: (boundaries: number[]) => void
  /** One per segment — `boundaries.length + 1` of them. */
  labels: string[]
  /** One or two characters drawn inside each segment, where one fits. */
  shortLabels?: string[]
  minSegment: number
  snap?: number
  disabled?: boolean
  /** Per boundary: true hides its handle, for cuts derived from another. */
  locked?: boolean[]
  /** Absolute position of a progress marker, in the same units as `total`. */
  marker?: number | null
  /** The colour of the segments. */
  tint?: string
  formatValue: (value: number) => string
}) {
  const barRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<number | null>(null)

  const edges = [0, ...boundaries, total]

  // The segments after the first fade along their sequence, from 60% down to
  // a floor of 28% (see `strength` below for why the first stands apart). The
  // step has to be small enough that the ramp still reaches the floor rather
  // than flattening out partway: with five pours and a drawdown, six
  // segments, a fixed step ran out and the last few came out the same shade
  // and stopped reading as an order. So it compresses to fit the plan.
  const fadeStep = Math.min(0.16, 0.32 / Math.max(1, labels.length - 2))

  /** How far a boundary may travel before it would crush a neighbour. */
  const limitsFor = (index: number) => ({
    lower: edges[index] + minSegment,
    upper: edges[index + 2] - minSegment,
  })

  const commit = (index: number, raw: number) => {
    const { lower, upper } = limitsFor(index)
    if (upper < lower) return
    const snapped = Math.round(raw / snap) * snap
    const clamped = Math.min(upper, Math.max(lower, snapped))
    if (clamped === boundaries[index]) return
    onChange(boundaries.map((b, i) => (i === index ? clamped : b)))
  }

  const valueFromClientX = (clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return 0
    return ((clientX - rect.left) / rect.width) * total
  }

  return (
    <div>
      <div ref={barRef} className="relative h-9 w-full select-none">
        <div className="flex h-full w-full overflow-hidden rounded-sm">
          {labels.map((label, i) => {
            const width = ((edges[i + 1] - edges[i]) / total) * 100
            const short = shortLabels?.[i]
            /*
             * Faded by mixing the tint into the card rather than by opacity.
             * Opacity faded the label along with the colour — the later
             * stages' letters measured 1.4:1 — and no choice of label colour
             * can survive being made transparent.
             *
             * The first segment is the tint at full strength and every later
             * one starts from 60%, rather than a smooth ramp from the top.
             * That gap is what makes the labels work: a full tint carries
             * `--on-strong` (white in the light theme, the page's near-black
             * in the dark), and anything at 60% or below carries the ink
             * colour, both at 4.5:1 or better in either theme. The ramp
             * in between is where neither light nor dark text could be read.
             */
            const strength = i === 0 ? 1 : Math.max(0.28, 0.6 - (i - 1) * fadeStep)
            return (
              <div
                key={label + i}
                title={label}
                style={{
                  width: `${width}%`,
                  // A graded ramp rather than distinct hues: the segments are
                  // a sequence, and one accent keeps the palette honest.
                  backgroundColor: `color-mix(in oklab, ${tint} ${Math.round(strength * 100)}%, var(--surface))`,
                }}
                className="flex h-full items-center justify-center overflow-hidden border-r border-ground last:border-r-0"
              >
                {/* Dropped below roughly 30px of segment, where it would
                    collide with the handle sitting on the boundary. */}
                {short && width >= 11 && (
                  <span
                    className="select-none text-micro font-semibold tracking-wide"
                    style={{ color: i === 0 ? 'var(--on-strong)' : 'var(--ink)' }}
                  >
                    {short}
                  </span>
                )}
              </div>
            )
          })}
        </div>

        {marker !== null && marker >= 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink"
            style={{ left: `${Math.min(100, (marker / total) * 100)}%` }}
          />
        )}

        {!disabled &&
          boundaries.map((value, i) => {
            // A locked cut is derived from another, so it shows a link badge
            // in place of a handle: visible, clearly not draggable.
            if (locked?.[i]) {
              return (
                <span
                  key={i}
                  aria-hidden="true"
                  style={{ left: `${(value / total) * 100}%` }}
                  // No disc behind it: a circle at a boundary reads as a grip.
                  // The mark sits straight on the fill, in the same colour as
                  // the segment codes, so it belongs to the bar rather than
                  // hovering over it.
                  className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/90"
                >
                  <IconLink className="h-4 w-4" strokeWidth={2} />
                </span>
              )
            }
            const { lower, upper } = limitsFor(i)
            return (
              <div
                key={i}
                role="slider"
                tabIndex={0}
                aria-label={`End of ${labels[i]}`}
                aria-valuemin={lower}
                aria-valuemax={upper}
                aria-valuenow={value}
                aria-valuetext={formatValue(value)}
                // Without this the browser scrolls the page instead of dragging.
                style={{ left: `${(value / total) * 100}%`, touchAction: 'none' }}
                className="absolute inset-y-0 -ml-5 w-10 cursor-ew-resize"
                onPointerDown={(e) => {
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDragging(i)
                }}
                onPointerMove={(e) => {
                  if (dragging !== i) return
                  commit(i, valueFromClientX(e.clientX))
                }}
                onPointerUp={(e) => {
                  e.currentTarget.releasePointerCapture(e.pointerId)
                  setDragging(null)
                }}
                onPointerCancel={() => setDragging(null)}
                onKeyDown={(e) => {
                  const stride = e.shiftKey ? snap * 5 : snap
                  if (e.key === 'ArrowLeft') commit(i, value - stride)
                  else if (e.key === 'ArrowRight') commit(i, value + stride)
                  else return
                  e.preventDefault()
                }}
              >
                <span className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-ground" />
                <span
                  style={dragging === i ? { borderColor: tint } : undefined}
                  className={`pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border bg-surface transition-transform ${
                    dragging === i ? 'scale-125' : 'border-hairline'
                  }`}
                />
              </div>
            )
          })}
      </div>
    </div>
  )
}
