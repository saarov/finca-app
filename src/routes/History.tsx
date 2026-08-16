import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, Chip, EmptyState, ErrorNote, Label, ListSkeleton } from '../components/ui'
import { useFirstPaint } from '../lib/firstPaint'
import { BrewRow } from '../components/BrewRow'
import { IconFilter } from '../components/Icons'
import { listBrews, listCoffees } from '../lib/db'
import { useAsync } from '../lib/useAsync'
import { METHOD_LIST } from '../lib/methods'
import { formatDayHeading } from '../lib/format'
import type { BrewWithBag } from '../lib/types'

export function History() {
  const { data: brews, loading, error } = useAsync(listBrews)
  const { data: coffees } = useAsync(listCoffees)

  const [method, setMethod] = useState<string | null>(null)
  const [coffeeId, setCoffeeId] = useState<string | null>(null)
  const [icedOnly, setIcedOnly] = useState(false)
  const [sort, setSort] = useState<'recent' | 'rating'>('recent')
  const [showFilters, setShowFilters] = useState(false)

  const filtered = useMemo(() => {
    return (brews ?? []).filter(
      (brew) =>
        (!method || brew.method === method) &&
        (!coffeeId || brew.bag?.coffee?.id === coffeeId) &&
        (!icedOnly || brew.is_iced),
    )
  }, [brews, method, coffeeId, icedOnly])

  // Unrated brews sink to the bottom rather than sorting as zero: not having
  // judged a cup is not the same as having thought it poor. Ties break on
  // recency, so the newest of several tens comes first.
  const ordered = useMemo(() => {
    if (sort === 'recent') return filtered
    return [...filtered].sort((a, b) => {
      const ratingA = a.rating ?? -1
      const ratingB = b.rating ?? -1
      if (ratingA !== ratingB) return ratingB - ratingA
      return Date.parse(b.brewed_at) - Date.parse(a.brewed_at)
    })
  }, [filtered, sort])

  const days = useMemo(() => groupByDay(ordered), [ordered])
  const filtering = method !== null || coffeeId !== null || icedOnly

  // Rows cascade once, on the first arrival of this session. Re-running it on
  // every visit to the tab would make the user wait to read their own history.
  const staggering = useFirstPaint('history', !loading)

  /** Capped: past a handful the delay stops reading as choreography. */
  const enterDelay = (i: number) => (staggering ? Math.min(i, 7) * 30 : undefined)

  // Day groups are separate lists, so the index has to carry across them or
  // every heading would restart the cascade from zero.
  const rowsBefore = useMemo(() => {
    let running = 0
    return days.map(([, rows]) => {
      const start = running
      running += rows.length
      return start
    })
  }, [days])

  return (
    <Screen
      title="History"
      subtitle={
        brews
          ? `${filtered.length} brew${filtered.length === 1 ? '' : 's'}${
              sort === 'rating' ? ' · highest rated' : ''
            }`
          : undefined
      }
      action={
        <button
          type="button"
          aria-label="Filter"
          onClick={() => setShowFilters((v) => !v)}
          className={`block p-2 ${filtering || sort !== 'recent' ? 'text-accent' : 'text-muted'}`}
        >
          <IconFilter className="h-5 w-5" />
        </button>
      }
    >
      {showFilters && (
        <div className="mb-7 space-y-4 border-b border-hairline pb-6">
          <div>
            <Label>Sort by</Label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip size="sm" selected={sort === 'recent'} onClick={() => setSort('recent')}>
                Most recent
              </Chip>
              <Chip size="sm" selected={sort === 'rating'} onClick={() => setSort('rating')}>
                Highest rated
              </Chip>
            </div>
          </div>

          <div>
            <Label>Method</Label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {METHOD_LIST.map((m) => (
                <Chip
                  key={m.id}
                  size="sm"
                  selected={method === m.id}
                  onClick={() => setMethod(method === m.id ? null : m.id)}
                >
                  {m.label}
                </Chip>
              ))}
              <Chip size="sm" selected={icedOnly} onClick={() => setIcedOnly((v) => !v)}>
                Iced
              </Chip>
            </div>
          </div>

          {coffees && coffees.length > 0 && (
            <div>
              <Label>Coffee</Label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {coffees.map((coffee) => (
                  <Chip
                    key={coffee.id}
                    size="sm"
                    selected={coffeeId === coffee.id}
                    onClick={() => setCoffeeId(coffeeId === coffee.id ? null : coffee.id)}
                  >
                    {coffee.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          {(filtering || sort !== 'recent') && (
            <button
              type="button"
              className="text-[0.8125rem] text-accent"
              onClick={() => {
                setMethod(null)
                setCoffeeId(null)
                setIcedOnly(false)
                setSort('recent')
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && <ListSkeleton />}

      {brews && filtered.length === 0 && (
        <EmptyState
          title={filtering ? 'Nothing matches' : 'No brews logged yet'}
          body={
            filtering
              ? 'Try clearing the filters.'
              : 'Pull a shot or run a pour-over and it will show up here.'
          }
          action={
            filtering ? undefined : (
              <Link to="/">
                <Button variant="primary">Start a brew</Button>
              </Link>
            )
          }
        />
      )}

      {sort === 'rating'
        ? (
            <div className="overflow-hidden rounded-lg bg-surface px-4 shadow-sm">
              {ordered.map((brew, i) => (
                <BrewRow key={brew.id} brew={brew} showDate enterDelayMs={enterDelay(i)} />
              ))}
            </div>
          )
        : days.map(([heading, rows], group) => (
            <section key={heading} className="mb-7">
              <div className="mb-2 px-1">
                <Label>{heading}</Label>
              </div>
              <div className="overflow-hidden rounded-lg bg-surface px-4 shadow-sm">
                {rows.map((brew, i) => (
                  <BrewRow key={brew.id} brew={brew} enterDelayMs={enterDelay(rowsBefore[group] + i)} />
                ))}
              </div>
            </section>
          ))}
    </Screen>
  )
}

/** Preserves the incoming reverse-chronological order within each day. */
function groupByDay(brews: BrewWithBag[]): [string, BrewWithBag[]][] {
  const groups: [string, BrewWithBag[]][] = []
  for (const brew of brews) {
    const heading = formatDayHeading(brew.brewed_at)
    const last = groups[groups.length - 1]
    if (last && last[0] === heading) last[1].push(brew)
    else groups.push([heading, [brew]])
  }
  return groups
}
