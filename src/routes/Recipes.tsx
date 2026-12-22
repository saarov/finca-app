import { Link, useSearchParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Facts } from '../components/SetupCard'
import { FlavourChips } from '../components/FlavourChips'
import { Chip, EmptyState, ErrorNote, Label, ListSkeleton, SectionHeading } from '../components/ui'
import { IconChevron } from '../components/Icons'
import { listRecipeRatings, listRecipes } from '../lib/db'
import { FLAVOURS, flavourNote, timesBrewed, trackRecord, useLibrary, type TrackRecord } from '../lib/library'
import { noteTint } from '../lib/tastingNotes'
import { METHOD_LIST } from '../lib/methods'
import { setupFacts, setupFromRecipe, type LoadableRecipe } from '../lib/recipes'
import { useBrewSession } from '../lib/brewSession'
import { useAsync } from '../lib/useAsync'

/** What a row needs, which a library recipe and a saved one both have. */
type Listed = LoadableRecipe & {
  name: string
  flavours?: string[]
  suits?: string | null
  award?: string | null
}

type View = 'library' | 'champions' | 'yours'

const VIEWS: { id: View; label: string }[] = [
  { id: 'library', label: 'Library' },
  { id: 'champions', label: 'Champions' },
  { id: 'yours', label: 'Yours' },
]

/**
 * Every recipe there is to brew: the premade library, the ones that won a
 * world championship, and the person's own.
 *
 * Three lists behind a switch rather than one long one, because they answer
 * different questions: "what could I make?", "how do the champions do it?"
 * and "where is the one I saved?". A champion's recipe is a library one with
 * an award, kept apart because it was written for one rare coffee and often
 * for gear most kitchens have not got; it is no place to land by accident.
 * The library opens first, since the Brew tab's own picker already has the
 * saved ones. Both are grouped by method, with the method on the Brew tab at
 * the top: whoever came from the AeroPress tab wants those first.
 *
 * Which list and which flavour are in the address, so coming back from a
 * recipe finds the screen as it was left.
 */
export function Recipes() {
  const { setup } = useBrewSession()
  const [params, setParams] = useSearchParams()
  const view = VIEWS.find(({ id }) => id === params.get('view'))?.id ?? 'library'
  const yours = view === 'yours'
  const flavour = params.get('flavour')

  const { library, error: libraryError } = useLibrary()
  const { data: mine, error: mineError } = useAsync(listRecipes)
  const { data: ratings } = useAsync(listRecipeRatings)

  const set = (next: { view?: View; flavour?: string }) =>
    setParams(
      {
        ...(next.view && next.view !== 'library' ? { view: next.view } : {}),
        ...(next.flavour ? { flavour: next.flavour } : {}),
      },
      { replace: true },
    )

  const premade = library?.filter((r) => Boolean(r.award) === (view === 'champions')) ?? null
  const all: Listed[] | null = yours ? mine : premade
  const error = yours ? mineError : libraryError
  const shown = (all ?? []).filter((r) => yours || !flavour || r.flavours?.includes(flavour))
  const methods = [...METHOD_LIST].sort(
    (a, b) => Number(b.id === setup.method) - Number(a.id === setup.method),
  )
  // Only the flavours something is made for: a chip that finds nothing is a dead end.
  const offered = FLAVOURS.filter(({ name }) => (premade ?? []).some((r) => r.flavours.includes(name)))

  return (
    <Screen title="Recipes" back="/">
      <ListSwitch view={view} onChange={(next) => set({ view: next })} />

      {!yours && offered.length > 0 && (
        <div className="mt-7" role="group" aria-label="Flavour">
          <Label>Flavour</Label>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {offered.map(({ name }) => (
              <Chip
                key={name}
                size="sm"
                selected={flavour === name}
                tint={noteTint(flavourNote(name))}
                onClick={() => set({ view, flavour: flavour === name ? undefined : name })}
              >
                {name}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8 space-y-8">
        {all === null ? (
          error ? (
            <ErrorNote>{error}</ErrorNote>
          ) : (
            <ListSkeleton />
          )
        ) : shown.length === 0 ? (
          yours ? (
            <EmptyState
              title="None of your own yet"
              body="Save one from the library, from a brew in History, or from the setup on the Brew tab."
            />
          ) : (
            <EmptyState title="Nothing here yet" body="Recipes to try will show up here." />
          )
        ) : (
          methods.map((method) => {
            const rows = shown.filter((recipe) => recipe.method === method.id)
            if (rows.length === 0) return null
            return (
              <section key={method.id}>
                <SectionHeading>{method.label}</SectionHeading>
                <div className="rounded-lg bg-surface px-4 shadow-sm">
                  {rows.map((recipe) => (
                    <RecipeRow
                      key={recipe.id}
                      recipe={recipe}
                      record={trackRecord((ratings ?? []).filter((r) => r.recipe_id === recipe.id))}
                    />
                  ))}
                </div>
              </section>
            )
          })
        )}
      </div>
    </Screen>
  )
}

/**
 * Library, Champions or Yours: which list this is.
 *
 * The sliding switch from the sign-in screen, across the whole column, and not
 * two more chips. As chips they sat over the flavour chips in the same shape,
 * and the two rows read as one set of filters, when one chooses the list and
 * the other narrows it. The label over the flavours is the other half of that.
 */
function ListSwitch({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div role="group" aria-label="Which recipes" className="relative grid grid-cols-3 rounded-sm bg-raised p-1">
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-[0.625rem] bg-thumb shadow-sm transition-transform duration-(--duration-base) ease-(--ease-out)"
        style={{ transform: `translateX(${VIEWS.findIndex(({ id }) => id === view) * 100}%)` }}
      />
      {VIEWS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={view === id}
          onClick={() => onChange(id)}
          className={`relative min-h-11 text-small font-semibold transition-colors duration-(--duration-tap) ${
            view === id ? 'text-ink' : 'text-muted'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function RecipeRow({ recipe, record }: { recipe: Listed; record: TrackRecord }) {
  return (
    <Link
      to={`/recipes/${recipe.id}`}
      className="press-subtle flex items-center gap-3 border-b border-hairline py-4 last:border-b-0"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium text-ink">{recipe.name}</span>
        {/* On a champion's the title says more than the coffee it was won with. */}
        {(recipe.award ?? recipe.suits) && (
          <span className="mt-0.5 block text-caption text-muted">{recipe.award ?? recipe.suits}</span>
        )}
        <Facts
          facts={setupFacts(setupFromRecipe(recipe), true)}
          className="mt-0.5 text-caption !text-muted"
        />
        {recipe.flavours && <FlavourChips flavours={recipe.flavours} className="mt-1.5" />}
        {record.times > 0 && (
          <span className="tnum mt-1.5 block text-caption text-muted">
            {timesBrewed(record.times)}
            {record.average !== null && ` · ${record.average} average`}
          </span>
        )}
      </span>
      <IconChevron className="h-4 w-4 shrink-0 text-faint" />
    </Link>
  )
}
