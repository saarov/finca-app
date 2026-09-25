/** Shared formatting. Every number the user reads passes through here. */

/** `95300` -> `1:35.3`; under a minute -> `28.4`. Always one decimal. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, ms) / 1000
  const minutes = Math.floor(total / 60)
  const seconds = total - minutes * 60
  if (minutes === 0) return seconds.toFixed(1)
  return `${minutes}:${seconds.toFixed(1).padStart(4, '0')}`
}

/** `165` -> `2:45`. Whole seconds, for targets and stage marks. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Reads a duration a person typed: `3:05`, `3:5`, or a bare `185`.
 * Returns null for anything it cannot make sense of, so the caller can leave
 * the previous value alone rather than snapping to zero mid-keystroke.
 */
export function parseDuration(text: string): number | null {
  const trimmed = text.trim()
  if (!trimmed) return null

  if (trimmed.includes(':')) {
    const parts = trimmed.split(':')
    if (parts.length > 2) return null
    const [rawMinutes, rawSeconds = ''] = parts
    // A lone ":" carries no number at all. Guard explicitly, because
    // Number('') is 0 and would otherwise read as a valid zero duration.
    if (!rawMinutes.trim() && !rawSeconds.trim()) return null
    const minutes = rawMinutes.trim() ? Number(rawMinutes) : 0
    const seconds = rawSeconds.trim() ? Number(rawSeconds) : 0
    if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return null
    if (minutes < 0 || seconds < 0) return null
    return Math.round(minutes * 60 + seconds)
  }

  const seconds = Number(trimmed)
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : null
}

/** Signed overrun, e.g. `+1.4s` or `-0.8s`. */
export function formatDelta(seconds: number): string {
  const sign = seconds >= 0 ? '+' : '−'
  return `${sign}${Math.abs(seconds).toFixed(1)}s`
}

/**
 * How far a brew landed from its target, in words.
 *
 * A signed count of seconds is fine for the second or two a shot runs over,
 * but reads badly at any scale beyond that: a pour-over stopped at sixteen
 * seconds against a three minute target came out as "−164.0s on target",
 * which states an undershoot in the grammar of an overrun. Past a minute the
 * gap is given as a duration, and the direction is always a word.
 */
export function formatOffTarget(deltaS: number): string {
  const magnitude = Math.abs(deltaS)
  const direction = deltaS > 0 ? 'over' : 'under'
  const amount = magnitude < 60 ? `${magnitude.toFixed(1)}s` : formatClock(magnitude)
  return `${amount} ${direction} target`
}

/** Derived, never stored: a stored ratio would drift from dose and yield. */
export function ratioOf(doseG: number, yieldG: number): number | null {
  if (!doseG || doseG <= 0 || !yieldG || yieldG <= 0) return null
  return yieldG / doseG
}

export function formatRatio(doseG: number, yieldG: number): string {
  const r = ratioOf(doseG, yieldG)
  if (r === null) return '—'
  return `1:${r.toFixed(r >= 10 ? 0 : 1)}`
}

export function formatGrams(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${value.toFixed(decimals)} g`
}

/** Whole days since the roast date, in the viewer's local timezone. */
export function daysOffRoast(roastDate: string | null | undefined): number | null {
  if (!roastDate) return null
  const [y, m, d] = roastDate.split('-').map(Number)
  if (!y || !m || !d) return null
  const roast = new Date(y, m - 1, d)
  const today = new Date()
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const diff = startOfToday.getTime() - roast.getTime()
  return Math.floor(diff / 86_400_000)
}

export function formatOffRoast(roastDate: string | null | undefined): string {
  const days = daysOffRoast(roastDate)
  if (days === null) return 'Roast date unknown'
  if (days < 0) return 'Roasts in the future'
  if (days === 0) return 'Roasted today'
  if (days === 1) return '1 day off roast'
  return `${days} days off roast`
}

/**
 * Days off roast in as few characters as possible, for a grid card where the
 * roaster, the age and the bag count share one line.
 */
export function formatOffRoastShort(roastDate: string | null | undefined): string {
  const days = daysOffRoast(roastDate)
  if (days === null) return 'No date'
  if (days < 0) return 'Not yet roasted'
  if (days === 0) return 'Today'
  return `${days}d off roast`
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatTimeOfDay(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

/** `Today` / `Yesterday` / `12 Aug 2026` — the History feed's group headings. */
export function formatDayHeading(iso: string): string {
  const d = new Date(iso)
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diffDays = Math.round((today.getTime() - day.getTime()) / 86_400_000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })
  // "Sat, Aug 30" rather than "Aug 30, 2026": the weekday is what a memory of
  // a brew is attached to, and the year only earns its place once it is not
  // this one.
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  })
}

/**
 * Holds a roast date at today or earlier.
 *
 * `max` on a date input governs the picker and form validation, not the
 * value: a typed or pasted date sails past it and lands in state anyway.
 * Beans cannot be roasted after they are brewed, so a later date is always a
 * slip, and the nearest sensible reading of it is today.
 */
export function clampRoastDate(value: string): string {
  const today = todayISODate()
  return value && value > today ? today : value
}

/** `2026-08-13`, in local time, for `<input type="date">` defaults. */
export function todayISODate(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Trims float noise from stepper arithmetic (0.1 + 0.2 and friends). */
export function round(value: number, decimals = 1): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/**
 * `1.0.0` -> `v1.0`, `1.1.2` -> `v1.1.2`.
 *
 * Releases are named the way they are talked about — v1, v1.1 — so a zero
 * patch is noise and is dropped. A real patch release still shows all three.
 */
export function formatVersion(version: string): string {
  const [major, minor, patch] = version.split('.')
  return patch && patch !== '0' ? `v${major}.${minor}.${patch}` : `v${major}.${minor}`
}
