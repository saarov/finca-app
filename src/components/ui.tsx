import {
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode, InputHTMLAttributes, ButtonHTMLAttributes } from 'react'
import { formatClock, parseDuration, round } from '../lib/format'
import { useTicker } from '../lib/useTicker'
import { refreshPhotoUrl } from '../lib/storage'

/* -------------------------------------------------------------------------- */
/* Buttons                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'

/**
 * Four weights, and the only interesting one is `danger`.
 *
 * It used to be an outline: red text inside a red hairline on no background.
 * That is the conventional shape for a destructive button and it was the wrong
 * one here, because it made the most consequential control on a screen the
 * faintest thing on it. On the Log entry section of a brew, "Delete brew" was
 * a thin red rectangle sitting below a solid `primary` "Brew this again" — so
 * the button that cannot be undone was quieter than the button that repeats a
 * coffee, and the eye went to the wrong one first.
 *
 * Filled, it is the same weight as `primary` in a different colour, which is
 * the honest reading: these are both the main action of the block they are in,
 * and they differ in what they do, not in how much they matter.
 *
 * That leaves the confirm step to carry the escalation, and it still does — a
 * bordered panel, a sentence saying what is lost, and a plain "Keep" beside
 * the red one. The step from "ask" to "commit" is the panel appearing, not the
 * button getting louder.
 */
const BUTTON_STYLES: Record<ButtonVariant, string> = {
  // The fill, not the accent: in the dark theme the accent is lifted for
  // reading on the page and white on it falls short. See `--accent-fill`.
  primary: 'bg-accent-fill text-on-accent border-transparent shadow-sm',
  secondary: 'bg-surface text-ink border-hairline shadow-xs',
  quiet: 'bg-transparent text-muted border-transparent',
  danger: 'bg-danger-fill text-white border-transparent shadow-sm',
}

export function Button({
  variant = 'secondary',
  className = '',
  full,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; full?: boolean }) {
  return (
    <button
      {...props}
      className={`press inline-flex items-center justify-center gap-2 rounded-sm border px-5 py-3 text-body font-semibold disabled:opacity-40 ${
        BUTTON_STYLES[variant]
      } ${full ? 'w-full' : ''} ${className}`}
    />
  )
}

/* -------------------------------------------------------------------------- */
/* Text                                                                        */
/* -------------------------------------------------------------------------- */

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`label ${className}`}>{children}</span>
}

/**
 * A section put as a question — "How was it?" — for a form that is a short
 * conversation rather than a record to fill in. The save sheet is the one
 * place in the app that asks for an opinion, and a ruled uppercase label
 * over every part of it read like a customs declaration. No hairline: the
 * question is the divider.
 */
export function QuestionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="font-display text-lead font-semibold tracking-tight text-ink">{children}</h3>
      {action}
    </div>
  )
}

/** Section heading: a small label sitting above a hairline. */
export function SectionHeading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between border-b border-hairline pb-2">
      <Label>{children}</Label>
      {action}
    </div>
  )
}

/** A label/value pair separated by a hairline — the spine of most screens. */
export function Row({
  label,
  value,
  onClick,
  className = '',
}: {
  label: ReactNode
  value: ReactNode
  onClick?: () => void
  className?: string
}) {
  // The key in sentence case and the muted ink, not the uppercase label.
  // Every row of every stats card used to announce its key in the same small
  // capitals as the section heading above it, so a card of seven rows was
  // seven headings and the actual headings stopped reading as any. The label
  // style is for sections now; a key is just the quieter half of a pair.
  const content = (
    <>
      <span className="text-caption text-muted">{label}</span>
      <span className={`tnum text-right text-body ${className}`}>{value}</span>
    </>
  )
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-baseline justify-between gap-4 border-b border-hairline py-3 text-left last:border-b-0"
      >
        {content}
      </button>
    )
  }
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-hairline py-3 last:border-b-0">
      {content}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Form fields                                                                 */
/* -------------------------------------------------------------------------- */

export function Field({
  label,
  hint,
  trailing,
  children,
}: {
  label: string
  hint?: string
  /** Sits opposite the label — for a figure the control has no room for. */
  trailing?: ReactNode
  children: ReactNode
}) {
  const id = useId()

  const heading = (text: ReactNode) => (
    <span className="mb-1.5 flex items-baseline justify-between gap-2">
      {text}
      {trailing && <span className="tnum shrink-0 text-micro text-faint">{trailing}</span>}
    </span>
  )
  const footnote = hint && <span className="mt-1 block text-xs text-muted">{hint}</span>

  /*
   * A stepper cannot sit inside the label the way a text field does. A label
   * with no `for` belongs to the first labelable element inside it, and in a
   * stepper that is the − button, not the number: tapping the word "Dose", or
   * the empty space either side of the figure, pressed − and quietly took a
   * step off the recipe. The number box, meanwhile, had no name at all to a
   * screen reader. So around a stepper the label names its input by id, and
   * the stepper is its neighbour rather than its child.
   *
   * Everything else keeps the wrapping label. It is the one form that works
   * for any control without the control knowing it is in a field — including
   * the plain <select>s and <textarea>s passed straight in — and a single
   * input inside a label has nothing before it to be mistaken for.
   */
  if (isValidElement(children) && STEPPERS.has(children.type)) {
    return (
      // `min-w-0` for the same reason as below.
      <div className="min-w-0">
        {heading(
          <label className="label" htmlFor={id}>
            {label}
          </label>,
        )}
        <FieldControlId.Provider value={id}>{children}</FieldControlId.Provider>
        {footnote}
      </div>
    )
  }

  return (
    // `min-w-0` matters: a grid item defaults to min-width:auto, so a control
    // with a wide intrinsic size — a date input on iOS especially — refuses to
    // shrink into its column and overlaps the field beside it.
    <label className="block min-w-0">
      {heading(<span className="label">{label}</span>)}
      {children}
      {footnote}
    </label>
  )
}

/** The id a `Field` has given its stepper's input, so its label can point at it. */
const FieldControlId = createContext<string | undefined>(undefined)

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full min-w-0 rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs transition-shadow placeholder:text-faint focus:shadow-sm ${className}`}
    />
  )
}

/**
 * Numeric entry with steppers. `type=text` with `inputMode=decimal` rather than
 * `type=number`: it avoids the spinner buttons and iOS's habit of silently
 * discarding an in-progress value like "1." while typing.
 */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 10_000,
  decimals = 1,
  prefix,
  suffix,
}: {
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
  decimals?: number
  /** Fixed text before the number, e.g. the `1:` of a brew ratio. */
  prefix?: string
  suffix?: string
}) {
  const fieldId = useContext(FieldControlId)
  const nudge = (delta: number) => {
    const next = round(Math.min(max, Math.max(min, value + delta)), decimals)
    onChange(next)
  }

  return (
    <StepperShell onDecrease={() => nudge(-step)} onIncrease={() => nudge(step)}>
      {prefix && (
        <span className="tnum shrink-0 pl-1 text-lead text-muted">{prefix}</span>
      )}
      <input
        id={fieldId}
        type="text"
        inputMode="decimal"
        size={Math.max(2, String(round(value, decimals)).length)}
        value={Number.isFinite(value) ? String(round(value, decimals)) : ''}
        onChange={(e) => {
          const parsed = Number(e.target.value.replace(',', '.'))
          if (e.target.value === '') onChange(min)
          else if (Number.isFinite(parsed)) onChange(parsed)
        }}
        onBlur={(e) => {
          const parsed = Number(e.target.value.replace(',', '.'))
          onChange(
            round(Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : min)), decimals),
          )
        }}
        className="tnum w-auto shrink-0 bg-transparent text-center text-lead outline-none"

      />
      {suffix && <span className="min-w-0 truncate pr-1 text-xs text-faint">{suffix}</span>}
    </StepperShell>
  )
}

/**
 * A duration in minutes and seconds. Editing is buffered in local state and
 * committed on blur: a controlled field reformatting on every keystroke makes
 * `3:05` impossible to type, since the value is unparseable at `3:`.
 */
export function DurationStepper({
  value,
  onChange,
  step = 5,
  min = 5,
  max = 3600,
}: {
  /** Seconds. */
  value: number
  onChange: (seconds: number) => void
  step?: number
  min?: number
  max?: number
}) {
  const [text, setText] = useState<string | null>(null)
  const fieldId = useContext(FieldControlId)
  const clamp = (seconds: number) => Math.min(max, Math.max(min, seconds))

  const commit = () => {
    if (text === null) return
    const parsed = parseDuration(text)
    onChange(parsed === null ? value : clamp(parsed))
    setText(null)
  }

  return (
    <StepperShell
      onDecrease={() => onChange(clamp(value - step))}
      onIncrease={() => onChange(clamp(value + step))}
    >
      <input
        id={fieldId}
        type="text"
        inputMode="numeric"
        value={text ?? formatClock(value)}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => {
          setText(formatClock(value))
          e.target.select()
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        // Inside a field its label names it; this is only for the bare one.
        aria-label={fieldId ? undefined : 'Minutes and seconds'}
        size={5}
        className="tnum w-auto shrink-0 bg-transparent text-center text-lead outline-none"
      />
      <span className="shrink-0 pr-1 text-xs text-faint">min</span>
    </StepperShell>
  )
}

/**
 * A stepper for a value that may legitimately be unset.
 *
 * Empty is a real state, not zero: an unrecorded water temperature should
 * stay unrecorded rather than being saved as whatever the method suggests.
 * The suggestion shows as a placeholder, and `seed` is where the steppers
 * start from on the first nudge.
 */
export function OptionalStepper({
  value,
  onChange,
  seed,
  step = 1,
  min = 0,
  max = 10_000,
  decimals = 0,
  suffix,
}: {
  value: number | null
  onChange: (value: number | null) => void
  seed: number
  step?: number
  min?: number
  max?: number
  decimals?: number
  suffix?: string
}) {
  const fieldId = useContext(FieldControlId)
  const nudge = (delta: number) => {
    const from = value ?? seed - delta
    onChange(round(Math.min(max, Math.max(min, from + delta)), decimals))
  }

  return (
    <StepperShell onDecrease={() => nudge(-step)} onIncrease={() => nudge(step)}>
      <input
        id={fieldId}
        type="text"
        inputMode="decimal"
        size={Math.max(2, String(value === null ? seed : round(value, decimals)).length)}
        value={value === null ? '' : String(round(value, decimals))}
        placeholder={String(seed)}
        onChange={(e) => {
          const raw = e.target.value.trim()
          if (raw === '') {
            onChange(null)
            return
          }
          const parsed = Number(raw.replace(',', '.'))
          if (Number.isFinite(parsed)) onChange(parsed)
        }}
        onBlur={(e) => {
          const raw = e.target.value.trim()
          if (raw === '') {
            onChange(null)
            return
          }
          const parsed = Number(raw.replace(',', '.'))
          onChange(
            Number.isFinite(parsed)
              ? round(Math.min(max, Math.max(min, parsed)), decimals)
              : null,
          )
        }}
        className="tnum w-auto shrink-0 bg-transparent text-center text-lead outline-none placeholder:text-faint"
      />
      {suffix && <span className="min-w-0 truncate pr-1 text-xs text-faint">{suffix}</span>}
    </StepperShell>
  )
}

function StepperShell({
  onDecrease,
  onIncrease,
  children,
}: {
  onDecrease: () => void
  onIncrease: () => void
  children: ReactNode
}) {
  return (
    <div className="flex items-stretch gap-1 rounded-sm border border-hairline bg-surface p-1 shadow-xs">
      <button
        type="button"
        onClick={onDecrease}
        aria-label="Decrease"
        className="press flex w-11 shrink-0 items-center justify-center rounded-xs text-lg text-muted"
      >
        −
      </button>
      {/* The input is only as wide as its figure, so most of this box is the
          space around it. A tap there means "let me type". While the stepper
          sat inside its field's label, that tap pressed − instead; now it
          goes to the number. */}
      <div
        className="flex flex-1 items-baseline justify-center gap-1 py-2"
        onClick={(e) => {
          if (!(e.target instanceof HTMLInputElement)) e.currentTarget.querySelector('input')?.focus()
        }}
      >
        {children}
      </div>
      <button
        type="button"
        onClick={onIncrease}
        aria-label="Increase"
        className="press flex w-11 shrink-0 items-center justify-center rounded-xs text-lg text-muted"
      >
        +
      </button>
    </div>
  )
}

/** The controls `Field` labels by id rather than by wrapping. See `Field`. */
const STEPPERS = new Set<unknown>([Stepper, OptionalStepper, DurationStepper])

/* -------------------------------------------------------------------------- */
/* Switch                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * A track-and-knob toggle. Text reading "On" or "Off" states the value but
 * gives no sign it can be pressed; a switch is legible as a control at a
 * glance, which is what a setting sitting in a section header needs to be.
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  tone = 'accent',
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Accessible name — the visible text sits outside the control. */
  label: string
  disabled?: boolean
  /**
   * `water` for a switch that changes the water bar, so the control is the
   * colour of the thing it acts on rather than the app's default accent.
   */
  tone?: 'accent' | 'water'
}) {
  // Spelled out rather than composed: Tailwind only ships classes it can see.
  const on =
    tone === 'water' ? 'border-water bg-water shadow-xs' : 'border-accent-fill bg-accent-fill shadow-xs'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      // Negative margin keeps the tap target generous without adding
      // visible padding that would push the header row out of alignment.
      className="-m-2 shrink-0 p-2 disabled:opacity-40"
    >
      <span
        className={`relative flex h-[26px] w-[44px] items-center rounded-full border transition-colors duration-(--duration-quick) ${
          checked ? on : 'border-hairline bg-raised'
        }`}
      >
        <span
          className={`absolute h-[19px] w-[19px] rounded-full shadow-xs transition-transform duration-(--duration-quick) ${
            checked ? 'translate-x-[22px] bg-white' : 'translate-x-[3px] bg-surface'
          }`}
        />
      </span>
    </button>
  )
}

/* -------------------------------------------------------------------------- */
/* Chips                                                                       */
/* -------------------------------------------------------------------------- */

export function Chip({
  selected,
  children,
  onClick,
  size = 'md',
  tone = 'accent',
  tint,
  choice = false,
}: {
  selected?: boolean
  children: ReactNode
  onClick?: () => void
  size?: 'sm' | 'md'
  /**
   * One of a set where exactly one is on — the theme, the start delay, story
   * or card. Selected, it is filled, the way the method pills on the Brew tab
   * are, because that is the same kind of choice. Without it the chip is a
   * toggle (a tasting note, a family) and selected is a soft tint of its
   * colour: several of those are on at once, and a row of solid fills would
   * shout.
   *
   * There were three selected styles for the same idea before — filled on
   * Brew, an outlined tint in Settings, a grey fill on Share.
   */
  choice?: boolean
  /** `good` for a choice that reports nothing is wrong. */
  tone?: 'accent' | 'good'
  /** An explicit colour, for chips that carry their own meaning. */
  tint?: string
}) {
  // Mixed against the surface rather than pre-defined as a second token per
  // colour: one value per hue, and the tint follows the theme automatically.
  const tinted =
    selected && tint
      ? {
          borderColor: tint,
          color: tint,
          backgroundColor: `color-mix(in oklab, ${tint} 14%, var(--surface))`,
        }
      : undefined

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      style={tinted}
      className={`press rounded-full border font-medium transition-colors ${
        // The medium chip is a whole control on its own — Settings is built
        // from them — so it gets the full 44pt a thumb needs.
        size === 'sm' ? 'px-3.5 py-1.5 text-caption' : 'min-h-11 px-4 py-2 text-sm'
      } ${
        selected
          ? tinted
            ? ''
            : choice
              ? 'border-transparent bg-accent-fill text-on-accent shadow-sm'
              : tone === 'good'
              ? 'border-good bg-good-soft text-good'
              : 'border-accent bg-accent-soft text-accent'
          : 'border-hairline bg-surface text-muted shadow-xs'
      }`}
    >
      {children}
    </button>
  )
}

/* -------------------------------------------------------------------------- */
/* States                                                                      */
/* -------------------------------------------------------------------------- */

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-[1.5px] border-hairline border-t-accent ${className}`}
      aria-label="Loading"
    />
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-muted">
      <Spinner />
      {label}
    </div>
  )
}

/** A number that travels to its new value. See {@link useTicker}. */
export function Ticker({ value, decimals = 0 }: { value: number; decimals?: number }) {
  return <>{useTicker(value).toFixed(decimals)}</>
}

/**
 * Gives its child a height to arrive and leave by.
 *
 * Appearing and disappearing on a condition changes the layout instantly,
 * which is fine on its own but reads as a glitch next to anything animated.
 * The grid `0fr`/`1fr` pair animates to the content's real height without
 * anyone having to measure it, and the child stays mounted until the
 * transition has run.
 *
 * It opens from closed even when it mounts already open, because the common
 * case is content that arrives late — a query resolving after the screen has
 * settled. Rendering that at full height is what makes it look spawned rather
 * than delivered.
 */
/**
 * A box that changes height at a rate the eye can follow.
 *
 * `Collapse` next door answers a different question. It transitions between
 * open and shut, which it can do with `grid-template-rows` because the value
 * itself changes — but once open it is `1fr`, and `1fr` silently re-resolves
 * to whatever the content now needs. Nothing transitions, because as far as
 * CSS is concerned nothing changed. So a list that gains an item, or a row of
 * chips that wraps onto a second line, still jumps.
 *
 * This measures instead. The height is a real number of pixels, so growing by
 * one wrapped row is an ordinary transition between two lengths, and the
 * content below slides down rather than being teleported.
 *
 * The first measurement goes from `auto` to a px value, which does not
 * transition — so this is free on mount and only costs anything once something
 * actually changes.
 */
export function SmoothHeight({
  children,
  durationMs = COLLAPSE_MS,
}: {
  children: ReactNode
  durationMs?: number
}) {
  const inner = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const measure = () => setHeight(el.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      className="overflow-hidden"
      style={{
        height: height ?? undefined,
        transition: `height ${durationMs}ms var(--ease-in-out)`,
      }}
    >
      <div ref={inner}>{children}</div>
    </div>
  )
}

export function Collapse({
  open,
  durationMs = COLLAPSE_MS,
  animateOnMount = true,
  bleed = false,
  children,
}: {
  open: boolean
  durationMs?: number
  /**
   * Whether something already open when it first renders should animate open
   * anyway. True suits content that arrives late — a note waiting on a query
   * has to be seen opening or it reads as having spawned. False suits a
   * section the user themselves left open, which should simply be open when
   * they come back to the screen rather than unfolding at them every visit.
   */
  animateOnMount?: boolean
  /**
   * Widens the clip out to the screen's edges (the frame's `px-6`), padded
   * back in, so a row inside that runs to the edges is not cut at the
   * column. Work mode's coffees need it: the next card's edge, showing past
   * the gap, is what says the row can be swiped, and the clip took it off.
   */
  bleed?: boolean
  children: ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  // Separate from `open` so there is always a closed frame to transition out
  // of, including the very first one.
  const [expanded, setExpanded] = useState(open && !animateOnMount)

  useEffect(() => {
    if (open) {
      setMounted(true)
      // Two frames: one for the browser to take the closed state as the
      // starting style, the next to change it. A single frame can land inside
      // the same style recalculation and skip the transition entirely.
      let second = 0
      const first = requestAnimationFrame(() => {
        second = requestAnimationFrame(() => setExpanded(true))
      })
      return () => {
        cancelAnimationFrame(first)
        cancelAnimationFrame(second)
      }
    }
    setExpanded(false)
    const timer = window.setTimeout(() => setMounted(false), durationMs)
    return () => window.clearTimeout(timer)
  }, [open, durationMs])

  if (!mounted) return null

  return (
    <div
      style={{ transitionDuration: `${durationMs}ms` }}
      // Symmetric rather than ease-out. An out curve spends more than half its
      // distance in the first fifth of its time, which for something leaving
      // still reads as a drop that then decelerates; easing both ends keeps
      // the space closing at a rate the eye can follow.
      className={`grid transition-[grid-template-rows,opacity] ease-[var(--ease-in-out)] ${
        expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
      }`}
    >
      {/* The clip is what makes 0fr mean "gone" rather than "squashed". */}
      <div className={bleed ? '-mx-6 overflow-hidden px-6' : 'overflow-hidden'}>{children}</div>
    </div>
  )
}

/** How long a Collapse takes to open. */
export const COLLAPSE_MS = 320

/**
 * Bring something a press has just opened into view, once it has finished
 * opening.
 *
 * Called from the handler rather than from an effect, because "the user
 * flipped this switch" and "this component mounted" are different events and
 * only the first should move the page. Tying it to a lifecycle meant every
 * return to the tab re-ran it, and no guard inside the effect fixes that
 * honestly — React deliberately runs effects twice in development to catch
 * exactly that assumption.
 *
 * Takes the ref rather than the element: at the moment of the press the panel
 * has not mounted yet, so reading `.current` there hands over a null.
 *
 * Waits for the page to stop growing rather than for a fixed duration. A
 * scroll measured while the panel is still opening asks for a distance the
 * page is not yet tall enough to travel, and the browser clamps it to the old
 * bottom — leaving the last row hidden under the tab bar, which is the exact
 * thing this was written to prevent.
 *
 * The page height is the thing to watch, not the panel's. The panel sits
 * inside the clip that Collapse animates, so its own box is full size from
 * the first frame and would report "settled" immediately.
 */
export function revealAfterOpening(
  ref: { current: HTMLElement | null },
  timeoutMs = COLLAPSE_MS * 3,
) {
  const started = performance.now()
  let last = -1
  let steady = 0

  const tick = () => {
    const waited = performance.now() - started
    // Stability alone is not enough to start on: for the first few frames the
    // panel has mounted but its clip has not begun opening, so the page has
    // not changed height and looks settled when it has not started. Sit out
    // the animation first, then wait for the reflow behind it.
    if (waited < COLLAPSE_MS) {
      requestAnimationFrame(tick)
      return
    }
    const height = document.documentElement.scrollHeight
    if (height === last) steady += 1
    else {
      steady = 0
      last = height
    }
    if (steady >= 2 || waited > timeoutMs) revealBelowFold(ref.current)
    else requestAnimationFrame(tick)
  }

  requestAnimationFrame(tick)
}

/**
 * Scroll down by however much of an element is hanging below the fold.
 *
 * Not `scrollIntoView`: that measures against the window, and the window here
 * has a tab bar fixed across the bottom of it, so an element it considers
 * perfectly in view can be sitting underneath the navigation. The bar's own
 * height is read off the page rather than hard-coded, because it carries the
 * device's safe area with it.
 *
 * Only ever downwards, and only by the shortage. Something already visible is
 * left alone, and something taller than the screen is brought up to the top
 * rather than scrolled past.
 */
function revealBelowFold(el: HTMLElement | null) {
  if (!el) return
  const nav = document.querySelector('nav')
  const floor = window.innerHeight - (nav?.getBoundingClientRect().height ?? 0)
  const rect = el.getBoundingClientRect()
  // A margin so the last row does not sit flush against the bar.
  const short = Math.min(rect.bottom + 12 - floor, rect.top - 12)
  if (short <= 0) return

  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollBy({ top: short, behavior: reduced ? 'auto' : 'smooth' })
}

/**
 * An image that arrives rather than appears.
 *
 * Photos decode at whatever moment the network and the decoder agree on, so
 * without this they punch into the layout mid-scroll. Fading up from a hair
 * over full size lets the frame settle instead — the same gesture a photo
 * makes when it is placed on a surface rather than switched on.
 *
 * A cached image can be complete before React ever attaches the load handler,
 * which is why `complete` is checked on mount too; without it a revisit shows
 * a permanently invisible photo.
 */
export function Photo({
  src,
  path,
  alt = '',
  className = '',
  eager = false,
  onFail,
}: {
  src: string
  /**
   * The storage path `src` was signed from, where there is one.
   *
   * Given it, a photo whose signed URL has aged out re-signs itself rather
   * than sitting there broken until the screen is opened again.
   */
  path?: string | null
  alt?: string
  className?: string
  /** For the one photo already on screen, where lazy loading only delays it. */
  eager?: boolean
  /**
   * Called once the photo has definitely failed — after the one re-sign, too.
   *
   * Given it, the caller owns what goes in the hole: the Beans grid puts the
   * generated cover there, since a bag whose picture cannot load is, for the
   * moment, a bag without one. Without it, the broken image is shown, as
   * before.
   */
  onFail?: () => void
}) {
  const ref = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)
  /** A URL signed after the first one failed. Dropped whenever `src` changes. */
  const [resigned, setResigned] = useState<string | null>(null)

  // A layout effect, not a plain one, so a photo the browser already holds
  // (coming back to a tab it was shown on a moment ago) is marked loaded
  // before the first paint and simply appears — rather than being painted
  // invisible for a frame and then faded in as if it had just arrived.
  useLayoutEffect(() => {
    setLoaded(false)
    setResigned(null)
    if (ref.current?.complete && ref.current.naturalWidth > 0) setLoaded(true)
  }, [src])

  const onError = () => {
    // Once only. If a URL signed seconds ago also fails, the object is gone
    // and retrying would just spin.
    if (path && !resigned) {
      void refreshPhotoUrl(path).then((url) => {
        if (url) setResigned(url)
        else if (onFail) onFail()
        else setLoaded(true)
      })
      return
    }
    if (onFail) {
      onFail()
      return
    }
    // A broken image should not stay invisible: better a missing picture
    // than a hole where one was promised.
    setLoaded(true)
  }

  return (
    <img
      ref={ref}
      src={resigned ?? src}
      alt={alt}
      // Asks for the photo with CORS rather than opaquely, so the service
      // worker can tell a real photo from a refusal and never cache the
      // refusal in its place.
      crossOrigin="anonymous"
      loading={eager ? 'eager' : 'lazy'}
      onLoad={() => setLoaded(true)}
      onError={onError}
      style={{ transitionProperty: 'opacity, transform' }}
      className={`duration-(--duration-slow) ease-out ${loaded ? 'scale-100 opacity-100' : 'scale-[1.04] opacity-0'} ${className}`}
    />
  )
}

/** A block standing in for content that has not arrived, lit by a slow sweep. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`shimmer rounded-sm bg-raised ${className}`} />
}

/** Placeholder matching the shape of the Beans grid. */
export function BagGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-7">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <Skeleton className="aspect-[4/5] w-full rounded-lg" />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  )
}

/** Placeholder matching the shape of a grouped list of brews. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="rounded-lg bg-surface px-4 py-2 shadow-sm">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-4">
          <div className="flex-1">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="mt-2 h-3 w-3/5" />
          </div>
          <Skeleton className="h-3 w-10 rounded-full" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
  icon,
}: {
  title: string
  body?: string
  action?: ReactNode
  /**
   * Sits above the title on the screens somebody can arrive at with nothing
   * to look at yet.
   *
   * Deliberately not on every empty state. A filtered list that found no
   * matches is a momentary condition the reader caused and can undo; giving
   * it the same weight as a first run would make the app feel emptier than
   * it is. The icon is the tab's own, so the screen still says where you
   * are when there is nothing on it to say so.
   */
  icon?: ReactNode
}) {
  return (
    // More above than below: with nothing else on the screen the block reads
    // as centred rather than as having slid up the page.
    <div className="px-2 pb-12 pt-16 text-center">
      {icon && (
        <div className="mb-5 flex justify-center text-faint" aria-hidden="true">
          {icon}
        </div>
      )}
      {/*
        Balanced rather than ragged. Centred text at a 34ch measure breaks
        wherever the measure happens to fall, which left "up here." stranded
        on a line of its own; balancing evens the lines instead. `pretty` was
        the wrong tool here — it only rescues single-word orphans. Ignored
        where unsupported, so the worst case is the wrap we already had.
      */}
      <p className="text-balance font-display text-title leading-tight tracking-tight text-ink">
        {title}
      </p>
      {body && (
        <p className="mx-auto mt-2.5 max-w-[34ch] text-balance text-sm leading-relaxed text-muted">
          {body}
        </p>
      )}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-sm border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
      {children}
    </p>
  )
}
