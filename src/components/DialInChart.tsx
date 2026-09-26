import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { band as ratingBand, ratingWord } from './RatingSlider'
import { formatBrewTime, methodLabel } from '../lib/methods'
import { grindNumber } from '../lib/grindFormat'
import type { BrewWithBag } from '../lib/types'

/**
 * Grind against rating, one dot per brew of this coffee.
 *
 * The question somebody opening a coffee actually has is "where does this
 * taste best?", and the list underneath answers it one row at a time. Put the
 * same brews on two axes and the answer is a shape: the dots climb towards a
 * setting and fall away either side of it.
 *
 * One method at a time, never mixed. A grinder number means something only
 * within a method — 22 clicks for a pour-over and 2.2 for a shot are not two
 * points on one scale, they are two scales — so a coffee brewed both ways
 * gets a switch between them rather than a plot where the espresso huddles
 * in one corner.
 *
 * Only a setting that is a number can be placed — `24`, or `25 clicks` from
 * before there was a numbers mode. "Medium-fine" is not a position on
 * anything, and neither is "2 turns + 5", whose first digit is not the
 * setting. Those brews are counted under the chart rather than silently
 * dropped, so a sparse plot is not mistaken for a coffee brewed twice. With
 * grinds set to words in Settings there is no chart at all; see
 * `lib/grindFormat.ts`.
 *
 * Dots take the rating ramp the rest of the app already uses — a 10 is the
 * same green here as on the brew — and fade with age, newest fully inked,
 * because a setting from three bags ago is weaker evidence than last
 * Tuesday's. Two dots are named outright, the best and the latest, and every
 * other one answers a tap with a line underneath that opens its brew.
 */
export function DialInChart({
  brews,
  method: only,
  highlight,
}: {
  brews: BrewWithBag[]
  /**
   * Pin the chart to one method and drop the switch. A past brew asks "where
   * did *this* land", and its answer is only ever on its own method's scale.
   */
  method?: string
  /** A brew to mark on the plot — the one whose page this is. */
  highlight?: string
}) {
  const byMethod = useMemo(
    () => plottable(only ? brews.filter((b) => b.method === only) : brews),
    [brews, only],
  )
  const methods = [...byMethod.keys()]
  const [method, setMethod] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const current = method && byMethod.has(method) ? method : (methods[0] ?? null)
  if (!current) return null
  const set = byMethod.get(current)!

  return (
    <div>
      {methods.length > 1 && (
        <div className="mb-3 flex gap-2" role="tablist" aria-label="Method">
          {methods.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === current}
              onClick={() => {
                setMethod(id)
                setSelected(null)
              }}
              className={`press rounded-full border px-3.5 py-1.5 text-caption font-medium transition-colors ${
                id === current
                  ? 'border-accent/60 bg-accent-soft text-accent'
                  : 'border-hairline text-muted'
              }`}
            >
              {methodLabel(id)}
            </button>
          ))}
        </div>
      )}

      <div className="rounded-lg bg-surface px-4 pb-4 pt-5 shadow-sm">
        <Plot set={set} selected={selected} onSelect={setSelected} highlight={highlight} />
        <Caption set={set} selected={selected} />
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

interface Point {
  brew: BrewWithBag
  grind: number
  rating: number
  /** 0 for the oldest brew in the set, 1 for the newest. */
  age: number
}

interface MethodSet {
  points: Point[]
  /** Brews of this method with a rating but no number in the grind. */
  unplaced: number
  /** "clicks", when that is how the settings are written. */
  unit: string | null
  bestId: string
  latestId: string
}

/**
 * How many dots a method needs before it is drawn. Two, because one dot is
 * not a shape; see `plottable`. Exported so the placeholder can say how far
 * off the real chart is using the same number the chart itself checks.
 */
export const DIAL_IN_MIN_POINTS = 2

/** Whether any method of these brews has enough to plot. */
export function hasDialIn(brews: BrewWithBag[]): boolean {
  return plottable(brews).size > 0
}

/**
 * How many more rated brews with a numbered grind it would take for a chart
 * to appear, counted against whichever method is closest. Counted the same
 * way `plottable` places them — a rating and a number in the grind — so the
 * placeholder never promises a chart after a brew that would not have made
 * one.
 */
export function dialInShortfall(brews: BrewWithBag[]): number {
  const counts = new Map<string, number>()
  for (const brew of brews) {
    if (brew.rating === null || grindNumber(brew.grind_setting) === null) continue
    counts.set(brew.method, (counts.get(brew.method) ?? 0) + 1)
  }
  const most = Math.max(0, ...counts.values())
  return Math.max(0, DIAL_IN_MIN_POINTS - most)
}


/**
 * Brews grouped by method, keeping only methods with at least two dots to
 * place — a single dot is not a shape, and a chart of one is the list again
 * with more chrome.
 */
function plottable(brews: BrewWithBag[]): Map<string, MethodSet> {
  const groups = new Map<string, BrewWithBag[]>()
  for (const brew of brews) {
    if (brew.rating === null) continue
    groups.set(brew.method, [...(groups.get(brew.method) ?? []), brew])
  }

  const out: [string, MethodSet][] = []
  for (const [method, rated] of groups) {
    const placed = rated
      .map((brew) => ({ brew, grind: grindNumber(brew.grind_setting) }))
      .filter((p): p is { brew: BrewWithBag; grind: number } => p.grind !== null)
      .sort((a, b) => a.brew.brewed_at.localeCompare(b.brew.brewed_at))
    if (placed.length < DIAL_IN_MIN_POINTS) continue

    const points = placed.map((p, i) => ({
      ...p,
      rating: p.brew.rating!,
      age: placed.length === 1 ? 1 : i / (placed.length - 1),
    }))

    // Highest rating, and among equals the most recent — the same rule as
    // "Best so far", so the chart and the card never name different brews.
    const best = points.reduce((a, b) => (b.rating >= a.rating ? b : a))
    out.push([
      method,
      {
        points,
        unplaced: rated.length - placed.length,
        unit: commonUnit(placed.map((p) => p.brew.grind_setting ?? '')),
        bestId: best.brew.id,
        latestId: points[points.length - 1].brew.id,
      },
    ])
  }
  // The method with the most to show goes first.
  return new Map(out.sort((a, b) => b[1].points.length - a[1].points.length))
}

/** The word after the number, if every setting that has one agrees on it. */
function commonUnit(settings: string[]): string | null {
  const units = new Set(
    settings.map((s) => s.replace(/[\d.,]+/g, '').trim().toLowerCase()).filter(Boolean),
  )
  return units.size === 1 ? [...units][0] : null
}

/* -------------------------------------------------------------------------- */

const HEIGHT = 196
const PAD = { top: 10, right: 12, bottom: 34, left: 26 }

function Plot({
  set,
  selected,
  onSelect,
  highlight,
}: {
  set: MethodSet
  selected: string | null
  onSelect: (id: string | null) => void
  highlight?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  // Measured rather than scaled through a viewBox, so the type stays at its
  // real size on every phone instead of growing and shrinking with the card.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const grinds = set.points.map((p) => p.grind)
  let lo = Math.min(...grinds)
  let hi = Math.max(...grinds)
  // Every brew at one setting still wants a readable axis around it.
  if (lo === hi) {
    lo -= 1
    hi += 1
  }
  const span = hi - lo
  lo -= span * 0.08
  hi += span * 0.08

  const innerW = Math.max(0, width - PAD.left - PAD.right)
  const innerH = HEIGHT - PAD.top - PAD.bottom
  const x = (g: number) => PAD.left + ((g - lo) / (hi - lo)) * innerW
  const y = (r: number) => PAD.top + (1 - (r - 1) / 9) * innerH

  const ticks = grindTicks(lo, hi, grinds.every(Number.isInteger))

  // Brews at the same setting and score would land on one pixel, so a stack
  // of them fans out sideways — a few pixels each, never far enough to read
  // as a different setting.
  const placed = useMemo(() => {
    const seen = new Map<string, number>()
    return set.points.map((p) => {
      const key = `${p.grind}:${p.rating}`
      const n = seen.get(key) ?? 0
      seen.set(key, n + 1)
      const nudge = n === 0 ? 0 : (n % 2 === 1 ? 1 : -1) * Math.ceil(n / 2) * 9
      return { ...p, nudge }
    })
  }, [set])

  const best = placed.find((p) => p.brew.id === set.bestId)!
  // On a brew's own page the second name goes to that brew rather than the
  // latest: "Latest" answers a question about the coffee, and the page is
  // asking about this one cup. A brew with no rating or no number in its
  // grind has no dot, and then the chart falls back to naming the latest.
  const mine = highlight ? placed.find((p) => p.brew.id === highlight) : undefined
  const latest = mine ?? placed.find((p) => p.brew.id === set.latestId)!
  const secondWord = mine ? 'This brew' : 'Latest'

  /*
   * One tap handler for the whole plot, choosing the nearest dot, rather than
   * a hit area on each. Hit areas big enough for a finger overlap as soon as
   * two brews are a click apart, and then the one drawn last wins whichever
   * was aimed at. Nearest-to-the-finger is what was meant. Past 28px it is a
   * tap on empty plot, which clears the selection.
   */
  const tap = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - box.left
    const py = e.clientY - box.top
    let nearest: { id: string; d: number } | null = null
    for (const p of placed) {
      const d = Math.hypot(x(p.grind) + p.nudge - px, y(p.rating) - py)
      if (d <= 28 && (!nearest || d < nearest.d)) nearest = { id: p.brew.id, d }
    }
    onSelect(nearest && nearest.id !== selected ? nearest.id : null)
  }

  // Labels sit beside their dot, never above or below it: the dots that
  // matter most are the high ones, and a 10 has a 9 a few pixels underneath
  // more often than not. When both labels would land on one line, the second
  // steps down a line rather than printing over the first.
  const bestLabel = labelAt(x(best.grind) + best.nudge, y(best.rating), width, 'Best')
  const latestLabel =
    latest.brew.id === best.brew.id
      ? null
      : labelAt(x(latest.grind) + latest.nudge, y(latest.rating), width, secondWord)
  if (
    latestLabel &&
    Math.abs(latestLabel.y - bestLabel.y) < 13 &&
    Math.abs(latestLabel.x - bestLabel.x) < secondWord.length * 6.5 + 9
  ) {
    latestLabel.y = bestLabel.y + 14
  }

  return (
    <div ref={ref} className="relative w-full">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Rating against grind setting, ${set.points.length} brews`}
          className="block cursor-pointer overflow-visible"
          onClick={tap}
        >
          {/* Recessive grid: ratings every two points, the axis in the hairline. */}
          {[2, 4, 6, 8, 10].map((r) => (
            <g key={r}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(r)}
                y2={y(r)}
                stroke="var(--hairline)"
                strokeWidth={1}
                strokeDasharray={r === 10 ? undefined : '2 4'}
              />
              <text
                x={PAD.left - 8}
                y={y(r)}
                dy="0.32em"
                textAnchor="end"
                className="tnum"
                fill="var(--faint)"
                fontSize={11}
              >
                {r}
              </text>
            </g>
          ))}
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={PAD.top + innerH}
            y2={PAD.top + innerH}
            stroke="var(--hairline)"
            strokeWidth={1}
          />
          {ticks.map((t) => (
            <text
              key={t}
              x={x(t)}
              y={PAD.top + innerH + 16}
              textAnchor="middle"
              className="tnum"
              fill="var(--faint)"
              fontSize={11}
            >
              {formatTick(t)}
            </text>
          ))}
          <text
            x={width - PAD.right}
            y={HEIGHT - 2}
            textAnchor="end"
            fill="var(--muted)"
            fontSize={11}
            letterSpacing="0.06em"
          >
            {`GRIND${set.unit ? ` · ${set.unit.toUpperCase()}` : ''}`}
          </text>

          {/* Oldest first, so the newest are drawn on top. */}
          {placed.map((p) => {
            const cx = x(p.grind) + p.nudge
            const cy = y(p.rating)
            // This brew's ring is drawn in ink, the same as a tapped dot:
            // both say "the one you are looking at".
            const isSelected = p.brew.id === selected || p.brew.id === highlight
            const colour = `var(--rating-${ratingBand(p.rating)})`
            return (
              <g key={p.brew.id} data-brew={p.brew.id}>
                {(isSelected || p.brew.id === set.bestId) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={9.5}
                    fill="none"
                    stroke={isSelected ? 'var(--ink)' : colour}
                    strokeWidth={1.5}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={5.5}
                  fill={colour}
                  fillOpacity={0.35 + 0.65 * p.age}
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              </g>
            )
          })}

          {[bestLabel, latestLabel].map(
            (label) =>
              label && (
                <text
                  key={label.text}
                  x={label.x}
                  y={label.y}
                  dy="0.32em"
                  textAnchor={label.anchor}
                  fill="var(--muted)"
                  fontSize={11}
                  fontWeight={500}
                  pointerEvents="none"
                >
                  {label.text}
                </text>
              ),
          )}
        </svg>
      )}
      {width === 0 && <div style={{ height: HEIGHT }} />}
    </div>
  )
}

/**
 * Where a word beside a dot goes: to its right, or to its left when the right
 * would run off the plot. About 6.5px a character at 11px, which puts
 * "Latest" at the 40 it always measured and leaves room for "This brew".
 */
function labelAt(x: number, y: number, width: number, text: string) {
  const right = x + 13 + text.length * 6.5 <= width - PAD.right + 8
  return {
    x: right ? x + 13 : x - 13,
    y,
    anchor: (right ? 'start' : 'end') as 'start' | 'end',
    text,
  }
}

/**
 * Three to five round numbers across the range. Whole steps only when every
 * setting is whole: a grinder that clicks has no 17.5.
 */
function grindTicks(lo: number, hi: number, whole: boolean): number[] {
  const raw = (hi - lo) / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const steps = [1, 2, 2.5, 5, 10]
    .map((m) => m * mag)
    .filter((st) => !whole || Number.isInteger(st))
  const step = steps.find((st) => st >= raw) ?? Math.max(1, Math.ceil(raw))
  const out: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Number(t.toFixed(6)))
  return out
}

function formatTick(t: number): string {
  return Number.isInteger(t) ? String(t) : t.toFixed(1)
}

/** The line under the plot: the tapped brew, or how to get one. */
function Caption({ set, selected }: { set: MethodSet; selected: string | null }) {
  const point = set.points.find((p) => p.brew.id === selected)

  if (!point) {
    return (
      <p className="mt-3 text-caption leading-relaxed text-muted">
        Tap a dot to see that brew.
        {set.unplaced > 0 &&
          ` ${set.unplaced} rated brew${set.unplaced === 1 ? ' has' : 's have'} a grind without a number, so ${set.unplaced === 1 ? 'it is' : 'they are'} not shown.`}
      </p>
    )
  }

  const { brew } = point
  return (
    <Link
      to={`/history/${brew.id}`}
      className="press mt-3 flex items-baseline justify-between gap-3 rounded-sm bg-raised px-3.5 py-2.5"
    >
      <span className="tnum min-w-0 truncate text-small text-ink">
        {/* Day and month only: with the year, the time is what got cut off. */}
        {brew.grind_setting} ·{' '}
        {new Date(brew.brewed_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
        {brew.actual_time_s !== null && (
          <span className="text-muted"> · {formatBrewTime(brew.actual_time_s, brew.method)}</span>
        )}
      </span>
      <span
        className="tnum shrink-0 text-small font-semibold"
        style={{ color: `var(--rating-ink-${ratingBand(point.rating)})` }}
      >
        {point.rating} · {ratingWord(point.rating)}
      </span>
    </Link>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * Where a dial-in chart will be, before there is one.
 *
 * Left out entirely, the chart was a feature nobody could find until the day
 * it appeared: a coffee with one brew looked exactly like a coffee the app
 * had nothing more to say about. So a coffee short of a chart shows the card
 * the chart will fill, out of focus, with a line over it saying what it is
 * waiting for.
 *
 * The dots behind the blur are made up and fixed — a rough arch peaking a
 * little right of centre, which is the shape a real one tends towards — and
 * never drawn from the user's own brews. One real dot, blurred, would look
 * like a rendering fault; an invented one blurred reads as "something goes
 * here". Hidden from assistive tech for the same reason: the only thing in
 * it worth reading is the sentence, and that is real text on top.
 *
 * A viewBox rather than the measured plot above, because none of it is meant
 * to be read at its real size; it only has to be the right shape at any
 * width. No motion: nothing here is changing, so nothing moves.
 */
export function DialInPlaceholder({
  shortfall,
  how,
}: {
  /** From `dialInShortfall`: how many more rated brews with a grind number. */
  shortfall: number
  /**
   * The end of "tastes best …" when the chart is one method's, such as "as a
   * pour-over" — so rating an espresso is not mistaken for progress on it.
   */
  how?: string
}) {
  // Worded, not a numeral: "Rate 1 more brew" reads as a form field.
  const more = shortfall <= 1 ? 'one more brew' : `${NUMBER_WORDS[shortfall] ?? shortfall} brews`
  return (
    <div className="relative overflow-hidden rounded-lg bg-surface shadow-sm">
      <svg
        viewBox="0 0 320 150"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="block h-[196px] w-full opacity-60 blur-[5px]"
      >
        {[20, 50, 80, 110].map((y) => (
          <line key={y} x1={16} x2={308} y1={y} y2={y} stroke="var(--hairline)" strokeWidth={1} />
        ))}
        {PLACEHOLDER_DOTS.map(([gx, r], i) => (
          <circle
            key={i}
            cx={gx}
            cy={130 - r * 11}
            r={6}
            fill={`var(--rating-${ratingBand(r)})`}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center px-8">
        <p className="max-w-[260px] text-center text-small leading-relaxed text-muted">
          <span className="font-semibold text-ink">Rate {more}</span>{' '}
          with a number for the grind, and this shows where this coffee tastes best{how ? ` ${how}` : ''}.
        </p>
      </div>
    </div>
  )
}

const NUMBER_WORDS: Record<number, string> = { 2: 'two', 3: 'three', 4: 'four' }

/** [x in the 320-wide box, rating] — an invented arch, never real brews. */
const PLACEHOLDER_DOTS: [number, number][] = [
  [40, 3],
  [74, 5],
  [102, 4],
  [130, 7],
  [158, 6],
  [184, 9],
  [208, 8],
  [236, 7],
  [264, 5],
  [290, 3],
]
