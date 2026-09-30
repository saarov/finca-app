import { useMemo, useState } from 'react'
import { Collapse, Field, Label, Photo, TextInput } from './ui'
import { IconPlus } from './Icons'
import { CoverArt } from './CoverArt'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { clampRoastDate, formatDate, formatOffRoast, todayISODate } from '../lib/format'
import { activeBags, newestBag, type CoffeeWithBags } from '../lib/types'

/**
 * Picks the coffee a brew was made from, and the bag of it.
 *
 * Choosing a coffee takes its freshest bag without asking, because that is
 * nearly always the one on the counter. Which bag it landed on is stated
 * underneath, with a way to change it — a second explicit step every time
 * would be a tax on the common case for the sake of the rare one.
 */
/** Coffees shown at once, and how many more each "Show more" adds. */
const PAGE = 5

export function CoffeePicker({
  coffees,
  bagId,
  onSelect,
  newBag = null,
  onNewBag,
  hideFinished = false,
}: {
  coffees: CoffeeWithBags[] | null
  bagId: string | null
  onSelect: (bagId: string | null) => void
  /**
   * A bag of an existing coffee, being opened as part of this save. Held by
   * the caller rather than written straight to the database, so abandoning
   * the form leaves no empty bag behind — the same bargain the inline new
   * coffee makes.
   *
   * Omit `onNewBag` and the option is not offered at all, which is how the
   * edit screen keeps working: editing an old brew is not the moment to be
   * recording a purchase.
   */
  newBag?: { coffeeId: string; roastDate: string } | null
  onNewBag?: (bag: { coffeeId: string; roastDate: string } | null) => void
  /**
   * Leave finished bags out of the choice. On by default nowhere: the edit
   * screen must keep showing them or a brew logged against a bag you have
   * since emptied would lose its own bag the moment you opened the form.
   * Only the save screen, where the question is what you are brewing *now*,
   * turns this on.
   */
  hideFinished?: boolean
}) {
  /**
   * How many coffees are on show. A shelf of twenty turned the save sheet into
   * a scroll through every bag ever bought to reach the notes field, so the
   * list opens at five and grows five at a time — the order is the shelf's
   * own, so the five are the ones most likely to be on the counter.
   */
  const [shown, setShown] = useState(PAGE)


  /**
   * Which coffee the chosen bag belongs to — or, while a bag is being opened,
   * the coffee it is being opened for, since that bag has no id to match on
   * yet.
   */
  const selected = useMemo(
    () =>
      (coffees ?? []).find((coffee) =>
        newBag ? coffee.id === newBag.coffeeId : coffee.bags?.some((bag) => bag.id === bagId),
      ) ?? null,
    [coffees, bagId, newBag],
  )

  // The first `shown`, plus the chosen coffee wherever it is in the list. A
  // brew being repeated, or one being edited, can belong to a coffee far down
  // the shelf, and a picker that hid its own answer would look as if nothing
  // were chosen.
  const visible = useMemo(
    () => (coffees ?? []).filter((coffee, i) => i < shown || coffee.id === selected?.id),
    [coffees, shown, selected],
  )

  // Signed for the coffees on show only, so a long shelf does not sign twenty
  // photo URLs to draw five thumbnails.
  const { urls: photos, settled: photosSettled } = usePhotoUrls(
    visible.map((coffee) => coffee.photo_path),
  )

  if (coffees === null) return <div className="py-3 text-sm text-faint">Loading coffees…</div>

  if (coffees.length === 0) {
    return (
      <p className="py-2 text-sm text-muted">
        No coffees yet. Add one so this brew has somewhere to live.
      </p>
    )
  }

  // What the chips offer for the coffee in hand. Filtered rather than the
  // whole list, so the bag a brew is already attached to stays selectable on
  // the edit screen even after it has been emptied.
  const bags = hideFinished ? activeBags(selected?.bags ?? []) : (selected?.bags ?? [])

  const remaining = coffees.length - visible.length

  return (
    <div className="space-y-2">
      {visible.map((coffee) => {
        const isSelected = coffee.id === selected?.id
        const offered = hideFinished ? activeBags(coffee.bags ?? []) : (coffee.bags ?? [])
        const fresh = newestBag(offered)
        // Every bag of it drunk. Still worth listing, because the reason you
        // are looking at it is nearly always that you have bought another.
        const emptied = !fresh && (coffee.bags?.length ?? 0) > 0
        const photo = photos.get(coffee.photo_path ?? '') ?? null

        return (
          <div key={coffee.id}>
            <button
              type="button"
              onClick={() => {
                // Backing out of a coffee takes the bag being opened for it
                // with it, rather than leaving a roast date attached to
                // nothing.
                if (isSelected) {
                  onNewBag?.(null)
                  onSelect(null)
                  return
                }
                // With nothing open there is no bag to land on, so picking the
                // coffee *is* opening one. Selection is tracked through the new
                // bag rather than through a bag id, which is what keeps the
                // panel below open with no id to point at.
                if (!fresh && onNewBag) {
                  onSelect(null)
                  onNewBag({ coffeeId: coffee.id, roastDate: todayISODate() })
                  return
                }
                onNewBag?.(null)
                onSelect(fresh?.id ?? null)
              }}
              disabled={!fresh && !onNewBag}
              className={`press flex w-full items-center gap-3 rounded-sm border p-2.5 text-left transition-colors disabled:opacity-45 ${
                isSelected
                  ? 'border-accent bg-accent-soft shadow-xs'
                  : 'border-hairline bg-surface shadow-xs'
              }`}
            >
              <CoffeeThumb coffee={coffee} photo={photo} settled={photosSettled} />
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-body ${
                    isSelected ? 'text-accent' : 'text-ink'
                  }`}
                >
                  {coffee.name}
                </span>
                <span className="block truncate text-caption text-muted">
                  {[
                    coffee.roaster,
                    fresh
                      ? formatOffRoast(fresh.roast_date)
                      : emptied
                        ? 'All bags finished'
                        : 'No bags yet',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </button>

            {/* Where there is a choice to make, or a bag to open. One bag and
                no way to add another is nothing to choose between. */}
            {isSelected && (bags.length > 1 || onNewBag) && (
              <div className="mt-2 pl-2">
                <Label>Which bag</Label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {[...bags]
                    .sort((a, b) => (b.roast_date ?? '').localeCompare(a.roast_date ?? ''))
                    .map((bag) => (
                      <button
                        key={bag.id}
                        type="button"
                        onClick={() => {
                          onNewBag?.(null)
                          onSelect(bag.id)
                        }}
                        className={`press rounded-full border px-3.5 py-1.5 text-caption transition-colors ${
                          bag.id === bagId && !newBag
                            ? 'border-accent bg-accent-soft text-accent'
                            : 'border-hairline bg-surface text-muted'
                        }`}
                      >
                        {bag.roast_date ? formatDate(bag.roast_date) : 'No date'}
                      </button>
                    ))}

                  {onNewBag && (
                    <button
                      type="button"
                      onClick={() =>
                        onNewBag(
                          newBag ? null : { coffeeId: coffee.id, roastDate: todayISODate() },
                        )
                      }
                      className={`press flex items-center gap-1 rounded-full border px-3.5 py-1.5 text-caption transition-colors ${
                        newBag
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-hairline bg-surface text-muted'
                      }`}
                    >
                      <IconPlus className="h-3.5 w-3.5" />
                      New bag
                    </button>
                  )}
                </div>

                {/* The date is the only thing a bag carries, so opening one
                    is a single field rather than a form. */}
                <Collapse open={Boolean(newBag)} animateOnMount={false}>
                  <div className="pt-2.5">
                    <Field label="Roast date" hint="This brew will be logged against the new bag.">
                      <TextInput
                        type="date"
                        value={newBag?.roastDate ?? ''}
                        max={todayISODate()}
                        onChange={(e) =>
                          onNewBag?.({ coffeeId: coffee.id, roastDate: clampRoastDate(e.target.value) })
                        }
                      />
                    </Field>
                  </div>
                </Collapse>
              </div>
            )}
          </div>
        )
      })}

      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="press flex min-h-11 w-full items-center justify-center rounded-sm border border-dashed border-hairline text-small font-medium text-accent"
        >
          Show {Math.min(PAGE, remaining)} more
        </button>
      )}
    </div>
  )
}

/**
 * A coffee's 48px square: its photo, or its generated cover.
 *
 * A coffee with a photo waits on the plain tile until its URL is signed,
 * rather than flashing its generated cover first — the same rule as the
 * Beans grid. The cover is for coffees with no photo, or one that could not
 * be signed.
 */
export function CoffeeThumb({
  coffee,
  photo,
  settled,
  className = 'h-12 w-12',
}: {
  coffee: CoffeeWithBags
  /** The signed URL of its photo, once there is one. */
  photo: string | null
  /** Whether signing has finished, so a missing URL means no photo to wait for. */
  settled: boolean
  className?: string
}) {
  return (
    <span className={`shrink-0 overflow-hidden rounded-xs bg-raised shadow-xs ${className}`}>
      {photo ? (
        <Photo src={photo} path={coffee.photo_path} className="h-full w-full object-cover" />
      ) : coffee.photo_path && !settled ? null : (
        <CoverArt coffee={coffee} thumb />
      )}
    </span>
  )
}
