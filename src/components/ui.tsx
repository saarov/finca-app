import { useState } from 'react'
import type { ReactNode, InputHTMLAttributes, ButtonHTMLAttributes } from 'react'
import { formatClock, parseDuration, round } from '../lib/format'

/* -------------------------------------------------------------------------- */
/* Buttons                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'

const BUTTON_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-white border-accent',
  secondary: 'bg-surface text-ink border-hairline',
  quiet: 'bg-transparent text-muted border-transparent',
  danger: 'bg-transparent text-danger border-danger/40',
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
      className={`inline-flex items-center justify-center gap-2 rounded-sm border px-4 py-2.5 text-[0.9375rem] font-medium transition-opacity active:opacity-60 disabled:opacity-40 ${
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
  const content = (
    <>
      <span className="label">{label}</span>
      <span className={`tnum text-right text-[0.9375rem] ${className}`}>{value}</span>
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
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    // `min-w-0` matters: a grid item defaults to min-width:auto, so a control
    // with a wide intrinsic size — a date input on iOS especially — refuses to
    // shrink into its column and overlaps the field beside it.
    <label className="block min-w-0">
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  )
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full min-w-0 rounded-sm border border-hairline bg-surface px-3 py-2.5 text-ink placeholder:text-faint ${className}`}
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
  const nudge = (delta: number) => {
    const next = round(Math.min(max, Math.max(min, value + delta)), decimals)
    onChange(next)
  }

  return (
    <StepperShell onDecrease={() => nudge(-step)} onIncrease={() => nudge(step)}>
      {prefix && (
        <span className="tnum shrink-0 pl-1 text-[1.0625rem] text-muted">{prefix}</span>
      )}
      <input
        type="text"
        inputMode="decimal"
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
        className={`tnum w-full min-w-0 bg-transparent text-[1.0625rem] outline-none ${
          prefix ? 'text-left' : 'text-center'
        }`}
      />
      {suffix && <span className="shrink-0 pr-1 text-xs text-faint">{suffix}</span>}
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
        aria-label="Minutes and seconds"
        className="tnum w-full min-w-0 bg-transparent text-center text-[1.0625rem] outline-none"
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
  const nudge = (delta: number) => {
    const from = value ?? seed - delta
    onChange(round(Math.min(max, Math.max(min, from + delta)), decimals))
  }

  return (
    <StepperShell onDecrease={() => nudge(-step)} onIncrease={() => nudge(step)}>
      <input
        type="text"
        inputMode="decimal"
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
        className="tnum w-full min-w-0 bg-transparent text-center text-[1.0625rem] outline-none placeholder:text-faint"
      />
      {suffix && <span className="shrink-0 pr-1 text-xs text-faint">{suffix}</span>}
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
    <div className="flex items-stretch rounded-sm border border-hairline bg-surface">
      <button
        type="button"
        onClick={onDecrease}
        aria-label="Decrease"
        className="w-11 shrink-0 text-lg text-muted active:opacity-50"
      >
        −
      </button>
      <div className="flex flex-1 items-baseline justify-center gap-1 border-x border-hairline py-2.5">
        {children}
      </div>
      <button
        type="button"
        onClick={onIncrease}
        aria-label="Increase"
        className="w-11 shrink-0 text-lg text-muted active:opacity-50"
      >
        +
      </button>
    </div>
  )
}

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
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  /** Accessible name — the visible text sits outside the control. */
  label: string
  disabled?: boolean
}) {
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
        className={`relative flex h-[22px] w-[38px] items-center rounded-full border transition-colors ${
          checked ? 'border-accent bg-accent' : 'border-hairline bg-raised'
        }`}
      >
        <span
          className={`absolute h-[15px] w-[15px] rounded-full transition-transform duration-150 ${
            checked ? 'translate-x-[20px] bg-white' : 'translate-x-[2px] bg-faint'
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
}: {
  selected?: boolean
  children: ReactNode
  onClick?: () => void
  size?: 'sm' | 'md'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`rounded-sm border transition-colors ${
        size === 'sm' ? 'px-2.5 py-1 text-[0.8125rem]' : 'px-3 py-1.5 text-sm'
      } ${
        selected
          ? 'border-accent bg-accent-soft text-accent'
          : 'border-hairline bg-surface text-muted'
      }`}
    >
      {children}
    </button>
  )
}

/* -------------------------------------------------------------------------- */
/* Rating                                                                      */
/* -------------------------------------------------------------------------- */

const RATING_WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent']

/**
 * A five-segment meter. Reads as a level rather than a score, fills
 * left to right, and gives each step a word so the number means something.
 *
 * Read-only at `sm` for list rows; the interactive form is a full-width row
 * of tall segments, which is a far easier target than a row of small dots.
 */
export function Rating({
  value,
  onChange,
  size = 'sm',
}: {
  value: number | null
  /** Tapping the current value again clears it. */
  onChange?: (value: number | null) => void
  size?: 'sm' | 'md' | 'lg'
}) {
  const segment =
    size === 'lg' ? 'h-10 flex-1 rounded-sm' : size === 'md' ? 'h-2 w-5 rounded-xs' : 'h-1.5 w-3.5 rounded-xs'

  const bars = [1, 2, 3, 4, 5].map((n) => {
    const filled = value !== null && n <= value
    const tone = filled ? 'border-accent bg-accent' : 'border-hairline bg-raised'
    const className = `${segment} border transition-colors ${tone}`

    return onChange ? (
      <button
        key={n}
        type="button"
        aria-label={`${n} out of 5, ${RATING_WORDS[n - 1]}`}
        aria-pressed={filled}
        onClick={() => onChange(value === n ? null : n)}
        className={className}
      />
    ) : (
      <span key={n} className={className} />
    )
  })

  if (size !== 'lg') {
    return (
      <span className="inline-flex items-center gap-[3px]" aria-label={ratingLabel(value)}>
        {bars}
      </span>
    )
  }

  return (
    <div>
      <div className="flex items-center gap-1.5">{bars}</div>
      <div
        className={`mt-2.5 text-[0.8125rem] ${value === null ? 'text-faint' : 'text-accent'}`}
        aria-live="polite"
      >
        {ratingLabel(value)}
      </div>
    </div>
  )
}

function ratingLabel(value: number | null): string {
  return value === null ? 'Not rated' : `${RATING_WORDS[value - 1]}`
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
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-faint">
      <Spinner />
      {label}
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body?: string
  action?: ReactNode
}) {
  return (
    <div className="px-2 py-14 text-center">
      <p className="font-display text-lg text-ink">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-[30ch] text-sm leading-relaxed text-muted">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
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
