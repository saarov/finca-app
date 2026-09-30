import { useRef } from 'react'
import { Label, QuestionHeading } from './ui'

/**
 * The overall rating, on a ten point scale, drawn as ten cells.
 *
 * Round 40 replaced a slider here, which had itself replaced a semicircular
 * gauge in round 28. The slider was easy to drag and still looked wrong, and
 * the reasons turned out to be several small ones rather than one big one:
 *
 * - It read as a control for a *quantity*. A thin track, ten tick marks and a
 *   "1 … 10" legend is the grammar of a volume setting, and a rating is a
 *   verdict, not an amount of anything.
 * - Its fill was a red-to-green ramp revealed from the left, so a 7 — "Very
 *   good" — was painted two thirds red and orange. The best brew of the week
 *   carried the colour of the worst one along with it.
 * - One value was being said four times: track, ticks, legend, and a numeral
 *   with its word floating detached beneath, which left a hole the height of a
 *   headline under the bar whenever nothing was rated yet.
 *
 * Cells fix all three at once. Ten of them *are* the scale, so there is
 * nothing to label; every lit cell takes the one colour of the score's band, so
 * a 7 is green from end to end; and the number and word move up into the
 * heading row, where they sit on the same line as "Overall" instead of below
 * everything.
 *
 * Both gestures a thumb makes still work. A tap lands on a cell, and a finger
 * slid along the row lights them as it goes, so a slow drag still reads as
 * choosing rather than as ten separate taps. Tapping the cell that is already
 * the score clears it, which is the same thing the chosen chip does everywhere
 * else in the app.
 */

/** Ten points, five words: each word covers a pair. */
const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']
export const RATING_MAX = 10

const CELLS = Array.from({ length: RATING_MAX }, (_, i) => i + 1)

/** 1–10 onto the five colour steps and the five words. */
export function band(value: number): number {
  return Math.min(5, Math.max(1, Math.ceil(value / 2)))
}

export function ratingWord(value: number): string {
  return WORDS[band(value) - 1]
}

function describe(value: number | null): string {
  return value === null ? 'Not rated' : `${value} of 10, ${ratingWord(value)}`
}

/**
 * The row of cells itself.
 *
 * `size` is the only difference between the control on the log sheet and the
 * readout on a brew's page: the readout is a thin strip under the brew's
 * time, where a row of 36px blocks would outweigh the number it illustrates.
 */
function Cells({ value, size }: { value: number | null; size: 'control' | 'readout' }) {
  const colour = value === null ? null : `var(--rating-${band(value)})`
  return (
    <div aria-hidden="true" className={`flex ${size === 'control' ? 'gap-1.5' : 'gap-1'}`}>
      {CELLS.map((n) => {
        const lit = value !== null && n <= value
        return (
          <span
            key={n}
            // The cell that is the score takes the struck-numeral press, and
            // since an animation starts whenever its class is added, it
            // replays each time the choice lands on a cell — the cell under
            // the finger is where the eye is while a thumb moves.
            className={`flex-1 transition-colors duration-(--duration-tap) ${
              size === 'control' ? 'h-9 rounded-[8px]' : 'h-1.5 rounded-full'
            } ${n === value && size === 'control' ? 'rating-step' : ''}`}
            style={{ backgroundColor: lit && colour ? colour : 'var(--hairline)' }}
          />
        )
      })}
    </div>
  )
}

/**
 * A brew's rating, read-only: the strip of cells with the score and its word
 * beneath, for the hero card on a brew's page.
 */
export function RatingMeter({ value }: { value: number | null }) {
  // The ramp is for the cells; the score and the word are text, and take the
  // same hue at a strength that can be read. See `--rating-ink-*`.
  const ink = value === null ? 'var(--faint)' : `var(--rating-ink-${band(value)})`
  return (
    <div aria-label={describe(value)}>
      <Cells value={value} size="readout" />
      <div aria-hidden="true" className="mt-3 flex flex-col items-center">
        {value === null ? (
          <span className="text-caption text-faint">Not rated</span>
        ) : (
          <>
            <span className="tnum font-display text-screen leading-none" style={{ color: ink }}>
              {value}
            </span>
            <span className="mt-0.5 text-caption" style={{ color: ink }}>
              {ratingWord(value)}
            </span>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * The compact score, for list rows and the coffee page.
 *
 * Proportional: `value / RATING_MAX`, so a 1 is a visible sliver. The
 * question a glance down a list of brews asks is "how good", and a bar showing
 * nothing would read as "not rated" instead of "bad".
 *
 * Solid band colour, not the ramp: thirty-two pixels of five-stop gradient is
 * mud.
 */
export function RatingScore({ value }: { value: number }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5" aria-label={describe(value)}>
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

/** The labelled rating control used on the log sheet and the edit form. */
export function RatingField({
  value,
  onChange,
  question,
}: {
  value: number | null
  onChange: (value: number | null) => void
  /** Ask it — "How was it?" — instead of labelling it "Overall". */
  question?: string
}) {
  const rowRef = useRef<HTMLDivElement>(null)
  /**
   * The gesture in progress: the cell it last touched, and whether it began
   * on the cell that was already the score. A tap that starts and ends there
   * clears the rating; the moment the finger reaches another cell, it is a
   * drag instead and clearing is off the table.
   */
  const gesture = useRef<{ last: number; clearOnRelease: boolean } | null>(null)
  const ink = value === null ? 'var(--faint)' : `var(--rating-ink-${band(value)})`

  /** The cell under a pointer, by position along the row rather than by hit
   *  test, so the gaps between cells belong to a cell too and a finger sliding
   *  across never drops out between two of them. */
  const cellAt = (clientX: number): number => {
    const rect = rowRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return 1
    const fraction = Math.min(0.9999, Math.max(0, (clientX - rect.left) / rect.width))
    return Math.floor(fraction * RATING_MAX) + 1
  }

  return (
    <div>
      {/* The score sits in the heading, on the line that names it. Unrated,
          that place says how to rate instead, so the row never jumps between
          one line and two. */}
      <Heading question={question}>
        <span aria-hidden="true" className="flex items-baseline gap-1.5">
          {value === null ? (
            <span className="text-caption text-faint">Tap to rate</span>
          ) : (
            <>
              <span
                key={value}
                className="rating-step tnum font-display text-lead leading-none"
                style={{ color: ink }}
              >
                {value}
              </span>
              <span
                key={`w${band(value)}`}
                className="rating-word text-caption font-medium"
                style={{ color: ink }}
              >
                {ratingWord(value)}
              </span>
            </>
          )}
        </span>
      </Heading>

      <div
        ref={rowRef}
        role="slider"
        tabIndex={0}
        aria-label="Overall rating"
        aria-valuemin={1}
        aria-valuemax={RATING_MAX}
        aria-valuenow={value ?? undefined}
        aria-valuetext={describe(value)}
        // Horizontal movement is ours; vertical still scrolls the sheet, so a
        // thumb that lands on the row on its way down the form is not trapped.
        // The old slider took `none` and swallowed the scroll outright.
        style={{ touchAction: 'pan-y' }}
        className="cursor-pointer select-none rounded-sm py-1 outline-offset-4"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          const cell = cellAt(e.clientX)
          gesture.current = { last: cell, clearOnRelease: cell === value }
          if (cell !== value) onChange(cell)
        }}
        onPointerMove={(e) => {
          const g = gesture.current
          if (!g) return
          const cell = cellAt(e.clientX)
          if (cell === g.last) return
          g.last = cell
          g.clearOnRelease = false
          onChange(cell)
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId)
          if (gesture.current?.clearOnRelease) onChange(null)
          gesture.current = null
        }}
        // The browser took the gesture for a scroll. Whatever it lit on the way
        // in stays lit — it was a deliberate touch — but it is not a tap.
        onPointerCancel={() => {
          gesture.current = null
        }}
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
        <Cells value={value} size="control" />
      </div>

      {/* Which end is which — the one thing ten identical cells cannot say
          for themselves. Words rather than 1 and 10: the number is already in
          the heading, and "Poor" to "Excellent" is the scale being asked. */}
      <div aria-hidden="true" className="mt-2 flex justify-between text-micro text-faint">
        <span>Poor</span>
        <span>Excellent</span>
      </div>
    </div>
  )
}

/** "Overall" over a hairline, or the same row put as a question. */
function Heading({ question, children }: { question?: string; children: React.ReactNode }) {
  if (question) return <QuestionHeading action={children}>{question}</QuestionHeading>
  return (
    <div className="mb-4 flex items-baseline justify-between border-b border-hairline pb-2">
      <Label>Overall</Label>
      {children}
    </div>
  )
}
