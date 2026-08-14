import { useId, useRef, useState } from 'react'
import { Label } from './ui'

/**
 * A semicircular gauge for the overall rating.
 *
 * Reads as an instrument rather than a form control, which suits a screen
 * already centred on a timer. The arc is two stroked paths — a track and a
 * fill — so the sweep is a single dash length that animates on its own.
 *
 * The fill runs through a poor-to-excellent gradient laid across the arc's
 * width, so a low rating shows mostly red and a high one carries through to
 * green. Because the gradient is fixed to the geometry rather than to the
 * value, the colour under any point of the arc never moves.
 *
 * Draggable along the arc, tappable at any point on it, and keyboard
 * operable. Rendered read-only at `sm` for list rows.
 */

const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']
const MAX = 5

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
  const [dragging, setDragging] = useState(false)

  const filled = value ?? 0
  const sweep = (filled / MAX) * ARC_LENGTH
  const stroke = size === 'lg' ? 7 : 9

  /** Where on the arc a pointer is, as a rating from 1 to 5. */
  const valueFromPointer = (clientX: number, clientY: number): number => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return 1
    const x = ((clientX - rect.left) / rect.width) * 100
    const y = ((clientY - rect.top) / rect.height) * 58
    const dx = x - CENTRE.x
    const dy = CENTRE.y - y

    // Below the centre line there is no arc, and atan2 turns negative there —
    // clamping that angle would read the bottom-left as a full five. Resolve
    // the half-plane by which side of centre the finger is on instead.
    if (dy <= 0) return dx < 0 ? 1 : MAX

    // 0 radians points right, PI points left; invert so left is the low end.
    const fraction = 1 - Math.atan2(dy, dx) / Math.PI
    return Math.min(MAX, Math.max(1, Math.ceil(fraction * MAX)))
  }

  const dial = (
    <svg
      ref={svgRef}
      viewBox="0 0 100 58"
      className={size === 'lg' ? 'w-full max-w-[190px]' : 'w-11'}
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
        // Only the sweep moves, so it transitions directly. Suppressed while
        // dragging, where easing would lag the finger.
        style={{
          transition: dragging ? 'none' : 'stroke-dasharray 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
    </svg>
  )

  if (size === 'sm' || !onChange) {
    return (
      <span
        className="inline-flex items-center"
        aria-label={value === null ? 'Not rated' : WORDS[value - 1]}
      >
        {dial}
      </span>
    )
  }

  const set = (next: number) => {
    if (next !== value) onChange(next)
  }

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Overall rating"
        aria-valuemin={1}
        aria-valuemax={MAX}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value === null ? 'Not rated' : `${value} of 5, ${WORDS[value - 1]}`}
        // Without this the page scrolls instead of the dial responding.
        style={{ touchAction: 'none' }}
        className="relative flex cursor-pointer justify-center outline-offset-4"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          setDragging(true)
          set(valueFromPointer(e.clientX, e.clientY))
        }}
        onPointerMove={(e) => {
          if (dragging) set(valueFromPointer(e.clientX, e.clientY))
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId)
          setDragging(false)
        }}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(Math.max(1, (value ?? 1) - 1))
          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp')
            set(Math.min(MAX, (value ?? 0) + 1))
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
            style={{ color: value === null ? 'var(--faint)' : `var(--rating-${value})` }}
          >
            {value ?? '—'}
          </span>
          <span
            className="mt-0.5 text-[0.8125rem] transition-colors"
            style={{ color: value === null ? 'var(--faint)' : `var(--rating-${value})` }}
            aria-live="polite"
          >
            {value === null ? 'Drag the dial' : WORDS[value - 1]}
          </span>
        </div>
      </div>

      {/* Plain numerals rather than buttons: the dial is the control now, and
          a row of boxes beside it would compete with it. Still tappable. */}
      <div className="mx-auto mt-3 flex max-w-[190px] items-center justify-between px-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} out of 5, ${WORDS[n - 1]}`}
            onClick={() => onChange(value === n ? null : n)}
            className="tnum px-2 py-1 text-[0.8125rem] transition-colors"
            style={{ color: value === n ? `var(--rating-${n})` : 'var(--faint)' }}
          >
            {n}
          </button>
        ))}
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
