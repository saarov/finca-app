import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { RecipePlan } from '../components/BrewOverview'
import { FlavourChips } from '../components/FlavourChips'
import { BrewRow } from '../components/BrewRow'
import { Button, ErrorNote, Loading, Row, SectionHeading } from '../components/ui'
import { createRecipe, listBrewsForRecipe, listRecipes } from '../lib/db'
import { CHAMPION_PHOTOS, timesBrewed, trackRecord, useLibrary, type ChampionPhoto } from '../lib/library'
import { setupFromRecipe } from '../lib/recipes'
import { methodLabel } from '../lib/methods'
import { round } from '../lib/format'
import { useBrewSession } from '../lib/brewSession'
import { useAsync } from '../lib/useAsync'
import { toast } from '../lib/toast'

/**
 * One recipe, from the library or the person's own: what it is for, how it
 * goes, and how it has gone.
 *
 * Found in the two lists rather than asked for by itself. Both are kept on
 * the phone, so a recipe opens with no signal, and an address that is in
 * neither is a recipe that has gone.
 */
export function RecipeDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { applyRecipe, timer } = useBrewSession()
  const { library, error: libraryError } = useLibrary()
  const { data: mine, error: mineError } = useAsync(listRecipes)
  const { data: brews } = useAsync(() => listBrewsForRecipe(id!), [id])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const own = mine?.find((r) => r.id === id) ?? null
  const premade = library?.find((r) => r.id === id) ?? null
  const photo = premade ? CHAMPION_PHOTOS[premade.id] : undefined
  const recipe = own ?? premade
  const back = own ? '/recipes?view=yours' : premade?.award ? '/recipes?view=champions' : '/recipes'

  if (!recipe) {
    const failed = libraryError ?? mineError
    const waiting = (library === null && !libraryError) || (mine === null && !mineError)
    return (
      <Screen title="Recipe" back={back}>
        {waiting ? <Loading /> : <ErrorNote>{failed ?? 'That recipe no longer exists.'}</ErrorNote>}
      </Screen>
    )
  }

  const setup = setupFromRecipe(recipe)
  const record = brews && trackRecord(brews)
  // The best-rated, and the latest of those when several tie: the list is
  // newest first, and only a higher score takes the place.
  const best = (brews ?? []).reduce<NonNullable<typeof brews>[number] | null>(
    (top, brew) => (brew.rating !== null && brew.rating > (top?.rating ?? 0) ? brew : top),
    null,
  )

  const keep = async () => {
    setSaving(true)
    setError(null)
    try {
      await createRecipe({ name: recipe.name, method: recipe.method, setup: recipe.setup })
      setSaved(true)
      toast('Saved to your recipes')
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that recipe.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Screen title={recipe.name} subtitle={`${methodLabel(recipe.method)} · 1:${round(setup.ratio, 1)}`} back={back}>
      {premade && (
        <div className="mb-5 space-y-3">
          {photo && <Portrait photo={photo} />}
          {premade.summary && <p className="text-body leading-relaxed text-ink">{premade.summary}</p>}
          <div>
            {premade.award && <p className="text-caption leading-relaxed text-muted">Won: {premade.award}</p>}
            {premade.suits && (
              <p className="text-caption leading-relaxed text-muted">
                {premade.award ? 'Won with' : 'Made for'}: {premade.suits}
              </p>
            )}
            {premade.source && (
              <p className="text-caption leading-relaxed text-muted">
                Recipe from{' '}
                <a href={premade.source} target="_blank" rel="noreferrer" className="font-medium text-accent">
                  {new URL(premade.source).hostname.replace(/^www\./, '')}
                </a>
              </p>
            )}
          </div>
          <FlavourChips flavours={premade.flavours} />
        </div>
      )}

      {/* Loading a recipe resets the timer, so with a brew on the clock the
          button waits rather than ending it. */}
      <Button
        variant="primary"
        full
        className="py-3.5"
        disabled={timer.started}
        onClick={() => {
          applyRecipe(setup)
          navigate('/')
        }}
      >
        Brew this
      </Button>
      {timer.started && (
        <p className="mt-2 text-center text-caption text-muted">
          You have a brew on the clock. Finish it first.
        </p>
      )}
      {premade && (
        <Button full className="mt-3" disabled={saving || saved} onClick={keep}>
          {saved ? 'Saved to your recipes' : 'Save to my recipes'}
        </Button>
      )}
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <div className="mt-8">
        <RecipePlan setup={setup} />
      </div>

      {/* Nothing at all when the brews could not be read: "not brewed yet"
          would be a guess. */}
      {record && (
        <section className="mt-8">
          <SectionHeading>Your brews of it</SectionHeading>
          {record.times === 0 ? (
            <p className="text-caption leading-relaxed text-muted">
              None yet. Once you brew it, how it went shows up here.
            </p>
          ) : (
            <div className="rounded-lg bg-surface px-5 shadow-sm">
              <Row
                label={timesBrewed(record.times)}
                value={record.average === null ? 'Not rated yet' : `${record.average} average`}
              />
              {best && (
                <>
                  <p className="pt-3 text-caption text-muted">Best one</p>
                  <BrewRow brew={best} showDate />
                </>
              )}
            </div>
          )}
        </section>
      )}
    </Screen>
  )
}

/**
 * The champion at work, with the credit the licence asks for: who took it, a
 * link to the photo and to the licence, and that it was cropped.
 *
 * The file is not in the offline copy of the app, so with no signal the whole
 * figure goes rather than leave a credit under a broken picture.
 */
function Portrait({ photo }: { photo: ChampionPhoto }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <figure>
      <img
        src={photo.src}
        alt={photo.alt}
        onError={() => setFailed(true)}
        className="aspect-[3/2] w-full rounded-lg bg-raised object-cover shadow-sm"
      />
      <figcaption className="mt-1.5 text-micro text-muted">
        Photo:{' '}
        <a href={photo.page} target="_blank" rel="noreferrer" className="underline">
          {photo.credit}
        </a>
        ,{' '}
        <a href={photo.licenceUrl} target="_blank" rel="noreferrer" className="underline">
          {photo.licence}
        </a>
        , cropped
      </figcaption>
    </figure>
  )
}
