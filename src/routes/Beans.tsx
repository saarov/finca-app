import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, EmptyState, ErrorNote, Loading, TextInput } from '../components/ui'
import { IconBeans, IconClose, IconPlus, IconSearch } from '../components/Icons'
import { listBags } from '../lib/db'
import { useAsync } from '../lib/useAsync'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { formatOffRoast } from '../lib/format'
import type { Bag } from '../lib/types'

/**
 * The bean collection — every bag ever logged, newest roast first. Bags are
 * not tracked as open or finished: this is a record of what has been drunk,
 * not an inventory of what is on the shelf.
 */
/** Every field worth matching a typed query against. */
function haystack(bag: Bag): string {
  return [bag.name, bag.roaster, bag.region, bag.process, bag.variety, bag.roast_level, bag.notes]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export function Beans() {
  const { data: bags, loading, error } = useAsync(listBags)
  const [query, setQuery] = useState('')

  // Every term has to match somewhere, in any order, so "guji washed" finds
  // the bag regardless of which field holds which word.
  const results = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
    if (terms.length === 0) return bags ?? []
    return (bags ?? []).filter((bag) => {
      const text = haystack(bag)
      return terms.every((term) => text.includes(term))
    })
  }, [bags, query])

  const urls = usePhotoUrls(results.map((bag) => bag.photo_path))
  const searching = query.trim().length > 0

  return (
    <Screen
      title="Beans"
      subtitle={
        bags
          ? searching
            ? `${results.length} of ${bags.length}`
            : `${bags.length} coffee${bags.length === 1 ? '' : 's'}`
          : undefined
      }
      action={
        <Link
          to="/beans/new"
          aria-label="Add a bag"
          className="press flex h-10 w-10 items-center justify-center rounded-full bg-accent text-white shadow-sm"
        >
          <IconPlus className="h-5 w-5" strokeWidth={2} />
        </Link>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && <Loading label="Loading beans" />}

      {bags && bags.length > 0 && (
        <div className="relative mb-6">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint">
            <IconSearch className="h-4 w-4" />
          </span>
          <TextInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Roaster, origin, process"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="pl-9"
          />
          {searching && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-faint active:opacity-50"
            >
              <IconClose className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {bags && bags.length === 0 && (
        <EmptyState
          title="No coffee yet"
          body="Add the bag on your counter. Roast date, roaster, process — enough to tell one from another later."
          action={
            <Link to="/beans/new">
              <Button variant="primary">Add a bag</Button>
            </Link>
          }
        />
      )}

      {bags && bags.length > 0 && results.length === 0 && (
        <EmptyState title="Nothing matches" body={`No coffee here mentions “${query.trim()}”.`} />
      )}

      {results.length > 0 && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-7">
          {results.map((bag, index) => (
            <BagCard
              key={bag.id}
              bag={bag}
              index={index}
              url={urls.get(bag.photo_path ?? '') ?? null}
            />
          ))}
        </div>
      )}
    </Screen>
  )
}

function BagCard({ bag, url, index }: { bag: Bag; url: string | null; index: number }) {
  return (
    <Link
      to={`/beans/${bag.id}`}
      className="press rise block"
      // Staggered, but capped: past a handful the delay stops reading as
      // choreography and starts reading as the app being slow.
      style={{ animationDelay: `${Math.min(index, 7) * 45}ms` }}
    >
      <div className="aspect-[4/5] w-full overflow-hidden rounded-lg bg-raised shadow-sm">
        {url ? (
          <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-faint">
            <IconBeans className="h-9 w-9" />
          </div>
        )}
      </div>
      <div className="mt-3 px-0.5">
        <div className="font-display text-[1.0625rem] leading-snug tracking-tight text-ink">
          {bag.name}
        </div>
        {/* Roaster and age on one line: two stacked greys made the cards
            different heights, which broke the grid's rhythm. */}
        <div className="tnum mt-1 truncate text-[0.8125rem] text-muted">
          {[bag.roaster, formatOffRoast(bag.roast_date)].filter(Boolean).join(' · ')}
        </div>
      </div>
    </Link>
  )
}
