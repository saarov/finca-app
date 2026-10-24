import { Link } from 'react-router-dom'
import { RatingScore } from './Rating'

import { IconCheck, IconChevron, IconSuggest } from './Icons'
import { Photo } from './ui'
import { methodLabel } from '../lib/methods'
import { NOTE_CHIP_CLASS_SM, noteChipColours } from '../lib/tastingNotes'
import { formatDate, formatTimeOfDay } from '../lib/format'
import { formatBrewRatio, formatBrewTime } from '../lib/methods'
import type { BrewWithBag } from '../lib/types'

const NOTES_SHOWN = 4

/** One line in the History feed or a coffee's brew list. */
export function BrewRow({
  brew,
  showCoffee = true,
  showDate = false,
  enterDelayMs,
  selecting = false,
  selected = false,
  fresh = false,
  photo = null,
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
  /** The brew just saved: greeted once with a fading wash. See `fresh-row`. */
  fresh?: boolean
  /**
   * The signed URL of the brew's photo, once the list has one. Signed by the
   * list for all its rows in one request, not by each row for itself.
   */
  photo?: string | null
  onToggle?: () => void
}) {
  const subtitle = [
    showCoffee ? (brew.bag?.coffee?.name ?? 'No coffee') : null,
    brew.grind_setting ? `Grind ${brew.grind_setting}` : null,
    showDate ? formatDate(brew.brewed_at) : formatTimeOfDay(brew.brewed_at),
  ]
    .filter(Boolean)
    .join(' · ')

  // Top-aligned, not centred. A row with two lines of note chips is twice the
  // height of one without, and centring left the score floating in the gap
  // between the chip rows rather than beside the brew it scores.
  // A fresh row skips the cascade: it is the newest, so it would rise first
  // anyway, and one element can only run one animation from a class.
  const shell = `press-subtle flex w-full items-start gap-3 border-b border-hairline py-4 text-left last:border-b-0${
    fresh ? ' fresh-row -mx-3 rounded-sm px-3' : enterDelayMs === undefined ? '' : ' rise'
  }`
  const style = enterDelayMs === undefined ? undefined : { animationDelay: `${enterDelayMs}ms` }

  const body = (
    <>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-body text-ink">{methodLabel(brew.method)}</span>
          {brew.is_iced && (
            <span className="shrink-0 rounded-xs border border-water/40 bg-water-soft px-1.5 py-px text-micro tracking-wide text-water">
              Iced
            </span>
          )}
          {/* Beside Iced and worn the same way, since both say how the brew
              was made rather than how it went. In the accent and with the
              suggester's own sparkle, so it reads as the "Suggest a recipe"
              tile's doing. The recipe's name is on the brew's page; here it
              would push the ratio and the time off a narrow row. Below 360
              wide, beside Iced, even the word cut "Pour-over" to "Po…", so
              there it is the sparkle alone, still read out in full. */}
          {brew.suggested_name && (
            <span
              className="flex shrink-0 items-center gap-0.5 rounded-xs border border-accent/40 bg-accent-soft px-1.5 py-px text-micro tracking-wide text-accent"
              title={`Claude’s “${brew.suggested_name}”`}
            >
              <IconSuggest className="h-3 w-3" strokeWidth={1.8} aria-hidden="true" />
              <span className="max-[359px]:sr-only">Suggested</span>
            </span>
          )}
          <span className="tnum shrink-0 text-caption text-muted">
            {formatBrewRatio(brew)}
          </span>
          <span className="tnum shrink-0 text-caption text-muted">
            {brew.actual_time_s !== null ? formatBrewTime(brew.actual_time_s, brew.method) : '—'}
          </span>
        </div>
        <div className="mt-0.5 truncate text-caption text-muted">{subtitle}</div>

        {/* How a cup tasted is the reason to scan the log at all, so it
            belongs in the row rather than only behind a tap — and as the same
            filled chips it wears everywhere else, so a colour learned while
            logging a brew is the colour you scan for later.

            Four, then a count. It was five as plain tinted words on one
            truncated line; chips are wider than the words they hold, and a
            fifth pushed the row to a third line often enough to make the list
            ragged. */}
        {brew.tasting_notes.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {brew.tasting_notes.slice(0, NOTES_SHOWN).map((note) => (
              <span
                key={note}
                className={NOTE_CHIP_CLASS_SM}
                style={noteChipColours(note, false)}
              >
                {note}
              </span>
            ))}
            {brew.tasting_notes.length > NOTES_SHOWN && (
              <span className="tnum text-micro text-muted">
                +{brew.tasting_notes.length - NOTES_SHOWN}
              </span>
            )}
          </div>
        )}
      </div>

      {/* The brew's own photo, where it has one: the cup, the bed, the view
          it was drunk with, which says more about which brew this was than
          the ratio beside it.

          On the right, before the score, rather than leading the row. Only
          some brews have a photo, and a thumbnail at the start of those rows
          alone would stagger where each row's text begins; here the text
          keeps one left edge and the scores keep their one column.

          The tile is drawn as soon as the row knows there is a photo, before
          its URL is signed, so the row does not widen under the reader when
          the picture arrives. */}
      {brew.photo_path && (
        <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xs bg-raised shadow-xs">
          {photo && <Photo src={photo} path={brew.photo_path} className="h-full w-full object-cover" />}
        </span>
      )}

      <div className="flex shrink-0 items-center gap-2.5 pt-px">
        {/* A row with a photo keeps the score's width even when unrated, so
            its thumbnail lines up with the ones on rated rows instead of
            sliding right into the empty space. 55px is the score exactly: a
            32px bar, a 6px gap and a 1.3em numeral at 13px. */}
        {brew.photo_path ? (
          <span className="flex w-[55px] justify-end">
            {brew.rating !== null && <RatingScore value={brew.rating} />}
          </span>
        ) : (
          brew.rating !== null && <RatingScore value={brew.rating} />
        )}
        {selecting ? (
          <span
            aria-hidden="true"
            className={`flex h-[22px] w-[22px] items-center justify-center rounded-full border transition-colors ${
              selected ? 'border-accent-fill bg-accent-fill text-on-accent' : 'border-hairline'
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
