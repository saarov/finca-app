import { IconTrophy } from './Icons'

/**
 * What a champion's recipe won, and when: "World Brewers Cup 2025".
 *
 * The year is in the award's own text (`library_recipes.award`), so it is
 * only set apart here, not stored twice. The trophy says "won", and the word
 * is there for a screen reader, which cannot see it.
 */
export function AwardBadge({ award, className = '' }: { award: string; className?: string }) {
  const [, title, year] = /^(.*?)\s*(\d{4})?$/.exec(award) ?? [null, award, undefined]
  return (
    <p
      className={`inline-flex items-center gap-1.5 rounded-full border border-award/45 bg-ground/70 py-1 pl-2.5 pr-3 text-caption font-medium text-award ${className}`}
    >
      <IconTrophy className="h-4 w-4 shrink-0" strokeWidth={1.8} />
      <span>
        <span className="sr-only">Won: </span>
        {title} {year && <span className="tnum font-semibold">{year}</span>}
      </span>
    </p>
  )
}
