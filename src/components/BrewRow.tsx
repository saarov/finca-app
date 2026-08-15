import { Link } from 'react-router-dom'
import { RatingDial } from './RatingDial'

import { IconChevron } from './Icons'
import { methodLabel } from '../lib/methods'
import { formatDate, formatElapsed, formatRatio, formatTimeOfDay } from '../lib/format'
import type { BrewWithBag } from '../lib/types'

/** One line in the History feed or a bag's brew list. */
export function BrewRow({
  brew,
  showCoffee = true,
  showDate = false,
}: {
  brew: BrewWithBag
  showCoffee?: boolean
  /** For lists not grouped by day, where the heading no longer says when. */
  showDate?: boolean
}) {
  const subtitle = [
    showCoffee ? (brew.bag?.coffee?.name ?? 'No coffee') : null,
    brew.grind_setting ? `Grind ${brew.grind_setting}` : null,
    showDate ? formatDate(brew.brewed_at) : formatTimeOfDay(brew.brewed_at),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Link
      to={`/history/${brew.id}`}
      className="press-subtle flex items-center gap-3 border-b border-hairline py-4 last:border-b-0"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-[0.9375rem] text-ink">{methodLabel(brew.method)}</span>
          {brew.is_iced && (
            <span className="shrink-0 rounded-xs border border-hairline px-1.5 py-px text-[0.6875rem] tracking-wide text-muted">
              Iced
            </span>
          )}
          <span className="tnum shrink-0 text-[0.8125rem] text-muted">
            {formatRatio(brew.dose_g ?? 0, brew.yield_g ?? 0)}
          </span>
          <span className="tnum shrink-0 text-[0.8125rem] text-faint">
            {brew.actual_time_s !== null ? formatElapsed(brew.actual_time_s * 1000) : '—'}
          </span>
        </div>
        <div className="mt-0.5 truncate text-[0.8125rem] text-faint">{subtitle}</div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {brew.rating !== null && <RatingDial value={brew.rating} size="sm" />}
        <IconChevron className="h-4 w-4 text-faint" />
      </div>
    </Link>
  )
}
