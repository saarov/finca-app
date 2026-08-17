import { Link } from 'react-router-dom'
import { RatingDial } from './RatingDial'

import { IconCheck, IconChevron } from './Icons'
import { methodLabel } from '../lib/methods'
import { noteTint } from '../lib/tastingNotes'
import { formatDate, formatRatio, formatTimeOfDay } from '../lib/format'
import { formatBrewTime } from '../lib/methods'
import type { BrewWithBag } from '../lib/types'

const NOTES_SHOWN = 5

/** One line in the History feed or a coffee's brew list. */
export function BrewRow({
  brew,
  showCoffee = true,
  showDate = false,
  enterDelayMs,
  selecting = false,
  selected = false,
  onToggle,
}: {
  brew: BrewWithBag
  showCoffee?: boolean
  /** For lists not grouped by day, where the heading no longer says when. */
  showDate?: boolean
  /** Set to stagger this row in; omitted, the row simply exists. */
  enterDelayMs?: number
  /** While choosing brews to act on, the row picks instead of opening. */
  selecting?: boolean
  selected?: boolean
  onToggle?: () => void
}) {
  const subtitle = [
    showCoffee ? (brew.bag?.coffee?.name ?? 'No coffee') : null,
    brew.grind_setting ? `Grind ${brew.grind_setting}` : null,
    showDate ? formatDate(brew.brewed_at) : formatTimeOfDay(brew.brewed_at),
  ]
    .filter(Boolean)
    .join(' · ')

  const shell = `press-subtle flex w-full items-center gap-3 border-b border-hairline py-4 text-left last:border-b-0${
    enterDelayMs === undefined ? '' : ' rise'
  }`
  const style = enterDelayMs === undefined ? undefined : { animationDelay: `${enterDelayMs}ms` }

  const body = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[0.9375rem] text-ink">{methodLabel(brew.method)}</span>
          {brew.is_iced && (
            <span className="shrink-0 rounded-xs border border-water/40 bg-water-soft px-1.5 py-px text-[0.6875rem] tracking-wide text-water">
              Iced
            </span>
          )}
          <span className="tnum shrink-0 text-[0.8125rem] text-muted">
            {formatRatio(brew.dose_g ?? 0, brew.yield_g ?? 0)}
          </span>
          <span className="tnum shrink-0 text-[0.8125rem] text-faint">
            {brew.actual_time_s !== null ? formatBrewTime(brew.actual_time_s, brew.method) : '—'}
          </span>
        </div>
        <div className="mt-0.5 truncate text-[0.8125rem] text-faint">{subtitle}</div>

        {/* How a cup tasted is the reason to scan the log at all, so it
            belongs in the row rather than only behind a tap. Five, then a
            count: enough to recognise a brew, short enough to stay one line
            on a phone. */}
        {brew.tasting_notes.length > 0 && (
          <div className="mt-1 truncate text-[0.8125rem]">
            {brew.tasting_notes.slice(0, NOTES_SHOWN).map((note, i) => (
              <span key={note}>
                {i > 0 && <span className="text-hairline"> · </span>}
                <span style={{ color: noteTint(note) }}>{note}</span>
              </span>
            ))}
            {brew.tasting_notes.length > NOTES_SHOWN && (
              <span className="text-faint"> +{brew.tasting_notes.length - NOTES_SHOWN}</span>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {brew.rating !== null && <RatingDial value={brew.rating} size="sm" />}
        {selecting ? (
          <span
            aria-hidden="true"
            className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border transition-colors ${
              selected ? 'border-accent bg-accent text-white' : 'border-hairline'
            }`}
          >
            {selected && <IconCheck className="h-3.5 w-3.5" strokeWidth={3} />}
          </span>
        ) : (
          <IconChevron className="h-4 w-4 text-faint" />
        )}
      </div>
    </>
  )

  if (!selecting) {
    return (
      <Link to={`/history/${brew.id}`} style={style} className={shell}>
        {body}
      </Link>
    )
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      style={style}
      className={shell}
    >
      {body}
    </button>
  )
}
