import { Label } from './ui'

/**
 * A semicircular gauge for the overall rating.
 *
 * Reads as an instrument rather than a form control, which suits a screen
 * that already centres on a timer. The arc is drawn as two stroked paths —
 * a track and a fill — so the sweep is a single `stroke-dashoffset` value and
 * animates on its own when the rating changes.
 *
 * Rendered read-only at `sm` for list rows, where only the arc survives.
 */

const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']
const MAX = 5

/** Half circle, left to right, in a 100x56 box with room for the stroke. */
const ARC = 'M 10 52 A 40 40 0 0 1 90 52'
const ARC_LENGTH = Math.PI * 40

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
  const filled = value ?? 0
  const sweep = (filled / MAX) * ARC_LENGTH

  const dial = (
    <svg
      viewBox="0 0 100 58"
      className={size === 'lg' ? 'w-full max-w-[190px]' : 'w-11'}
      aria-hidden="true"
    >
      <path
        d={ARC}
        fill="none"
        stroke="var(--hairline)"
        strokeWidth={size === 'lg' ? 7 : 9}
        strokeLinecap="round"
      />
      <path
        d={ARC}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={size === 'lg' ? 7 : 9}
        strokeLinecap="round"
        strokeDasharray={`${sweep} ${ARC_LENGTH}`}
        // The sweep is the only thing that moves, so it can be transitioned
        // directly rather than re-rendered frame by frame.
        style={{ transition: 'stroke-dasharray 260ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      />
    </svg>
  )

  if (size === 'sm') {
    return (
      <span className="inline-flex items-center" aria-label={value === null ? 'Not rated' : WORDS[value - 1]}>
        {dial}
      </span>
    )
  }

  return (
    <div>
      <div className="relative flex justify-center">
        {dial}
        {/* Sits inside the arc's mouth rather than below it. */}
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
          <span
            className={`tnum font-display text-[2rem] leading-none ${
              value === null ? 'text-faint' : 'text-ink'
            }`}
          >
            {value ?? '—'}
          </span>
          <span
            className={`mt-0.5 text-[0.8125rem] ${value === null ? 'text-faint' : 'text-accent'}`}
            aria-live="polite"
          >
            {value === null ? 'Not rated' : WORDS[value - 1]}
          </span>
        </div>
      </div>

      {onChange && (
        <div className="mt-5 flex items-stretch gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => {
            const active = value !== null && n <= value
            return (
              <button
                key={n}
                type="button"
                aria-label={`${n} out of 5, ${WORDS[n - 1]}`}
                aria-pressed={value === n}
                onClick={() => onChange(value === n ? null : n)}
                className={`flex flex-1 flex-col items-center gap-2 rounded-sm border py-2 transition-colors ${
                  value === n
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-hairline bg-surface text-muted'
                }`}
              >
                <span className="tnum text-[0.9375rem]">{n}</span>
                <span
                  className={`h-1 w-1 rounded-full transition-colors ${
                    active ? 'bg-accent' : 'bg-hairline'
                  }`}
                />
              </button>
            )
          })}
        </div>
      )}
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
