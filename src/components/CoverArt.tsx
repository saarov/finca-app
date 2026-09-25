import { huesInText, type NoteHue } from '../lib/tastingNotes'
import type { Coffee } from '../lib/types'

/**
 * A cover for a coffee that has no photograph.
 *
 * The placeholder this replaces was a beans icon on a beige tile, and on a
 * shelf where half the coffees have no photo that made half the grid the
 * same blank card: nothing to tell one from another but the caption under
 * it. A coffee with no picture still has a name, a roaster and — usually —
 * the roaster's own tasting notes, and those are enough to draw a label from.
 *
 * It is drawn the way specialty bags are: the name set large, the roaster
 * small at the head, and a band of colour at the foot. The band is the
 * coffee's tasting notes in the same colours the brew journal already uses
 * for them — so a cover striped gold and crimson says "mango, berry" before
 * the words are read, and says it in a vocabulary the app has already taught.
 * The ground takes a wash of the first colour so the tiles differ at a
 * glance even across the room.
 *
 * Notes that name no known colour fall back to the roast level, and a coffee
 * with neither gets a hue picked from its name. Picked, not random: the same
 * coffee has to wear the same cover on every screen and every launch.
 *
 * Sized in container units, so one component is right at the width of a
 * grid tile, the detail page's hero and anything in between. `thumb` drops
 * the words for the 48px square in the coffee picker, where they could not be
 * read anyway and the name is printed beside it.
 */
export function CoverArt({
  coffee,
  thumb = false,
  className = '',
}: {
  coffee: Pick<Coffee, 'name' | 'roaster' | 'region' | 'process' | 'roast_level' | 'notes'>
  thumb?: boolean
  className?: string
}) {
  const hues = coverHues(coffee)
  const lead = `var(--note-${hues[0]})`
  const origin = [coffee.region, coffee.process].filter(Boolean).join(' · ')

  return (
    // Spans throughout, not divs: the thumbnail sits inside a <button>, which
    // may only hold phrasing content.
    <span
      aria-hidden="true"
      className={`@container flex h-full w-full flex-col ${className}`}
      // A wash of the lead colour over the card surface. `oklab` so the mix
      // stays the colour it started as instead of greying on the way.
      style={{ backgroundColor: `color-mix(in oklab, ${lead} 14%, var(--surface))` }}
    >
      {!thumb && (
        <span className="flex min-h-0 flex-1 flex-col p-[8cqw]">
          {coffee.roaster && (
            <span
              className="truncate font-medium uppercase"
              style={{
                // Half way back to the ink, for the same reason the note
                // chips do it: 10px caps on a wash of their own colour give
                // away the contrast the hue was chosen for.
                color: `color-mix(in oklab, ${lead} 55%, var(--ink))`,
                fontSize: 'clamp(0.5625rem, 6.2cqw, 0.8125rem)',
                letterSpacing: '0.1em',
              }}
            >
              {coffee.roaster}
            </span>
          )}
          <span className="mt-auto" />
          <span
            className="font-display leading-[1.02] tracking-tight text-ink [text-wrap:balance] line-clamp-3"
            style={{ fontSize: 'clamp(1rem, 12cqw, 2.25rem)' }}
          >
            {coffee.name}
          </span>
          {origin && (
            <span
              className="mt-[2.5cqw] truncate text-muted"
              style={{ fontSize: 'clamp(0.625rem, 6.2cqw, 0.9375rem)' }}
            >
              {origin}
            </span>
          )}
        </span>
      )}

      {/* The band. Full-strength hues, split by a hairline of the ground
          rather than butted together, so four stripes read as four notes
          and not as one gradient. */}
      <span className={`flex shrink-0 gap-[2px] ${thumb ? 'h-full' : 'h-[13%]'}`}>
        {hues.map((hue) => (
          <span key={hue} className="flex-1" style={{ backgroundColor: `var(--note-${hue})` }} />
        ))}
      </span>
    </span>
  )
}

/** Roast level, for a coffee whose notes name no colour at all. */
const ROAST_HUE: [RegExp, NoteHue][] = [
  [/dark|espresso|french|italian/i, 'cocoa'],
  [/medium|omni|city/i, 'caramel'],
  [/light|filter|nordic|cinnamon/i, 'amber'],
]

/**
 * The last resort, and the widest spread of the sixteen that still looks like
 * coffee: warm fruit, flowers, leaf, the browns. Slate and moss are left out;
 * a grey cover reads as a coffee that failed to load.
 */
const FALLBACK: NoteHue[] = ['amber', 'rose', 'caramel', 'leaf', 'plum', 'ember', 'gold', 'wine']

export function coverHues(
  coffee: Pick<Coffee, 'name' | 'roast_level' | 'notes'>,
): [NoteHue, ...NoteHue[]] {
  const named = huesInText(coffee.notes)
  if (named.length > 0) return named as [NoteHue, ...NoteHue[]]
  const roast = ROAST_HUE.find(([pattern]) => pattern.test(coffee.roast_level ?? ''))
  if (roast) return [roast[1]]
  // A small string hash, so "Kenya Kiambu" is the same colour everywhere.
  let h = 0
  for (const ch of coffee.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return [FALLBACK[h % FALLBACK.length]]
}
