import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, EmptyState, ErrorNote, Label, Loading } from '../components/ui'
import { IconBeans, IconPlus } from '../components/Icons'
import { listBags } from '../lib/db'
import { useAsync } from '../lib/useAsync'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { formatOffRoast } from '../lib/format'
import type { Bag } from '../lib/types'

export function Beans() {
  const { data: bags, loading, error } = useAsync(listBags)
  const [showArchive, setShowArchive] = useState(false)

  const { open, finished } = useMemo(() => {
    const all = bags ?? []
    return {
      open: all.filter((bag) => !bag.is_finished),
      finished: all.filter((bag) => bag.is_finished),
    }
  }, [bags])

  const urls = usePhotoUrls((bags ?? []).map((bag) => bag.photo_path))

  return (
    <Screen
      title="Beans"
      subtitle={bags ? `${open.length} open${finished.length ? ` · ${finished.length} finished` : ''}` : undefined}
      action={
        <Link to="/beans/new" aria-label="Add a bag" className="block p-2 text-accent">
          <IconPlus className="h-5 w-5" />
        </Link>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && <Loading label="Loading beans" />}

      {bags && open.length === 0 && finished.length === 0 && (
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

      {open.length > 0 && (
        <div className="grid grid-cols-2 gap-x-3.5 gap-y-6">
          {open.map((bag) => (
            <BagCard key={bag.id} bag={bag} url={urls.get(bag.photo_path ?? '') ?? null} />
          ))}
        </div>
      )}

      {finished.length > 0 && (
        <section className="mt-10">
          <button
            type="button"
            onClick={() => setShowArchive((v) => !v)}
            className="flex w-full items-baseline justify-between border-b border-hairline pb-2"
          >
            <Label>Finished · {finished.length}</Label>
            <span className="text-[0.8125rem] text-accent">{showArchive ? 'Hide' : 'Show'}</span>
          </button>

          {showArchive && (
            <div className="mt-5 grid grid-cols-2 gap-x-3.5 gap-y-6">
              {finished.map((bag) => (
                <BagCard key={bag.id} bag={bag} url={urls.get(bag.photo_path ?? '') ?? null} dim />
              ))}
            </div>
          )}
        </section>
      )}
    </Screen>
  )
}

function BagCard({ bag, url, dim }: { bag: Bag; url: string | null; dim?: boolean }) {
  return (
    <Link to={`/beans/${bag.id}`} className={`block ${dim ? 'opacity-55' : ''}`}>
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
        {bag.roaster && <div className="mt-0.5 truncate text-[0.8125rem] text-muted">{bag.roaster}</div>}
        <div className="tnum mt-0.5 text-[0.8125rem] text-faint">
          {bag.is_finished ? 'Finished' : formatOffRoast(bag.roast_date)}
        </div>
      </div>
    </Link>
  )
}
