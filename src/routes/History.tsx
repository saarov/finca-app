import { useMemo, useState } from 'react'
import { takeFresh } from '../lib/freshBrew'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, Chip, EmptyState, ErrorNote, Label, ListSkeleton } from '../components/ui'
import { useFirstPaint } from '../lib/firstPaint'
import { BrewRow } from '../components/BrewRow'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { IconBrew, IconFilter } from '../components/Icons'
import { deleteBrews, listBrews, listCoffees } from '../lib/db'
import { useAsync } from '../lib/useAsync'
import { METHOD_LIST } from '../lib/methods'
import { formatDayHeading } from '../lib/format'
import type { BrewWithBag } from '../lib/types'

export function History() {
  const { data: brews, loading, error, reload } = useAsync(listBrews)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { data: coffees } = useAsync(listCoffees)

  const [method, setMethod] = useState<string | null>(null)
  const [coffeeId, setCoffeeId] = useState<string | null>(null)
  const [icedOnly, setIcedOnly] = useState(false)
  const [sort, setSort] = useState<'recent' | 'rating'>('recent')
  const [showFilters, setShowFilters] = useState(false)
  // Read once, on arrival: the wash plays the first time the list is seen
  // after a save and never again.
  const [freshId] = useState(takeFresh)

  const filtered = useMemo(() => {
    return (brews ?? []).filter(
      (brew) =>
        (!method || brew.method === method) &&
        (!coffeeId || brew.bag?.coffee?.id === coffeeId) &&
        (!icedOnly || brew.is_iced),
    )
  }, [brews, method, coffeeId, icedOnly])

  // Every photo the list is showing, signed in one round trip — and answered
  // from the phone's own cache first, so a list seen before shows its
  // pictures on the first frame. Brews without one are skipped.
  const { urls: photos } = usePhotoUrls(filtered.map((brew) => brew.photo_path))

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

  const leaveSelection = () => {
    setSelecting(false)
    setPicked(new Set())
    setConfirming(false)
    setDeleteError(null)
  }

  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      // Backing out of the last one drops the confirmation with it: there is
      // nothing left to confirm.
      if (next.size === 0) setConfirming(false)
      return next
    })

  // Only what is on screen. Selecting rows hidden behind a filter would delete
  // brews the user cannot see.
  const allShown = filtered.map((brew) => brew.id)
  const everyShownPicked = allShown.length > 0 && allShown.every((id) => picked.has(id))

  const removePicked = async () => {
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteBrews([...picked])
      leaveSelection()
      reload()
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete those brews.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Screen
      title={selecting ? `${picked.size} selected` : 'History'}
      subtitle={
        selecting
          ? 'Tap brews to choose them'
          : brews
            ? `${filtered.length} brew${filtered.length === 1 ? '' : 's'}${
                sort === 'rating' ? ' · highest rated' : ''
              }`
            : undefined
      }
      action={
        selecting ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setPicked(everyShownPicked ? new Set() : new Set(allShown))
              }
              className="press-subtle rounded-full px-2.5 py-2 text-small text-accent"
            >
              {everyShownPicked ? 'None' : 'All'}
            </button>
            <button
              type="button"
              onClick={leaveSelection}
              className="press-subtle rounded-full px-2.5 py-2 text-small text-muted"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-0.5">
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() => setSelecting(true)}
                className="press-subtle min-h-11 rounded-full px-3 py-2.5 text-small text-muted"
              >
                Select
              </button>
            )}
            <button
              type="button"
              aria-label="Filter"
              onClick={() => setShowFilters((v) => !v)}
              className={`-m-0.5 block p-3 ${filtering || sort !== 'recent' ? 'text-accent' : 'text-muted'}`}
            >
              <IconFilter className="h-5 w-5" />
            </button>
          </div>
        )
      }
    >
      {showFilters && (
        <div className="mb-7 space-y-4 border-b border-hairline pb-6">
          <div>
            <Label>Sort by</Label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Chip size="sm" choice selected={sort === 'recent'} onClick={() => setSort('recent')}>
                Most recent
              </Chip>
              <Chip size="sm" choice selected={sort === 'rating'} onClick={() => setSort('rating')}>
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
              className="text-caption text-accent"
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
          icon={filtering ? undefined : <IconBrew className="h-10 w-10" strokeWidth={1.25} />}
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
            <div>
              {ordered.map((brew, i) => (
                <BrewRow
                  key={brew.id}
                  brew={brew}
                  showDate
                  fresh={brew.id === freshId}
                  photo={photos.get(brew.photo_path ?? '') ?? null}
                  enterDelayMs={enterDelay(i)}
                  selecting={selecting}
                  selected={picked.has(brew.id)}
                  onToggle={() => toggle(brew.id)}
                />
              ))}
            </div>
          )
        : days.map(([heading, rows], group) => (
            /*
              A journal, not a settings list. Each day used to be a white card
              under an uppercase label, which made History the same shape as
              Settings and a brew's stats — every screen one stack of boxes.
              The rows sit on the page now, between hairlines, under a heading
              that reads like a date in a notebook ("Sat, Aug 30") rather
              than a field name. The scores down the right share one column.
            */
            <section key={heading} className="mb-9">
              <h2 className="border-b border-hairline pb-2 text-body font-semibold text-ink">
                {heading}
              </h2>
              <div>
                {rows.map((brew, i) => (
                  <BrewRow
                    key={brew.id}
                    brew={brew}
                    fresh={brew.id === freshId}
                    photo={photos.get(brew.photo_path ?? '') ?? null}
                    enterDelayMs={enterDelay(rowsBefore[group] + i)}
                    selecting={selecting}
                    selected={picked.has(brew.id)}
                    onToggle={() => toggle(brew.id)}
                  />
                ))}
              </div>
            </section>
          ))}

      {selecting && picked.size > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+5rem)] z-30 px-6">
          <div className="mx-auto max-w-[680px] rounded-lg border border-hairline bg-surface p-3 shadow-lg">
            {deleteError && (
              <div className="mb-3">
                <ErrorNote>{deleteError}</ErrorNote>
              </div>
            )}
            {confirming ? (
              <>
                <p className="px-1 pb-3 pt-1 text-center text-sm text-muted">
                  Delete {picked.size} brew{picked.size === 1 ? '' : 's'}? This cannot be undone.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Button onClick={() => setConfirming(false)} disabled={deleting}>
                    Keep
                  </Button>
                  <Button variant="danger" onClick={removePicked} disabled={deleting}>
                    {deleting ? 'Deleting…' : 'Delete'}
                  </Button>
                </div>
              </>
            ) : (
              <Button variant="danger" full onClick={() => setConfirming(true)}>
                Delete {picked.size} brew{picked.size === 1 ? '' : 's'}
              </Button>
            )}
          </div>
        </div>
      )}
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
