import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Button, ErrorNote, Field, TextInput } from './ui'
import { IconEdit, IconPlus } from './Icons'
import { useBrewSession } from '../lib/brewSession'
import { createRecipe, deleteRecipe, listRecipes, updateRecipe } from '../lib/db'
import { matchesRecipe, recipeSetupOf, setupFacts, setupFromRecipe } from '../lib/recipes'
import { useAsync } from '../lib/useAsync'
import { methodLabel } from '../lib/methods'
import { toast } from '../lib/toast'
import type { Recipe } from '../lib/types'

/**
 * Saved recipes for the method on screen, one tap from loaded.
 *
 * Sits directly under the method pills because it is the same kind of
 * choice, one level down: the method says what you are brewing with, the
 * recipe says how. It is set smaller and quieter than the pills above it so
 * the two rows read as a hierarchy rather than as two rows of the same thing.
 *
 * Only this method's recipes are offered. A recipe from another method would
 * switch the method underneath you, and the pills are already the way to do
 * that.
 *
 * Tapping a recipe loads it. Tapping the one already loaded opens it for
 * editing — the pencil inside that chip is what says so. A long-press would
 * have kept the chip cleaner, but nothing else in the app hides an action
 * behind one, and an action nobody finds is one nobody has.
 *
 * If the recipes cannot be read at all — no table yet, or a refusal — the row
 * draws nothing. Offering "Save" into a table that is not there would only
 * turn a missing feature into a broken one.
 */
export function RecipeRow() {
  const { setup, applyRecipe, patchSetup } = useBrewSession()
  const { data: recipes, error, reload, setData } = useAsync(listRecipes)
  const [sheet, setSheet] = useState<'new' | Recipe | null>(null)

  if (error || !recipes) return null

  const mine = recipes.filter((r) => r.method === setup.method)
  const loaded = mine.find((r) => r.id === setup.recipeId) ?? null

  return (
    <>
      <div className="-mx-5 mt-3 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-2 pb-1">
          {mine.map((recipe) => {
            const active = recipe.id === loaded?.id
            const changed = active && !matchesRecipe(setup, recipe)
            return (
              <button
                key={recipe.id}
                type="button"
                onClick={() => (active ? setSheet(recipe) : applyRecipe(setupFromRecipe(recipe)))}
                aria-pressed={active}
                aria-label={active ? `${recipe.name}, loaded. Edit recipe` : `Load ${recipe.name}`}
                className={`press flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[0.8125rem] font-medium transition-colors ${
                  active
                    ? 'border-accent/60 bg-accent-soft text-accent'
                    : 'border-hairline text-muted'
                }`}
              >
                {recipe.name}
                {/* Changed since it was loaded: the tab is no longer saying
                    what the recipe says, and "Save" in the sheet would now
                    mean something. A word rather than a dot, because a dot
                    on a chip is a notification badge everywhere else. */}
                {changed && <span className="font-normal text-muted">· edited</span>}
                {active && <IconEdit className="h-3.5 w-3.5" strokeWidth={1.8} />}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setSheet('new')}
            className="press flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[0.8125rem] font-medium text-accent"
          >
            <IconPlus className="h-3.5 w-3.5" strokeWidth={2} />
            {mine.length === 0 ? 'Save as recipe' : 'Save'}
          </button>
        </div>
      </div>

      <RecipeSheet
        target={sheet}
        onClose={() => setSheet(null)}
        onSaved={(saved) => {
          // Put it in the list at once rather than waiting for the reread, so
          // the chip is there — and lit — by the time the sheet has gone.
          setData((prev) => {
            const rest = (prev ?? []).filter((r) => r.id !== saved.id)
            return sheet === 'new' ? [...rest, saved] : (prev ?? []).map((r) => (r.id === saved.id ? saved : r))
          })
          patchSetup({ recipeId: saved.id })
          setSheet(null)
          reload()
        }}
        onDeleted={(id) => {
          setData((prev) => (prev ?? []).filter((r) => r.id !== id))
          // The numbers stay on the tab; only the name they came from goes.
          if (setup.recipeId === id) patchSetup({ recipeId: null })
          setSheet(null)
          reload()
        }}
      />
    </>
  )
}

function RecipeSheet({
  target,
  onClose,
  onSaved,
  onDeleted,
}: {
  target: 'new' | Recipe | null
  onClose: () => void
  onSaved: (recipe: Recipe) => void
  onDeleted: (id: string) => void
}) {
  const { setup } = useBrewSession()
  const editing = target !== null && target !== 'new' ? target : null
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  // Fresh each time it opens: the name of the recipe being edited, or empty
  // for a new one — never whatever was half-typed the last time.
  useEffect(() => {
    if (target === null) return
    setName(editing?.name ?? '')
    setError(null)
    setConfirmingDelete(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  const changed = editing ? !matchesRecipe(setup, editing) : false
  const trimmed = name.trim()
  const facts = setupFacts(setup, true)

  const save = async () => {
    if (!trimmed) return
    setBusy(true)
    setError(null)
    try {
      const saved = editing
        ? await updateRecipe(editing.id, {
            name: trimmed,
            // Only when the tab has moved on from the recipe. Renaming a
            // recipe should not quietly re-save its numbers as well.
            ...(changed ? { setup: recipeSetupOf(setup) } : {}),
          })
        : await createRecipe({ name: trimmed, method: setup.method, setup: recipeSetupOf(setup) })
      toast(editing ? 'Recipe saved' : `Saved “${saved.name}”`)
      onSaved(saved)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that recipe.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing) return
    setBusy(true)
    setError(null)
    try {
      await deleteRecipe(editing.id)
      toast(`Deleted “${editing.name}”`)
      onDeleted(editing.id)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not delete that recipe.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={target !== null}
      title={editing ? 'Edit recipe' : 'Save as recipe'}
      onClose={onClose}
      footer={
        <Button variant="primary" full onClick={save} disabled={busy || !trimmed} className="py-3.5">
          {editing ? (changed ? 'Save changes' : 'Save name') : 'Save recipe'}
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

      {/* What is about to be kept, so the save is not a leap of faith — and,
          when editing, what it will change to. The unset figures stay faint
          here too: saving a recipe without a grind is allowed, but it should
          be a decision rather than an accident. */}
      <div className="mt-5 rounded-lg bg-surface p-4 shadow-xs">
        <span className="label">
          {editing
            ? changed
              ? 'Saves the Brew tab as it is now'
              : 'Matches the Brew tab'
            : methodLabel(setup.method)}
        </span>
        <p className="tnum mt-1.5 text-[0.9375rem] leading-relaxed text-ink">
          {facts.map((fact, i) => (
            <span key={fact.key} className={fact.unset ? 'text-faint' : undefined}>
              {i > 0 && <span className="text-faint"> · </span>}
              {fact.text}
            </span>
          ))}
        </p>
      </div>

      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {editing && (
        <div className="mt-6 border-t border-hairline pt-5">
          {confirmingDelete ? (
            <div className="rounded-sm border border-danger/35 p-3.5">
              <p className="text-sm leading-relaxed text-muted">
                Delete “{editing.name}”? The Brew tab keeps its numbers; only the saved recipe goes.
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
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="text-[0.8125rem] font-medium text-danger"
            >
              Delete recipe
            </button>
          )}
        </div>
      )}
    </Sheet>
  )
}
