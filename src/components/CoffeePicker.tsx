import { useMemo } from 'react'
import { Label, Photo } from './ui'
import { IconBeans } from './Icons'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { formatDate, formatOffRoast } from '../lib/format'
import { newestBag, type CoffeeWithBags } from '../lib/types'

/**
 * Picks the coffee a brew was made from, and the bag of it.
 *
 * Choosing a coffee takes its freshest bag without asking, because that is
 * nearly always the one on the counter. Which bag it landed on is stated
 * underneath, with a way to change it — a second explicit step every time
 * would be a tax on the common case for the sake of the rare one.
 */
export function CoffeePicker({
  coffees,
  bagId,
  onSelect,
}: {
  coffees: CoffeeWithBags[] | null
  bagId: string | null
  onSelect: (bagId: string | null) => void
}) {
  const photos = usePhotoUrls((coffees ?? []).map((coffee) => coffee.photo_path))

  /** Which coffee the chosen bag belongs to. */
  const selected = useMemo(
    () => (coffees ?? []).find((coffee) => coffee.bags?.some((bag) => bag.id === bagId)) ?? null,
    [coffees, bagId],
  )

  if (coffees === null) return <div className="py-3 text-sm text-faint">Loading coffees…</div>

  if (coffees.length === 0) {
    return (
      <p className="py-2 text-sm text-muted">
        No coffees yet. Add one so this brew has somewhere to live.
      </p>
    )
  }

  const bags = selected?.bags ?? []

  return (
    <div className="space-y-2">
      {coffees.map((coffee) => {
        const isSelected = coffee.id === selected?.id
        const fresh = newestBag(coffee.bags ?? [])
        const photo = photos.get(coffee.photo_path ?? '') ?? null

        return (
          <div key={coffee.id}>
            <button
              type="button"
              onClick={() => onSelect(isSelected ? null : (fresh?.id ?? null))}
              disabled={!fresh}
              className={`press flex w-full items-center gap-3 rounded-sm border p-2.5 text-left transition-colors disabled:opacity-45 ${
                isSelected
                  ? 'border-accent bg-accent-soft shadow-xs'
                  : 'border-hairline bg-surface shadow-xs'
              }`}
            >
              <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xs bg-raised shadow-xs">
                {photo ? (
                  <Photo src={photo} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-faint">
                    <IconBeans className="h-5 w-5" />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-[0.9375rem] ${
                    isSelected ? 'text-accent' : 'text-ink'
                  }`}
                >
                  {coffee.name}
                </span>
                <span className="block truncate text-[0.8125rem] text-faint">
                  {[coffee.roaster, fresh ? formatOffRoast(fresh.roast_date) : 'No bags yet']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </button>

            {/* Only where there is a choice to make. */}
            {isSelected && bags.length > 1 && (
              <div className="mt-2 pl-2">
                <Label>Which bag</Label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[...bags]
                    .sort((a, b) => (b.roast_date ?? '').localeCompare(a.roast_date ?? ''))
                    .map((bag) => (
                      <button
                        key={bag.id}
                        type="button"
                        onClick={() => onSelect(bag.id)}
                        className={`press rounded-full border px-3.5 py-1.5 text-[0.8125rem] transition-colors ${
                          bag.id === bagId
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-hairline bg-surface text-muted'
                        }`}
                      >
                        {bag.roast_date ? formatDate(bag.roast_date) : 'No date'}
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
