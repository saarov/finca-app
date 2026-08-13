import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, EmptyState, ErrorNote, Loading } from '../components/ui'
import { IconBeans, IconPlus } from '../components/Icons'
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
export function Beans() {
  const { data: bags, loading, error } = useAsync(listBags)
  const urls = usePhotoUrls((bags ?? []).map((bag) => bag.photo_path))

  return (
    <Screen
      title="Beans"
      subtitle={bags ? `${bags.length} coffee${bags.length === 1 ? '' : 's'}` : undefined}
      action={
        <Link to="/beans/new" aria-label="Add a bag" className="block p-2 text-accent">
          <IconPlus className="h-5 w-5" />
        </Link>
      }
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && <Loading label="Loading beans" />}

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

      {bags && bags.length > 0 && (
        <div className="grid grid-cols-2 gap-x-3.5 gap-y-6">
          {bags.map((bag) => (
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
