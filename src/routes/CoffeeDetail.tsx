import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { RatingScore } from '../components/Rating'
import {
  Button,
  EmptyState,
  ErrorNote,
  Label,
  Loading,
  Photo,
  Row,
  SectionHeading,
  TextInput,
} from '../components/ui'
import { BrewRow } from '../components/BrewRow'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { DialInChart, DialInPlaceholder, dialInShortfall } from '../components/DialInChart'
import { grindNumber, useWritesNumbers } from '../lib/grindFormat'
import { activeGrinders, useGrinders } from '../lib/grinders'
import { IconPlus } from '../components/Icons'
import { CoverArt } from '../components/CoverArt'
import { createBag, deleteBag, deleteCoffee, getCoffee, listBrewsForCoffee, setBagFinished } from '../lib/db'
import { cachedPhotoUrls, deleteBagPhoto, signedPhotoUrl } from '../lib/storage'
import { useBrewSession } from '../lib/brewSession'
import { clampRoastDate, formatDate, formatOffRoast, round, todayISODate } from '../lib/format'
import { formatBrewRatio, formatBrewTime, methodLabel } from '../lib/methods'
import { newestBag, type Bag, type BrewWithBag, type CoffeeWithBags } from '../lib/types'

/**
 * One coffee: what the beans are, every bag of it bought so far, and every
 * brew across all of them.
 *
 * "Best so far" spans bags rather than resetting on each purchase, which is
 * the point of separating the two — the recipe you dialled in last time
 * should still be there when you rebuy.
 */
export function CoffeeDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { repeat } = useBrewSession()

  const [coffee, setCoffee] = useState<CoffeeWithBags | null>(null)
  const [brews, setBrews] = useState<BrewWithBag[]>([])
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photoSigned, setPhotoSigned] = useState(false)
  const [photoFailed, setPhotoFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [addingBag, setAddingBag] = useState<string | null>(null)

  const load = async () => {
    if (!id) return
    const [row, rows] = await Promise.all([getCoffee(id), listBrewsForCoffee(id)])
    // The URL already on the phone goes in with the coffee, in the same
    // render, so a photo seen a moment ago on the Beans grid is there on the
    // first frame. Until signing has answered, a coffee with a photo shows the
    // plain tile rather than its generated cover — the same rule as the grid,
    // where "no URL yet" was being drawn as "no photo" and flashed the cover.
    setPhotoUrl(row.photo_path ? (cachedPhotoUrls([row.photo_path]).get(row.photo_path) ?? null) : null)
    setPhotoSigned(false)
    setPhotoFailed(false)
    setCoffee(row)
    setBrews(rows)
    const url = await signedPhotoUrl(row.photo_path)
    setPhotoUrl(url)
    setPhotoSigned(true)
  }

  useEffect(() => {
    let active = true
    load()
      .catch((e: unknown) =>
        active && setError(e instanceof Error ? e.message : 'Could not load that coffee.'),
      )
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const bags = useMemo(
    () =>
      [...(coffee?.bags ?? [])].sort((a, b) =>
        (b.roast_date ?? '').localeCompare(a.roast_date ?? ''),
      ),
    [coffee],
  )

  /** Highest rating, and among equals the most recent. */
  const best = useMemo(() => {
    const rated = brews.filter((brew) => brew.rating !== null)
    if (rated.length === 0) return null
    return rated.reduce((champion, brew) =>
      (brew.rating ?? 0) > (champion.rating ?? 0) ? brew : champion,
    )
  }, [brews])

  const brewCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const brew of brews) {
      if (brew.bag_id) counts.set(brew.bag_id, (counts.get(brew.bag_id) ?? 0) + 1)
    }
    return counts
  }, [brews])

  const addBag = async () => {
    if (!coffee || !addingBag) return
    setBusy(true)
    try {
      await createBag({ coffee_id: coffee.id, roast_date: addingBag })
      setAddingBag(null)
      await load()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not add that bag.')
    } finally {
      setBusy(false)
    }
  }

  const toggleFinished = async (bag: Bag) => {
    setBusy(true)
    try {
      await setBagFinished(bag.id, !bag.finished_at)
      await load()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not update that bag.')
    } finally {
      setBusy(false)
    }
  }

  const removeBag = async (bag: Bag) => {
    setBusy(true)
    try {
      await deleteBag(bag.id)
      await load()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not delete that bag.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!coffee) return
    setBusy(true)
    try {
      await deleteCoffee(coffee.id)
      await deleteBagPhoto(coffee.photo_path)
      navigate('/beans', { replace: true })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not delete that coffee.')
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <Screen title="Coffee" back="/beans">
        <Loading />
      </Screen>
    )
  }

  if (!coffee) {
    return (
      <Screen title="Coffee" back="/beans">
        <ErrorNote>{error ?? 'That coffee no longer exists.'}</ErrorNote>
      </Screen>
    )
  }

  const fresh = newestBag(bags)

  return (
    <Screen
      title={coffee.name}
      subtitle={coffee.roaster}
      back="/beans"
      action={
        <Link to={`/beans/${coffee.id}/edit`} className="block p-2 text-caption text-accent">
          Edit
        </Link>
      }
    >
      <div className="mx-auto mb-8 max-w-[280px]">
        <div className="rise aspect-[4/5] w-full overflow-hidden rounded-lg bg-raised shadow-md">
          {coffee.photo_path && !photoFailed && (photoUrl || !photoSigned) ? (
            photoUrl && (
              <Photo
                src={photoUrl}
                path={coffee.photo_path}
                eager
                onFail={() => setPhotoFailed(true)}
                className="h-full w-full object-cover"
              />
            )
          ) : (
            <CoverArt coffee={coffee} />
          )}
        </div>
      </div>

      <section className="rounded-lg bg-surface px-5 shadow-sm">
        <Row label="Freshest bag" value={formatOffRoast(fresh?.roast_date)} />
        {coffee.region && <Row label="Region" value={coffee.region} />}
        {coffee.roast_level && <Row label="Roast level" value={coffee.roast_level} />}
        {coffee.process && <Row label="Process" value={coffee.process} />}
        {coffee.variety && <Row label="Variety" value={coffee.variety} />}
        <Row label="Brews" value={String(brews.length)} />
      </section>

      {coffee.notes && (
        <p className="mt-5 whitespace-pre-line text-body leading-relaxed text-muted">
          {coffee.notes}
        </p>
      )}

      {/* Bags: one per purchase, carrying nothing but a roast date. */}
      <section className="mt-9">
        <SectionHeading
          action={
            !addingBag && (
              <button
                type="button"
                className="flex items-center gap-1 text-caption text-accent"
                onClick={() => setAddingBag(todayISODate())}
              >
                <IconPlus className="h-3.5 w-3.5" strokeWidth={2} />
                New bag
              </button>
            )
          }
        >
          Bags
        </SectionHeading>

        {addingBag !== null && (
          <div className="mb-3 rounded-lg bg-surface p-4 shadow-sm">
            <span className="label">Roasted on</span>
            <div className="mt-2 flex items-center gap-3">
              <TextInput
                type="date"
                value={addingBag}
                max={todayISODate()}
                onChange={(e) => setAddingBag(clampRoastDate(e.target.value))}
              />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Button onClick={() => setAddingBag(null)} disabled={busy}>
                Cancel
              </Button>
              <Button variant="primary" onClick={addBag} disabled={busy}>
                Add bag
              </Button>
            </div>
          </div>
        )}

        {bags.length === 0 ? (
          <p className="text-caption leading-relaxed text-muted">
            No bags yet. Add one so brews of this coffee have a roast date.
          </p>
        ) : (
          <div className="rounded-lg bg-surface px-5 shadow-sm">
            {bags.map((bag) => {
              const count = brewCounts.get(bag.id) ?? 0
              return (
                <div
                  key={bag.id}
                  className="flex items-baseline justify-between gap-3 border-b border-hairline py-3.5 last:border-b-0"
                >
                  <span className="min-w-0">
                    <span
                      className={`flex items-center gap-2 truncate text-body ${
                        bag.finished_at ? 'text-muted' : ''
                      }`}
                    >
                      {bag.roast_date ? formatDate(bag.roast_date) : 'No roast date'}
                      {/* Said in a word rather than by greying the row alone:
                          a dimmer row on its own reads as disabled, and this
                          bag is not disabled, it is drunk. */}
                      {bag.finished_at && (
                        <span className="label shrink-0 rounded-full bg-raised px-2 py-0.5 text-faint">
                          Finished
                        </span>
                      )}
                    </span>
                    <span className="tnum block text-caption text-muted">
                      {formatOffRoast(bag.roast_date)} · {count} brew{count === 1 ? '' : 's'}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-baseline gap-4">
                    {/* Nothing marks a bag finished on its own. Two bags of the
                        same coffee are open often enough that guessing from a
                        new purchase would hide one still being brewed from. */}
                    <button
                      type="button"
                      onClick={() => toggleFinished(bag)}
                      disabled={busy}
                      className="text-caption text-accent"
                    >
                      {/* "Mark finished" rather than "Finished": on a bag
                          that is still open, the shorter word reads as a
                          label saying it already is one. */}
                      {bag.finished_at ? 'Reopen' : 'Mark finished'}
                    </button>
                    {/* Only an unused bag can go: deleting one with brews on it
                        would orphan them from their roast date. */}
                    {count === 0 && (
                      <button
                        type="button"
                        onClick={() => removeBag(bag)}
                        disabled={busy}
                        className="text-caption text-danger"
                      >
                        Remove
                      </button>
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {best && (
        <section className="mt-9">
          <SectionHeading>Best so far</SectionHeading>
          <div className="rounded-lg bg-accent-soft p-5 shadow-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-lg tracking-tight">{methodLabel(best.method)}</span>
              {best.rating !== null && <RatingScore value={best.rating} />}
            </div>
            <div className="tnum mt-2 text-body text-muted">
              {round(best.dose_g ?? 0, 1)} g · {formatBrewRatio(best)} ·{' '}
              {best.actual_time_s !== null ? formatBrewTime(best.actual_time_s, best.method) : '—'}
              {best.water_temp_c !== null && ` · ${round(best.water_temp_c, 0)} °C`}
              {best.grind_setting && ` · grind ${best.grind_setting}`}
            </div>
            {best.tasting_notes.length > 0 && (
              <div className="mt-2 text-caption text-muted">{best.tasting_notes.join(' · ')}</div>
            )}
            <Button
              className="mt-3.5"
              full
              onClick={() => {
                repeat(best)
                navigate('/')
              }}
            >
              Brew this again
            </Button>
          </div>
        </section>
      )}

      {/* The chart once some method has two rated brews with a number in the
          grind; before that, a blurred stand-in saying how many more. */}
      <DialInSection brews={brews} />

      <section className="mt-9">
        <SectionHeading>All brews</SectionHeading>
        {brews.length === 0 ? (
          <EmptyState title="No brews from this coffee yet" />
        ) : (
          <CoffeeBrews brews={brews} />
        )}
      </section>

      {error && (
        <div className="mt-6">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <section className="mt-10 border-t border-hairline pt-6">
        <Label>Coffee</Label>
        <div className="mt-3">
          {confirmingDelete ? (
            <div className="rounded-lg border border-danger/30 bg-surface p-4 shadow-sm">
              <p className="text-sm leading-relaxed text-muted">
                Delete this coffee and its {bags.length} bag{bags.length === 1 ? '' : 's'}? The{' '}
                {brews.length} brew{brews.length === 1 ? '' : 's'} logged against it stay in your
                history, but will no longer name a coffee.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Button onClick={() => setConfirmingDelete(false)} disabled={busy}>
                  Keep
                </Button>
                <Button variant="danger" onClick={remove} disabled={busy}>
                  Delete
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="danger" full onClick={() => setConfirmingDelete(true)}>
              Delete coffee
            </Button>
          )}
        </div>
      </section>
    </Screen>
  )
}

/**
 * The dial-in chart under its heading, or the blurred stand-in for it while
 * no method has enough to plot.
 */
function DialInSection({ brews }: { brews: BrewWithBag[] }) {
  const writesNumbers = useWritesNumbers(activeGrinders(useGrinders()))
  const shortfall = useMemo(() => dialInShortfall(brews), [brews])
  // Grinds written as words have no position on an axis, so there is no
  // chart to draw — not a chart of whatever digits the words happened to hold.
  // Nor a placeholder: one that asks for "a number for the grind" of someone
  // whose grinders are set by feel is asking for something they do not have.
  // Drawn, though, whenever there is a number to draw, whatever the grinders.
  if (!writesNumbers && !brews.some((b) => grindNumber(b.grind_setting) !== null)) return null
  return (
    <section className="mt-9">
      <SectionHeading>Dial-in</SectionHeading>
      {shortfall === 0 ? <DialInChart brews={brews} /> : <DialInPlaceholder shortfall={shortfall} />}
    </section>
  )
}

/**
 * This coffee's brews, with their photos. Its own component so the photos can
 * be signed with a hook, which the screen above cannot call this far down,
 * past its early returns.
 */
function CoffeeBrews({ brews }: { brews: BrewWithBag[] }) {
  const { urls: photos } = usePhotoUrls(brews.map((brew) => brew.photo_path))
  return (
    <div className="rounded-lg bg-surface px-5 shadow-sm">
      {brews.map((brew) => (
        <BrewRow
          key={brew.id}
          brew={brew}
          showCoffee={false}
          showDate
          photo={photos.get(brew.photo_path ?? '') ?? null}
        />
      ))}
    </div>
  )
}
