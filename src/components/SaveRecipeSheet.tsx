import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Facts } from './SetupCard'
import { Button, ErrorNote, Field, TextInput } from './ui'
import { createRecipe, updateBrew } from '../lib/db'
import { recipeSetupOf, setupFacts } from '../lib/recipes'
import { setupFromBrew } from '../lib/brewSession'
import { methodLabel } from '../lib/methods'
import { toast } from '../lib/toast'
import type { Brew, Recipe } from '../lib/types'

/**
 * A past brew, kept as a recipe: a name, and what is about to be saved.
 *
 * The setup is the one "Brew this again" would put on the Brew tab, so the
 * recipe and the repeat cannot disagree about what the brew was.
 */
export function SaveRecipeSheet({
  brew,
  open,
  onClose,
  onSaved,
}: {
  brew: Brew
  open: boolean
  onClose: () => void
  /** `linked`: this brew now counts as one of the new recipe's. */
  onSaved: (recipe: Recipe, linked: boolean) => void
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // What Claude called it is the name it is remembered by, when it had one.
  useEffect(() => {
    if (!open) return
    setName(brew.suggested_name?.slice(0, 40) ?? '')
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const setup = setupFromBrew(brew)
  const trimmed = name.trim()

  const save = async () => {
    if (!trimmed || busy) return
    setBusy(true)
    setError(null)
    try {
      const recipe = await createRecipe({ name: trimmed, method: setup.method, setup: recipeSetupOf(setup) })
      // This brew is why the recipe exists, so its rating is the recipe's
      // first. Unless it already began as another one, which it still did.
      // The recipe is saved either way, so a failure here is not reported.
      const linked = brew.recipe_id
        ? false
        : await updateBrew(brew.id, { recipe_id: recipe.id }).then(
            () => true,
            () => false,
          )
      toast(`Saved “${recipe.name}”`)
      onSaved(recipe, linked)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that recipe.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      title="Save as recipe"
      onClose={onClose}
      dismissible={!busy}
      footer={
        <Button variant="primary" full onClick={save} disabled={busy || !trimmed} className="py-3.5">
          Save recipe
        </Button>
      }
    >
      <Field label="Name">
        <TextInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`Morning ${methodLabel(setup.method).toLowerCase()}`}
          maxLength={40}
          enterKeyHint="done"
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save()
          }}
        />
      </Field>
      <div className="mt-5 rounded-lg bg-surface p-4 shadow-xs">
        <span className="label">{methodLabel(setup.method)}</span>
        <Facts facts={setupFacts(setup, true)} className="mt-1.5 text-body" />
      </div>
      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </Sheet>
  )
}
