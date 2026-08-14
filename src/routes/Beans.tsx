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
        <Link to="/beans/new" aria-label="Add a bag" className="block p-2 text-accent">
          <IconPlus className="h-5 w-5" />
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
        <div className="grid grid-cols-2 gap-x-3.5 gap-y-6">
          {results.map((bag) => (
            <BagCard key={bag.id} bag={bag} url={urls.get(bag.photo_path ?? '') ?? null} />
          ))}
        </div>
      )}
    </Screen>
  )
}

function BagCard({ bag, url }: { bag: Bag; url: string | null }) {
  return (
    <Link to={`/beans/${bag.id}`} className="block">
      <div className="aspect-[4/5] w-full overflow-hidden rounded-sm border border-hairline bg-raised">
        {url ? (
          <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-faint">
            <IconBeans className="h-8 w-8" />
          </div>
        )}
      </div>
      <div className="mt-2.5">
        <div className="font-display text-[1.0625rem] leading-snug tracking-tight text-ink">
          {bag.name}
        </div>
        {bag.roaster && (
          <div className="mt-0.5 truncate text-[0.8125rem] text-muted">{bag.roaster}</div>
        )}
        <div className="tnum mt-0.5 text-[0.8125rem] text-faint">
          {formatOffRoast(bag.roast_date)}
        </div>
      </div>
    </Link>
  )
}
