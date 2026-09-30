import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { BagGridSkeleton, Button, EmptyState, ErrorNote, Photo, TextInput } from '../components/ui'
import { useFirstPaint } from '../lib/firstPaint'
import { IconBeans, IconClose, IconPlus, IconSearch } from '../components/Icons'
import { CoverArt } from '../components/CoverArt'
import { listCoffees } from '../lib/db'
import { useAsync } from '../lib/useAsync'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { formatOffRoastShort } from '../lib/format'
import { newestBag, type CoffeeWithBags } from '../lib/types'

/**
 * The bean collection — every bag ever logged, newest roast first. Bags are
 * not tracked as open or finished: this is a record of what has been drunk,
 * not an inventory of what is on the shelf.
 */
/** Every field worth matching a typed query against. */
function haystack(coffee: CoffeeWithBags): string {
  return [coffee.name, coffee.roaster, coffee.region, coffee.process, coffee.variety, coffee.roast_level, coffee.notes]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}

export function Beans() {
  const { data: coffees, loading, error } = useAsync(listCoffees)
  const [query, setQuery] = useState('')

  // Every term has to match somewhere, in any order, so "guji washed" finds
  // the bag regardless of which field holds which word.
  const results = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
    if (terms.length === 0) return coffees ?? []
    return (coffees ?? []).filter((coffee) => {
      const text = haystack(coffee)
      return terms.every((term) => text.includes(term))
    })
  }, [coffees, query])

  const { urls, settled } = usePhotoUrls(results.map((coffee) => coffee.photo_path))

  // The grid introduces itself once per session, not on every tab switch.
  const staggering = useFirstPaint('beans', !loading)
  const searching = query.trim().length > 0

  return (
    <Screen
      title="Beans"
      subtitle={
        coffees
          ? searching
            ? `${results.length} of ${coffees.length}`
            : `${coffees.length} coffee${coffees.length === 1 ? '' : 's'}`
          : undefined
      }
      action={
        <Link
          to="/beans/new"
          aria-label="Add a coffee"
          className="press flex h-11 w-11 items-center justify-center rounded-full bg-accent-fill text-on-accent shadow-sm"
        >
          <IconPlus className="h-5 w-5" strokeWidth={2} />
        </Link>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && <BagGridSkeleton />}

      {coffees && coffees.length > 0 && (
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

      {coffees && coffees.length === 0 && (
        <EmptyState
          icon={<IconBeans className="h-10 w-10" strokeWidth={1.25} />}
          title="No coffee yet"
          body="Add the coffee on your counter. Roaster, origin, process — entered once, however many bags of it you buy."
          action={
            <Link to="/beans/new">
              <Button variant="primary">Add a coffee</Button>
            </Link>
          }
        />
      )}

      {coffees && coffees.length > 0 && results.length === 0 && (
        <EmptyState title="Nothing matches" body={`No coffee here mentions “${query.trim()}”.`} />
      )}

      {results.length > 0 && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-7">
          {results.map((coffee, index) => (
            <CoffeeCard
              key={coffee.id}
              coffee={coffee}
              index={staggering ? index : null}
              url={urls.get(coffee.photo_path ?? '') ?? null}
              path={coffee.photo_path}
              settled={settled}
            />
          ))}
        </div>
      )}
    </Screen>
  )
}

function CoffeeCard({
  coffee,
  url,
  path,
  settled,
  index,
}: {
  coffee: CoffeeWithBags
  url: string | null
  path: string | null
  /** Whether signing has finished, so a missing `url` means no photo rather than not yet. */
  settled: boolean
  /** Position in the cascade, or null once the grid has already introduced itself. */
  index: number | null
}) {
  const fresh = newestBag(coffee.bags ?? [])
  const bagCount = coffee.bags?.length ?? 0

  // Set when the photo itself would not load, even after a re-sign. Reset
  // with the path, so a coffee given a new photo gets a fresh chance.
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [path])

  /**
   * Whether this card is a photographed bag — decided by the coffee having a
   * photo, not by its URL having arrived yet.
   *
   * It used to be `url ? <Photo> : <CoverArt>`, and the URL comes back from
   * an async signing pass, so for the render or two before it landed every
   * photographed bag drew its generated cover and then swapped to the photo:
   * a flash of the wrong picture on every visit to the tab. Now a coffee with
   * a photo gets the plain raised tile while the photo is on its way, and the
   * photo fades in over it. The generated cover is for coffees with no photo,
   * and for the rare one whose photo could not be signed or would not load —
   * at which point it is, honestly, a bag without a picture.
   */
  const photographed = Boolean(path) && !failed && (url !== null || !settled)

  return (
    <Link
      to={`/beans/${coffee.id}`}
      className={`press block${index === null ? '' : ' rise'}`}
      // Staggered, but capped: past a handful the delay stops reading as
      // choreography and starts reading as the app being slow.
      style={index === null ? undefined : { animationDelay: `${Math.min(index, 7) * 45}ms` }}
    >
      <div className="aspect-[4/5] w-full overflow-hidden rounded-lg bg-raised shadow-sm">
        {photographed ? (
          url && (
            <Photo
              src={url}
              path={path}
              onFail={() => setFailed(true)}
              className="h-full w-full object-cover"
            />
          )
        ) : (
          <CoverArt coffee={coffee} />
        )}
      </div>
      <div className="mt-3 px-0.5">
        {/* A drawn cover already carries the name, set large, and the
            roaster above it — printing both again underneath said everything
            twice. A photographed bag says neither in a form the app can rely
            on, so it keeps its caption. */}
        {photographed && (
          <div className="font-display text-lead leading-snug tracking-tight text-ink">
            {coffee.name}
          </div>
        )}
        {/* Roaster and the freshest bag on one line: two stacked greys made
            the cards different heights, which broke the grid's rhythm. */}
        <div className={`tnum truncate text-caption text-muted ${photographed ? 'mt-1' : ''}`}>
          {[
            photographed ? coffee.roaster : null,
            bagCount === 0 ? 'No bags yet' : formatOffRoastShort(fresh?.roast_date),
            bagCount > 1 ? `${bagCount} bags` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
    </Link>
  )
}
