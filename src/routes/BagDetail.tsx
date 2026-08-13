import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, EmptyState, ErrorNote, Label, Loading, Rating, Row, SectionHeading } from '../components/ui'
import { BrewRow } from '../components/BrewRow'
import { IconBeans } from '../components/Icons'
import { deleteBag, getBag, listBrewsForBag, updateBag } from '../lib/db'
import { deleteBagPhoto, signedPhotoUrl } from '../lib/storage'
import { useBrewSession } from '../lib/brewSession'
import { formatElapsed, formatOffRoast, formatRatio, round } from '../lib/format'
import { methodLabel } from '../lib/methods'
import type { Bag, BrewWithBag } from '../lib/types'

export function BagDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { repeat } = useBrewSession()

  const [bag, setBag] = useState<Bag | null>(null)
  const [brews, setBrews] = useState<BrewWithBag[]>([])
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    let active = true
    Promise.all([getBag(id), listBrewsForBag(id)])
      .then(async ([row, rows]) => {
        if (!active) return
        setBag(row)
        setBrews(rows)
        setPhotoUrl(await signedPhotoUrl(row.photo_path))
      })
      .catch((e: unknown) =>
        active && setError(e instanceof Error ? e.message : 'Could not load that bag.'),
      )
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [id])

  /**
   * The best brew for this coffee: highest rating, and among equals the most
   * recent. This is the "which recipe should I use" answer the app exists for.
   */
  const best = useMemo(() => {
    const rated = brews.filter((brew) => brew.rating !== null)
    if (rated.length === 0) return null
    return rated.reduce((champion, brew) =>
      (brew.rating ?? 0) > (champion.rating ?? 0) ? brew : champion,
    )
  }, [brews])

  const toggleFinished = async () => {
    if (!bag) return
    setBusy(true)
    try {
      setBag(await updateBag(bag.id, { is_finished: !bag.is_finished }))
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not update that bag.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!bag) return
    setBusy(true)
    try {
      // Brews survive: bag_id is ON DELETE SET NULL.
      await deleteBag(bag.id)
      await deleteBagPhoto(bag.photo_path)
      navigate('/beans', { replace: true })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not delete that bag.')
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <Screen title="Bag" back="/beans">
        <Loading />
      </Screen>
    )
  }

  if (!bag) {
    return (
      <Screen title="Bag" back="/beans">
        <ErrorNote>{error ?? 'That bag no longer exists.'}</ErrorNote>
      </Screen>
    )
  }

  return (
    <Screen
      title={bag.name}
      subtitle={bag.roaster}
      back="/beans"
      action={
        <Link to={`/beans/${bag.id}/edit`} className="block p-2 text-[0.8125rem] text-accent">
          Edit
        </Link>
      }
    >
      <div className="mx-auto mb-7 max-w-[240px]">
        <div className="aspect-[4/5] w-full overflow-hidden rounded-sm border border-hairline bg-raised">
          {photoUrl ? (
            <img src={photoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-faint">
              <IconBeans className="h-9 w-9" />
            </div>
          )}
        </div>
      </div>

      <section className="border-t border-hairline">
        <Row label="Off roast" value={formatOffRoast(bag.roast_date)} />
        {bag.region && <Row label="Region" value={bag.region} />}
        {bag.process && <Row label="Process" value={bag.process} />}
        {bag.variety && <Row label="Variety" value={bag.variety} />}
        <Row label="Brews" value={String(brews.length)} />
      </section>

      {bag.notes && (
        <p className="mt-5 whitespace-pre-line text-[0.9375rem] leading-relaxed text-muted">
          {bag.notes}
        </p>
      )}

      {best && (
        <section className="mt-9">
          <SectionHeading>Best so far</SectionHeading>
          <div className="rounded-sm border border-accent/35 bg-accent-soft/45 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-display text-lg tracking-tight">{methodLabel(best.method)}</span>
              <Rating value={best.rating} size="sm" />
            </div>
            <div className="tnum mt-2 text-[0.9375rem] text-muted">
              {round(best.dose_g ?? 0, 1)} g · {formatRatio(best.dose_g ?? 0, best.yield_g ?? 0)} ·{' '}
              {best.actual_time_s !== null ? formatElapsed(best.actual_time_s * 1000) : '—'}
              {best.water_temp_c !== null && ` · ${round(best.water_temp_c, 0)} °C`}
              {best.grind_setting && ` · grind ${best.grind_setting}`}
            </div>
            {best.tasting_notes.length > 0 && (
              <div className="mt-2 text-[0.8125rem] text-muted">
                {best.tasting_notes.join(' · ')}
              </div>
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

      <section className="mt-9">
        <SectionHeading>All brews</SectionHeading>
        {brews.length === 0 ? (
          <EmptyState title="No brews from this bag yet" />
        ) : (
          <div>
            {brews.map((brew) => (
              <BrewRow key={brew.id} brew={brew} showBag={false} />
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className="mt-6">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <section className="mt-10 border-t border-hairline pt-6">
        <Label>Bag</Label>
        <div className="mt-3 space-y-3">
          <Button full onClick={toggleFinished} disabled={busy}>
            {bag.is_finished ? 'Mark as open' : 'Mark as finished'}
          </Button>

          {confirmingDelete ? (
            <div className="rounded-sm border border-danger/35 p-3.5">
              <p className="text-sm leading-relaxed text-muted">
                Delete this bag? The {brews.length} brew{brews.length === 1 ? '' : 's'} logged
                against it stay in your history, but will no longer name a coffee.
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
              Delete bag
            </Button>
          )}
        </div>
      </section>
    </Screen>
  )
}
