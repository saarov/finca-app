import { useId, useRef, useState } from 'react'
import { Label } from './ui'

/**
 * A semicircular gauge for the overall rating, on a ten point scale.
 *
 * Reads as an instrument rather than a form control, which suits a screen
 * already centred on a timer. The arc is two stroked paths — a track and a
 * fill — so the sweep is a single dash length.
 *
 * While dragging, the fill follows the finger continuously and only the
 * numeral steps; on release it eases to the chosen point. Snapping the fill
 * itself made a slow drag feel like a ratchet.
 *
 * The fill runs through a poor-to-excellent gradient laid across the arc's
 * width. The gradient is fixed to the geometry rather than to the value, so
 * the colour under any point of the arc never moves.
 */

/** Ten points, five words: each word covers a pair. */
const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']
export const RATING_MAX = 10

/** 1–10 onto the five colour steps and the five words. */
function band(value: number): number {
  return Math.min(5, Math.max(1, Math.ceil(value / 2)))
}

export function ratingWord(value: number): string {
  return WORDS[band(value) - 1]
}

/** Half circle, left to right, in a 100x58 box with room for the stroke. */
const ARC = 'M 10 52 A 40 40 0 0 1 90 52'
const ARC_LENGTH = Math.PI * 40
const CENTRE = { x: 50, y: 52 }

export function RatingDial({
  value,
  onChange,
  size = 'lg',
}: {
  value: number | null
  /** Choosing the current value again clears it. */
  onChange?: (value: number | null) => void
  size?: 'sm' | 'lg'
}) {
  const gradientId = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  /** Raw pointer position while dragging, so the fill can move continuously. */
  const [dragFraction, setDragFraction] = useState<number | null>(null)

  const fraction = dragFraction ?? (value ?? 0) / RATING_MAX
  const sweep = fraction * ARC_LENGTH
  const stroke = size === 'lg' ? 7 : 9

  /** Where on the arc a pointer is: the raw fraction, and the point it picks. */
  const readPointer = (clientX: number, clientY: number): { fraction: number; value: number } => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { fraction: 0, value: 1 }
    const x = ((clientX - rect.left) / rect.width) * 100
    const y = ((clientY - rect.top) / rect.height) * 58
    const dx = x - CENTRE.x
    const dy = CENTRE.y - y

    // Below the centre line there is no arc, and atan2 turns negative there —
    // clamping that angle would read the bottom-left as a full ten. Resolve
    // the half-plane by which side of centre the finger is on instead.
    if (dy <= 0) return dx < 0 ? { fraction: 0, value: 1 } : { fraction: 1, value: RATING_MAX }

    // 0 radians points right, PI points left; invert so left is the low end.
    const raw = 1 - Math.atan2(dy, dx) / Math.PI
    return {
      fraction: raw,
      value: Math.min(RATING_MAX, Math.max(1, Math.ceil(raw * RATING_MAX))),
    }
  }

  const dial = (
    <svg
      ref={svgRef}
      viewBox="0 0 100 58"
      className={size === 'lg' ? 'w-full max-w-[190px]' : 'w-14'}
      aria-hidden={onChange ? undefined : true}
    >
      <defs>
        <linearGradient id={gradientId} x1="10" y1="0" x2="90" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--rating-1)" />
          <stop offset="25%" stopColor="var(--rating-2)" />
          <stop offset="50%" stopColor="var(--rating-3)" />
          <stop offset="75%" stopColor="var(--rating-4)" />
          <stop offset="100%" stopColor="var(--rating-5)" />
        </linearGradient>
      </defs>

      <path d={ARC} fill="none" stroke="var(--hairline)" strokeWidth={stroke} strokeLinecap="round" />
      <path
        d={ARC}
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${sweep} ${ARC_LENGTH}`}
        style={{
          transition:
            dragFraction !== null
              ? 'none'
              : 'stroke-dasharray 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </svg>
  )

  // Compact and read-only, for list rows. The score sits in the arc's mouth:
  // a sweep alone tells you roughly how good a brew was, and a row of brews
  // is exactly where you want to know precisely.
  if (size === 'sm') {
    return (
      <span
        className="relative inline-flex items-center"
        aria-label={value === null ? 'Not rated' : `${value} of 10, ${ratingWord(value)}`}
      >
        {dial}
        <span
          className="tnum absolute inset-x-0 bottom-[6%] text-center text-[0.75rem] font-semibold leading-none"
          style={{ color: value === null ? 'var(--faint)' : `var(--rating-${band(value)})` }}
        >
          {value ?? '—'}
        </span>
      </span>
    )
  }

  // Read-only at full size still has to show the score. Returning only the
  // arc here left the brew page displaying a rating with no number in it.
  if (!onChange) {
    return (
      <div className="relative flex justify-center">
        {dial}
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span
            className="tnum font-display text-[2rem] leading-none"
            style={{ color: value === null ? 'var(--faint)' : `var(--rating-${band(value)})` }}
          >
            {value ?? '—'}
          </span>
          <span
            className="mt-0.5 text-[0.8125rem]"
            style={{ color: value === null ? 'var(--faint)' : `var(--rating-${band(value)})` }}
          >
            {value === null ? 'Not rated' : ratingWord(value)}
          </span>
        </div>
      </div>
    )
  }

  const colour = value === null ? 'var(--faint)' : `var(--rating-${band(value)})`

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Overall rating"
        aria-valuemin={1}
        aria-valuemax={RATING_MAX}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value === null ? 'Not rated' : `${value} of 10, ${ratingWord(value)}`}
        // Without this the page scrolls instead of the dial responding.
        style={{ touchAction: 'none' }}
        className="relative flex cursor-pointer justify-center outline-offset-4"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const read = readPointer(e.clientX, e.clientY)
          setDragFraction(read.fraction)
          if (read.value !== value) onChange(read.value)
        }}
        onPointerMove={(e) => {
          if (dragFraction === null) return
          const read = readPointer(e.clientX, e.clientY)
          setDragFraction(read.fraction)
          if (read.value !== value) onChange(read.value)
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId)
          setDragFraction(null)
        }}
        onPointerCancel={() => setDragFraction(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, (value ?? 1) - 1))
          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp')
            onChange(Math.min(RATING_MAX, (value ?? 0) + 1))
          else if (e.key === 'Backspace' || e.key === 'Delete') onChange(null)
          else return
          e.preventDefault()
        }}
      >
        {dial}

        {/* Sits inside the arc's mouth rather than below it. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span
            className="tnum font-display text-[2rem] leading-none transition-colors"
            style={{ color: colour }}
          >
            {value ?? '—'}
          </span>
          <span
            className="mt-0.5 text-[0.8125rem] transition-colors"
            style={{ color: colour }}
            aria-live="polite"
          >
            {value === null ? 'Drag the dial' : ratingWord(value)}
          </span>
        </div>
      </div>

      {/* Ten ticks, all tappable, numbered only at the ends: ten numerals
          across this width would be a wall of digits. The midpoint used to be
          numbered too, but the scale already carries the value's own numeral,
          and a fixed 5 sitting a tick or two from it read as a lopsided pair
          rather than a scale. */}
      <div className="mx-auto mt-3 flex max-w-[190px] items-end justify-between">
        {Array.from({ length: RATING_MAX }, (_, i) => i + 1).map((n) => {
          const on = value !== null && n <= value
          const labelled = n === 1 || n === RATING_MAX
          return (
            <button
              key={n}
              type="button"
              aria-label={`${n} out of 10, ${ratingWord(n)}`}
              onClick={() => onChange(value === n ? null : n)}
              className="flex flex-1 flex-col items-center gap-1 py-1"
            >
              <span
                className="block w-px transition-all"
                style={{
                  height: labelled ? 8 : 5,
                  backgroundColor: on ? `var(--rating-${band(n)})` : 'var(--hairline)',
                }}
              />
              <span
                className="tnum text-[0.6875rem] leading-none"
                style={{ color: value === n ? colour : 'var(--faint)' }}
              >
                {labelled || value === n ? n : ' '}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** The label-plus-dial block used on the log sheet and the edit form. */
export function RatingField({
  value,
  onChange,
}: {
  value: number | null
  onChange: (value: number | null) => void
}) {
  return (
    <div>
      <div className="mb-4 border-b border-hairline pb-2">
        <Label>Overall</Label>
      </div>
      <RatingDial value={value} onChange={onChange} />
    </div>
  )
}
