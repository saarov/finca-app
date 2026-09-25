import { useRef, useState } from 'react'
import { Label } from './ui'

/**
 * The overall rating, on a ten point scale.
 *
 * This was a semicircular gauge until round 28. The arc looked like an
 * instrument, which suited a screen already centred on a timer, but it was a
 * poor thing to actually use: setting a value meant swinging a thumb around a
 * curve, one-handed, on a form the phone was already scrolling. A straight
 * track asks for the one gesture the hand is already making.
 *
 * The gradient runs poor-to-excellent across the track's full width and is
 * painted on an element that never resizes — the fill is revealed by shrinking
 * a cover from the right, not by growing the gradient from the left. So the
 * colour under any given point of the track never moves as the value changes,
 * which is what makes the ramp read as a fixed scale rather than as a bar that
 * happens to be coloured.
 *
 * While dragging, the fill and thumb follow the finger continuously and only
 * the numeral steps; on release they ease to the chosen point. This was true of
 * the arc and is kept for the same reason: snapping the fill itself made a slow
 * drag feel like a ratchet.
 */

/** Ten points, five words: each word covers a pair. */
const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']
export const RATING_MAX = 10

/** 1–10 onto the five colour steps and the five words. */
export function band(value: number): number {
  return Math.min(5, Math.max(1, Math.ceil(value / 2)))
}

export function ratingWord(value: number): string {
  return WORDS[band(value) - 1]
}

/**
 * Where the thumb sits, 0 at the left end and 1 at the right.
 *
 * Note this is *not* `value / RATING_MAX`, which is what the old arc used and
 * what `RatingScore` below still uses. Those answer different questions. Here
 * the number is a position, and a slider whose thumb cannot reach its own left
 * end feels broken to drag — pulling all the way left has to land on 1 and stay
 * there. A rating of 1 therefore shows an empty track; what says it is rated
 * rather than unrated is the presence of the thumb, which an unrated slider
 * does not draw at all.
 */
function positionOf(value: number): number {
  return (value - 1) / (RATING_MAX - 1)
}

const RAMP =
  'linear-gradient(to right, var(--rating-1), var(--rating-2), var(--rating-3), var(--rating-4), var(--rating-5))'

/** Half the thumb, so it has room to sit on the track's ends without clipping. */
const THUMB_INSET = 11

export function RatingSlider({
  value,
  onChange,
}: {
  value: number | null
  /** Omit for a read-only readout. */
  onChange?: (value: number | null) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  /** Raw pointer position while dragging, so the fill can move continuously. */
  const [dragPosition, setDragPosition] = useState<number | null>(null)

  const dragging = dragPosition !== null
  const position = dragPosition ?? (value === null ? 0 : positionOf(value))
  const colour = value === null ? 'var(--faint)' : `var(--rating-${band(value)})`
  // The ramp is for the bar; the score and the word are text, and take the
  // same hue at a strength that can be read. See `--rating-ink-*`.
  const ink = value === null ? 'var(--faint)' : `var(--rating-ink-${band(value)})`
  // `0s`, not `none`. `transition: width none` fails to parse, and assigning an
  // invalid value to an inline style is a no-op rather than a reset — so the
  // element quietly kept the eased transition from the previous render
  // and spent every drag easing towards the finger instead of sticking to it.
  // On a phone that reads as lag, which is the one thing a slider may not do.
  const ease = dragging ? '0s' : 'var(--duration-quick) var(--ease-out)'

  /** Where on the track a pointer is: the raw position, and the point it picks. */
  const readPointer = (clientX: number): { position: number; value: number } => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { position: 0, value: 1 }
    const raw = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    // Round, not floor: every stop gets an equal catchment, so the value under
    // the thumb is always the one nearest it.
    return { position: raw, value: Math.round(raw * (RATING_MAX - 1)) + 1 }
  }

  const bar = (
    // The padding is the thumb's overhang. Without it the thumb would hang off
    // both ends of the field, and the 1 and 10 beneath would no longer line up
    // with the places the thumb can actually reach.
    <div className="relative" style={{ paddingInline: THUMB_INSET }}>
      <div ref={trackRef} className="relative h-2.5 overflow-hidden rounded-full bg-hairline">
        <span className="absolute inset-0" style={{ background: RAMP }} aria-hidden="true" />
        {/* The unfilled remainder, painted over the ramp rather than beside it.
            Its left edge is square, which never shows: the thumb sits on it. */}
        <span
          aria-hidden="true"
          className="absolute inset-y-0 right-0 bg-hairline"
          style={{ width: `${(1 - position) * 100}%`, transition: `width ${ease}` }}
        />
      </div>

      {(value !== null || dragging) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border-[3px] bg-surface"
          style={{
            top: -6,
            height: 22,
            width: 22,
            borderColor: colour,
            left: `calc(${position} * (100% - ${THUMB_INSET * 2}px))`,
            transform: dragging ? 'scale(1.12)' : 'scale(1)',
            // A held thumb grows a halo in its own colour rather than a heavier
            // shadow: under a fingertip the thumb itself is hidden, and the
            // halo is the part that still shows around the edge of the finger.
            boxShadow: dragging
              ? `0 0 0 7px color-mix(in oklab, ${colour} 20%, transparent)`
              : 'var(--elev-sm)',
            transition: `left ${ease}, transform var(--duration-tap) var(--ease-spring), border-color var(--duration-quick) var(--ease-out), box-shadow var(--duration-tap) var(--ease-out)`,
          }}
        />
      )}

      {/* Ten marks, at the ten places the thumb can actually stop.
          
          Without them this is a progress bar — a thing that fills — and a
          rating is not a quantity of anything. The marks say the scale is
          stepped and say where the steps are, which is what the arc's tick row
          used to do before the ticks became a second control doing the first
          one's job. These are marks, not buttons: the track above is already
          tappable along its whole length.
          
          They are positioned by the same fraction as the thumb rather than
          spread evenly through a flex row, because those two are not the same
          places — ten equal columns would centre each mark half a slot away
          from the value it names, and every one of them would sit slightly off
          the thumb that lands on it.

          The arithmetic still differs from the thumb's, because the two are
          measured against different boxes. The thumb is an absolute child of
          the padded wrapper, so its 100% includes the thumb's own overhang and
          has to have it taken back out; this row is an ordinary block inside
          that padding, so its 100% is already exactly the track. */}
      <div aria-hidden="true" className="relative mt-2 h-[7px]">
        {Array.from({ length: RATING_MAX }, (_, i) => i).map((i) => {
          const n = i + 1
          const end = n === 1 || n === RATING_MAX
          return (
            <span
              key={n}
              className="absolute top-0 w-px"
              style={{
                left: `${(i / (RATING_MAX - 1)) * 100}%`,
                height: end ? 7 : 4,
                transform: 'translateX(-50%)',
                // The lit run takes the current value's colour, not each mark's
                // own: five colours down one row reads as speckle, and one
                // travelling colour reads as a reading being taken.
                backgroundColor: value !== null && n <= value ? colour : 'var(--hairline)',
                transition: 'background-color var(--duration-quick) var(--ease-out)',
              }}
            />
          )
        })}
      </div>

      <div className="tnum mt-1 flex justify-between text-micro text-faint">
        <span>1</span>
        <span>{RATING_MAX}</span>
      </div>
    </div>
  )

  // The height is reserved rather than grown into, so the fields below do not
  // jump the first time a rating is set. Unrated shows the prompt alone: the
  // arc could hold an em-dash in its mouth and have it read as a placeholder,
  // but a 2rem dash centred under a straight track just reads as a rule.
  //
  // Hidden from assistive tech in both variants — the wrapper already says the
  // same thing once, as a value rather than as two loose spans.
  const readout = (
    <div
      aria-hidden="true"
      className="mt-2 flex min-h-[3.25rem] flex-col items-center justify-center"
    >
      {value === null ? (
        <span className="text-caption text-faint">{onChange ? 'Drag to rate' : 'Not rated'}</span>
      ) : (
        <>
          {/* Keyed on the value so the animation restarts on every step, and on
              the band so the word only moves when it actually changes. */}
          <span
            key={value}
            className="rating-step tnum font-display text-screen leading-none transition-colors"
            style={{ color: ink }}
          >
            {value}
          </span>
          <span
            key={`w${band(value)}`}
            className="rating-word mt-0.5 text-caption transition-colors"
            style={{ color: ink }}
          >
            {ratingWord(value)}
          </span>
        </>
      )}
    </div>
  )

  if (!onChange) {
    return (
      <div aria-label={value === null ? 'Not rated' : `${value} of 10, ${ratingWord(value)}`}>
        {bar}
        {readout}
      </div>
    )
  }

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
        // Without this the page scrolls instead of the slider responding.
        style={{ touchAction: 'none' }}
        // The padding is the touch target: the track is 10px tall and a finger
        // needs about forty.
        className="cursor-pointer select-none rounded-sm py-3.5 outline-offset-4"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const read = readPointer(e.clientX)
          setDragPosition(read.position)
          if (read.value !== value) onChange(read.value)
        }}
        onPointerMove={(e) => {
          if (!dragging) return
          const read = readPointer(e.clientX)
          setDragPosition(read.position)
          if (read.value !== value) onChange(read.value)
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId)
          setDragPosition(null)
        }}
        onPointerCancel={() => setDragPosition(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(Math.max(1, (value ?? 1) - 1))
          else if (e.key === 'ArrowRight' || e.key === 'ArrowUp')
            onChange(Math.min(RATING_MAX, (value ?? 0) + 1))
          else if (e.key === 'Home') onChange(1)
          else if (e.key === 'End') onChange(RATING_MAX)
          else if (e.key === 'Backspace' || e.key === 'Delete') onChange(null)
          else return
          e.preventDefault()
        }}
      >
        {bar}
      </div>
      {readout}
    </div>
  )
}

/**
 * The compact score, for list rows and the coffee page.
 *
 * Deliberately proportional rather than positional: this one uses
 * `value / RATING_MAX`, so a 1 is a visible sliver instead of the empty track
 * `positionOf` would give it. Nothing is being dragged here, so there is no
 * left end to reach — the question a glance down a list of brews asks is "how
 * good", and a bar showing nothing would read as "not rated" instead of "bad".
 *
 * Solid band colour, not the ramp: thirty-two pixels of five-stop gradient is
 * mud.
 */
export function RatingScore({ value }: { value: number }) {
  return (
    <span
      className="flex shrink-0 items-center gap-1.5"
      aria-label={`${value} of 10, ${ratingWord(value)}`}
    >
      <span className="relative h-1 w-8 overflow-hidden rounded-full bg-hairline">
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${(value / RATING_MAX) * 100}%`,
            backgroundColor: `var(--rating-${band(value)})`,
          }}
        />
      </span>
      {/* A fixed column, right-aligned, so a 10 and a 7 end on the same edge
          and a list of scores lines its bars up down the page. */}
      <span
        className="tnum w-[1.3em] text-right text-caption font-semibold leading-none"
        style={{ color: `var(--rating-ink-${band(value)})` }}
      >
        {value}
      </span>
    </span>
  )
}

/** The label-plus-slider block used on the log sheet and the edit form. */
export function RatingField({
  value,
  onChange,
}: {
  value: number | null
  onChange: (value: number | null) => void
}) {
  return (
    <div>
      {/* Clearing used to be "tap the tick you already chose", which the ticks
          are gone with. A rating is the one optional thing on this form, so
          taking it back needs a way in that does not depend on a keyboard. */}
      <div className="mb-4 flex items-baseline justify-between border-b border-hairline pb-2">
        <Label>Overall</Label>
        {value !== null && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="press -my-1 py-1 text-micro font-medium text-accent"
          >
            Clear
          </button>
        )}
      </div>
      <RatingSlider value={value} onChange={onChange} />
    </div>
  )
}
