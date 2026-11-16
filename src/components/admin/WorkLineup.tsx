import { useCallback, useEffect, useState } from 'react'
import { Button, ErrorNote, Loading, SectionHeading, Switch } from '../ui'
import { Tag } from './bits'
import { WORK_CUPS, type WorkCoffee } from '../../lib/work'
import { setWork, type Person } from '../../lib/admin'
import {
  addWorkCoffee,
  loadWorkCoffees,
  missingCups,
  readShop,
  updateWorkCoffee,
  writeWorkRecipe,
  type ShopCoffee,
} from '../../lib/workAdmin'

/**
 * The Work section of the admin screen: which coffees are on the bar, and
 * adding the shop's new ones.
 *
 * Two lists. On the bar: every coffee in Work mode, with whether the shop
 * still has it and how many of its recipes exist, and a way to take it
 * off the list without losing its recipes. In the shop: the specialty
 * coffees that are not on the bar yet, each with Add, which puts it on the
 * list and asks Claude for its recipes (the three cups, the double bloom and
 * the iced one)
 * one after another, saying which it
 * is on. A recipe that fails leaves the others; the coffee shows what is
 * missing and the same button writes the rest.
 *
 * Whether the shop has a coffee is copied onto the bar's list each time this
 * is opened, so the bar can say "out of stock" without reading the shop
 * itself. Nothing is taken off the bar for being out of stock: that is for
 * the owner to decide, since the café may still have a bag.
 *
 * Under them, who works here: a switch per account for Work mode, which is
 * the `cafe` role and nothing else (admin_set_work in schema.sql). The
 * accounts come from the screen's own list, refreshed with it. An admin
 * already has Work mode and our own test accounts are left out.
 */
export function WorkLineup({ people, onPeopleChanged }: { people: Person[] | null; onPeopleChanged: () => void }) {
  const [coffees, setCoffees] = useState<WorkCoffee[] | null>(null)
  const [shop, setShop] = useState<ShopCoffee[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shopError, setShopError] = useState<string | null>(null)
  const [busy, setBusy] = useState<{ id: string; what: string } | null>(null)
  const [writeError, setWriteError] = useState<{ id: string; message: string } | null>(null)

  const reload = useCallback(async () => {
    try {
      setCoffees(await loadWorkCoffees())
      setError(null)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load the coffees.')
    }
  }, [])

  useEffect(() => {
    void reload()
    readShop().then(
      (found) => {
        setShop(found)
        setShopError(null)
      },
      (e: unknown) => setShopError(e instanceof Error ? e.message : 'Could not read the shop.'),
    )
  }, [reload])

  // The shop's stock onto the bar's list, once both are known.
  useEffect(() => {
    if (!coffees || !shop) return
    const changed = coffees.filter((coffee) => {
      const there = shop.find((s) => s.shopId === coffee.shop_id)
      return there && there.inStock !== coffee.in_stock
    })
    if (changed.length === 0) return
    void Promise.all(
      changed.map((coffee) => updateWorkCoffee(coffee.id, { in_stock: !coffee.in_stock })),
    ).then(reload, () => {})
  }, [coffees, shop, reload])

  const writeMissing = async (coffee: WorkCoffee, facts: string) => {
    setWriteError(null)
    try {
      for (const cup of missingCups(coffee)) {
        setBusy({ id: coffee.id, what: `Writing ${WORK_CUPS.find((c) => c.id === cup)?.label ?? cup}…` })
        await writeWorkRecipe(coffee, facts, cup)
      }
    } catch (e: unknown) {
      setWriteError({ id: coffee.id, message: e instanceof Error ? e.message : 'Could not write the recipe.' })
    } finally {
      setBusy(null)
      await reload()
    }
  }

  const add = async (found: ShopCoffee) => {
    setWriteError(null)
    setBusy({ id: `shop:${found.shopId}`, what: 'Adding…' })
    try {
      const coffee = await addWorkCoffee(found, coffees?.length ?? 0)
      await reload()
      await writeMissing(coffee, found.facts)
    } catch (e: unknown) {
      setBusy(null)
      setWriteError({ id: `shop:${found.shopId}`, message: e instanceof Error ? e.message : 'Could not add it.' })
    }
  }

  const factsFor = (coffee: WorkCoffee) =>
    shop?.find((s) => s.shopId === coffee.shop_id)?.facts ??
    [coffee.process, coffee.roast && `${coffee.roast} roast`, coffee.flavours].filter(Boolean).join('. ')

  if (!coffees) {
    return error ? <ErrorNote>{error}</ErrorNote> : <Loading label="" />
  }

  const onBar = new Set(coffees.map((c) => c.shop_id))
  const fresh = (shop ?? []).filter((s) => !onBar.has(s.shopId))

  return (
    <>
      <section>
        <SectionHeading>On the bar</SectionHeading>
        <p className="mb-3 text-caption leading-relaxed text-muted">
          What Work mode shows, for everyone with the Work role. Each recipe written here is one
          suggestion from your daily allowance.
        </p>
        <ul className="rounded-lg bg-surface shadow-sm">
          {coffees.map((coffee) => {
            const missing = missingCups(coffee)
            const working = busy?.id === coffee.id
            return (
              <li key={coffee.id} className="border-t border-hairline px-5 py-3.5 first:border-t-0">
                <div className="flex items-center gap-2">
                  <span className={`min-w-0 flex-1 text-body font-semibold ${coffee.listed ? 'text-ink' : 'text-faint'}`}>
                    {coffee.name}
                  </span>
                  {!coffee.in_stock && <Tag>Out of stock</Tag>}
                  {!coffee.listed && <Tag>Hidden</Tag>}
                </div>
                <p className="mt-0.5 text-caption text-muted">
                  {[coffee.origin, `${coffee.work_recipes.length} of ${WORK_CUPS.length} recipes`].filter(Boolean).join(' · ')}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      void updateWorkCoffee(coffee.id, { listed: !coffee.listed }).then(reload, (e: unknown) =>
                        setWriteError({ id: coffee.id, message: e instanceof Error ? e.message : 'Could not change it.' }),
                      )
                    }
                    className="press min-h-11 text-caption font-medium text-accent disabled:opacity-40"
                  >
                    {coffee.listed ? 'Hide from the bar' : 'Show on the bar'}
                  </button>
                  {missing.length > 0 && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void writeMissing(coffee, factsFor(coffee))}
                      className="press min-h-11 text-caption font-medium text-accent disabled:opacity-40"
                    >
                      {working ? busy.what : `Write ${missing.length === 1 ? 'the missing recipe' : `${missing.length} recipes`}`}
                    </button>
                  )}
                </div>
                {writeError?.id === coffee.id && <ErrorNote>{writeError.message}</ErrorNote>}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="mt-9">
        <SectionHeading>In the shop</SectionHeading>
        {shopError ? (
          <ErrorNote>{shopError}</ErrorNote>
        ) : !shop ? (
          <Loading label="" />
        ) : fresh.length === 0 ? (
          <p className="text-caption leading-relaxed text-muted">Every specialty coffee in the shop is on the bar.</p>
        ) : (
          <>
            <p className="mb-3 text-caption leading-relaxed text-muted">
              Unico’s specialty coffees not on the bar yet. Adding one asks Claude for its five
              recipes, which is five suggestions.
            </p>
            <ul className="rounded-lg bg-surface shadow-sm">
              {fresh.map((found) => {
                const id = `shop:${found.shopId}`
                return (
                  <li key={found.shopId} className="border-t border-hairline px-5 py-3.5 first:border-t-0">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-body font-semibold text-ink">{found.name}</span>
                        <span className="mt-0.5 block text-caption text-muted">
                          {[found.origin, found.process].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {!found.inStock && <Tag>Out of stock</Tag>}
                      <Button
                        className="shrink-0 px-4 py-2"
                        disabled={busy !== null}
                        onClick={() => void add(found)}
                      >
                        {busy?.id === id ? busy.what : 'Add'}
                      </Button>
                    </div>
                    {writeError?.id === id && <ErrorNote>{writeError.message}</ErrorNote>}
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>

      <WhoWorksHere people={people} onChanged={onPeopleChanged} />
    </>
  )
}

function WhoWorksHere({ people, onChanged }: { people: Person[] | null; onChanged: () => void }) {
  // Switched here before the list catches up, so the switch moves on the tap.
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)

  const flip = async (person: Person, on: boolean) => {
    setError(null)
    setPending((prev) => ({ ...prev, [person.id]: on }))
    try {
      await setWork(person.id, on)
      onChanged()
    } catch (e: unknown) {
      setPending((prev) => {
        const next = { ...prev }
        delete next[person.id]
        return next
      })
      setError(e instanceof Error ? e.message : 'Could not change it.')
    }
  }

  // Once the list says what was asked for, the pending answer is no longer needed.
  useEffect(() => {
    if (!people) return
    setPending((prev) => {
      const next = { ...prev }
      for (const person of people) if (next[person.id] === person.cafe) delete next[person.id]
      return Object.keys(next).length === Object.keys(prev).length ? prev : next
    })
  }, [people])

  const accounts = (people ?? []).filter((p) => p.confirmed && !p.internal)
  const sorted = [...accounts].sort(
    (a, b) => Number(b.admin || b.cafe) - Number(a.admin || a.cafe) || a.email.localeCompare(b.email),
  )

  return (
    <section className="mt-9">
      <SectionHeading>Who works here</SectionHeading>
      <p className="mb-3 text-caption leading-relaxed text-muted">
        Work mode appears in Settings for these accounts. Turning it off takes it away on their
        next launch.
      </p>
      {error && (
        <div className="mb-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {!people ? (
        <Loading label="" />
      ) : (
        <div className="rounded-lg bg-surface px-5 shadow-sm">
          {sorted.map((person) => {
            const on = person.admin || (pending[person.id] ?? person.cafe)
            return (
              <div key={person.id} className="flex min-h-14 items-center gap-3 border-b border-hairline py-2 last:border-b-0">
                <span className="min-w-0 flex-1 truncate text-body text-ink">{person.email}</span>
                {person.admin && <Tag>Admin</Tag>}
                <Switch
                  checked={on}
                  disabled={person.admin || person.id in pending}
                  label={`Work mode for ${person.email}`}
                  onChange={(next) => void flip(person, next)}
                />
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
