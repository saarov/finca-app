import { Link, useSearchParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Facts } from '../components/SetupCard'
import { FlavourChips } from '../components/FlavourChips'
import { Chip, EmptyState, ErrorNote, ListSkeleton, SectionHeading } from '../components/ui'
import { IconChevron } from '../components/Icons'
import { listRecipeRatings, listRecipes } from '../lib/db'
import { FLAVOURS, flavourNote, timesBrewed, trackRecord, useLibrary, type TrackRecord } from '../lib/library'
import { noteTint } from '../lib/tastingNotes'
import { METHOD_LIST } from '../lib/methods'
import { setupFacts, setupFromRecipe, type LoadableRecipe } from '../lib/recipes'
import { useBrewSession } from '../lib/brewSession'
import { useAsync } from '../lib/useAsync'

/** What a row needs, which a library recipe and a saved one both have. */
type Listed = LoadableRecipe & { name: string; flavours?: string[]; suits?: string | null }

/**
 * Every recipe there is to brew: the premade library, and the person's own.
 *
 * Two lists behind a switch rather than one long one, because they answer
 * different questions: "what could I make?" and "where is the one I saved?".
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
  const yours = params.get('view') === 'yours'
  const flavour = params.get('flavour')

  const { library, error: libraryError } = useLibrary()
  const { data: mine, error: mineError } = useAsync(listRecipes)
  const { data: ratings } = useAsync(listRecipeRatings)

  const set = (next: Record<string, string>) => setParams(next, { replace: true })

  const all: Listed[] | null = yours ? mine : library
  const error = yours ? mineError : libraryError
  const shown = (all ?? []).filter((r) => yours || !flavour || r.flavours?.includes(flavour))
  const methods = [...METHOD_LIST].sort(
    (a, b) => Number(b.id === setup.method) - Number(a.id === setup.method),
  )
  // Only the flavours something is made for: a chip that finds nothing is a dead end.
  const offered = FLAVOURS.filter(({ name }) => (library ?? []).some((r) => r.flavours.includes(name)))

  return (
    <Screen title="Recipes" back="/">
      <div className="flex gap-2">
        <Chip choice selected={!yours} onClick={() => set({})}>
          Library
        </Chip>
        <Chip choice selected={yours} onClick={() => set({ view: 'yours' })}>
          Yours
        </Chip>
      </div>

      {!yours && offered.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Flavour">
          {offered.map(({ name }) => (
            <Chip
              key={name}
              size="sm"
              selected={flavour === name}
              tint={noteTint(flavourNote(name))}
              onClick={() => set(flavour === name ? {} : { flavour: name })}
            >
              {name}
            </Chip>
          ))}
        </div>
      )}

      <div className="mt-6 space-y-8">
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

function RecipeRow({ recipe, record }: { recipe: Listed; record: TrackRecord }) {
  return (
    <Link
      to={`/recipes/${recipe.id}`}
      className="press-subtle flex items-center gap-3 border-b border-hairline py-4 last:border-b-0"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium text-ink">{recipe.name}</span>
        {recipe.suits && <span className="mt-0.5 block text-caption text-muted">{recipe.suits}</span>}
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
