import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Sheet } from './Sheet'
import { Button, Collapse, ErrorNote, Field, TextInput } from './ui'
import { IconCheck, IconChevron, IconEdit, IconSuggest } from './Icons'
import { useBrewSession } from '../lib/brewSession'
import { createRecipe, deleteRecipe, listRecipes, updateRecipe } from '../lib/db'
import {
  matchesRecipe,
  recipeSetupOf,
  setupFacts,
  setupFromRecipe,
  type SetupFact,
} from '../lib/recipes'
import { useAsync } from '../lib/useAsync'
import { cacheOwner } from '../lib/readCache'
import { methodLabel } from '../lib/methods'
import { toast } from '../lib/toast'
import type { Recipe } from '../lib/types'

/**
 * Everything about the brew that is decided before Start, in one card.
 *
 * This used to be three things stacked between the method pills and the
 * clock: a row of recipe chips with a loose "+ Save" at its end, the grind
 * note in its own tinted card, and a line of figures in a third. Each was
 * reasonable alone; together they pushed the timer halfway down the screen
 * and read as three unrelated announcements. They are one subject — the
 * recipe, where it came from, and what the last brew said about its grind —
 * so they share one card, in reading order: which recipe, what it says, and
 * the one thing to change.
 *
 * Two taps live on it and they go to different places, so they are set as
 * two different things. The recipe name is a picker (it wears a chevron and
 * opens the recipe sheet); "Adjust" is a link (it scrolls down to the
 * steppers). The figures themselves are not a button: a line of numbers that
 * does something when touched is a line people touch by accident.
 *
 * Saving, loading, renaming and deleting recipes all happen in the one sheet
 * the name opens. That is also why there is no Save button on the Brew tab
 * any more — it sits at the foot of the sheet, beside the recipes it would
 * join.
 *
 * If recipes cannot be read at all — no table, or a refusal — the picker is
 * left out and the card is the figures and the note alone.
 *
 * `onSuggest` opens the recipe suggester, and is only passed with a
 * connection: offline there is nothing it could do, and a row that answers
 * every tap with an error is worse than no row.
 */
export function SetupCard({
  note,
  onAdjust,
  onSuggest,
  onSuggestIntent,
}: {
  note?: ReactNode
  onAdjust: () => void
  onSuggest?: () => void
  /** A finger is on the suggest row: a moment to start fetching the sheet. */
  onSuggestIntent?: () => void
}) {
  const { setup, applyRecipe, patchSetup } = useBrewSession()
  const { data: fetched, error, reload, setData } = useAsync(listRecipes)
  if (fetched) recipesSeen = { owner: cacheOwner(), list: fetched }
  // Last visit's list until this one's arrives — the same bridge as the
  // grind note's in Brew.tsx. Without it the head of the card read "This
  // brew" for a beat and then became the recipe picker.
  const recipes =
    fetched ?? (recipesSeen && recipesSeen.owner === cacheOwner() ? recipesSeen.list : null)
  const [sheet, setSheet] = useState<SheetMode | null>(null)
  // The note keeps its last content while it closes, so it folds away
  // rather than vanishing and then folding an empty box.
  const lastNote = useRef(note)
  if (note) lastNote.current = note

  const mine = (recipes ?? []).filter((r) => r.method === setup.method)
  const loaded = mine.find((r) => r.id === setup.recipeId) ?? null
  const changed = loaded ? !matchesRecipe(setup, loaded) : false
  // Only a failed read drops the picker. While the list is still on its way
  // the picker is drawn, just not live, so the head of the card does not
  // change from one thing to another a moment after it appears.
  const available = !error

  return (
    <>
      <section className="mt-4 overflow-hidden rounded-lg bg-surface shadow-xs">
        <div className="px-4 pb-3.5 pt-3">
          <div className="flex items-center justify-between gap-3">
            {available ? (
              <button
                type="button"
                onClick={() => setSheet('list')}
                disabled={recipes === null}
                aria-label={loaded ? `Recipe: ${loaded.name}. Change recipe` : 'Recipes'}
                className="press -my-2.5 -ml-1 flex min-h-11 min-w-0 items-center gap-1 rounded-sm px-1 py-2.5 text-body font-medium"
              >
                <span className={`truncate ${loaded ? 'text-ink' : 'text-muted'}`}>
                  {loaded ? loaded.name : 'Recipes'}
                </span>
                {/* A word rather than a dot: a dot on a name is a notification
                    badge everywhere else. */}
                {changed && <span className="shrink-0 font-normal text-faint">· edited</span>}
                <IconChevron className="h-3.5 w-3.5 shrink-0 rotate-90 text-faint" strokeWidth={2} />
              </button>
            ) : (
              <span className="label">This brew</span>
            )}
            <button
              type="button"
              onClick={onAdjust}
              className="press -my-2.5 -mr-2 shrink-0 px-2 py-3 text-caption font-medium text-accent"
            >
              Adjust
            </button>
          </div>
          <Facts facts={setupFacts(setup)} className="mt-1.5 text-lead" />
        </div>
        {/* A row of the card rather than a button beside it: a suggestion is
            another way of arriving at the figures just above, the same as
            the recipe picker is. Held open with a height when the
            connection comes and goes, like the note under it. */}
        <Collapse open={Boolean(onSuggest)} animateOnMount={false}>
          <button
            type="button"
            onClick={onSuggest}
            onPointerDown={onSuggestIntent}
            className="press flex min-h-11 w-full items-center gap-2.5 border-t border-hairline px-4 py-2.5 text-left"
          >
            <IconSuggest className="h-[18px] w-[18px] shrink-0 text-accent" strokeWidth={1.7} />
            <span className="text-small font-medium text-accent">Suggest a recipe</span>
            <IconChevron className="ml-auto h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={2} />
          </button>
        </Collapse>
        {/* A note that is known when the card mounts is simply there; one
            that arrives after (the first visit, or a method switch) opens on
            a height rather than shoving the timer down in one frame. */}
        <Collapse open={Boolean(note)} animateOnMount={false}>
          {note ?? lastNote.current}
        </Collapse>
      </section>

      <RecipeSheet
        mode={sheet}
        recipes={mine}
        loaded={loaded}
        onMode={setSheet}
        onClose={() => setSheet(null)}
        onLoad={(recipe) => {
          applyRecipe(setupFromRecipe(recipe))
          setSheet(null)
        }}
        onSaved={(saved, isNew) => {
          // In the list at once rather than after the reread, so the name on
          // the card has changed by the time the sheet has gone.
          setData((prev) => {
            const rest = prev ?? []
            return isNew ? [...rest, saved] : rest.map((r) => (r.id === saved.id ? saved : r))
          })
          patchSetup({ recipeId: saved.id })
          setSheet(null)
          reload()
        }}
        onDeleted={(id) => {
          setData((prev) => (prev ?? []).filter((r) => r.id !== id))
          // The numbers stay on the tab; only the name they came from goes.
          if (setup.recipeId === id) patchSetup({ recipeId: null })
          setSheet('list')
          reload()
        }}
      />
    </>
  )
}

/**
 * The recipe list from the last time the card was on screen, for the life of
 * the page. `listRecipes` is behind `cached()`, but that cache is IndexedDB
 * and answers a promise later, which is still a frame or several of the
 * wrong header. The fresh read replaces it on every mount. Tagged with whose
 * list it is, so a different account signing in never sees it.
 */
let recipesSeen: { owner: string | null; list: Recipe[] } | null = null

/** `15 g · 1:16 · no temp · no grind`, with the unset ones in the faint ink. */
export function Facts({ facts, className = '' }: { facts: SetupFact[]; className?: string }) {
  return (
    <p className={`tnum leading-snug text-ink ${className}`}>
      {facts.map((fact, i) => (
        <span key={fact.key} className={fact.unset ? 'text-faint' : undefined}>
          {i > 0 && <span className="text-faint"> · </span>}
          {/* Each figure kept whole — "4 stages" broken across two lines
              reads as a 4 and a word — so a long line breaks at a dot. */}
          <span className="whitespace-nowrap">{fact.text}</span>
        </span>
      ))}
    </p>
  )
}

/* -------------------------------------------------------------------------- */

type SheetMode = 'list' | 'new' | Recipe

/**
 * The recipe sheet: the list, and the form for saving or editing one.
 *
 * One sheet that changes what it shows rather than a sheet that opens
 * another, so "Back" is always one tap and there is never a stack of two
 * half-screens to dismiss.
 */
function RecipeSheet({
  mode,
  recipes,
  loaded,
  onMode,
  onClose,
  onLoad,
  onSaved,
  onDeleted,
}: {
  mode: SheetMode | null
  recipes: Recipe[]
  loaded: Recipe | null
  onMode: (mode: SheetMode) => void
  onClose: () => void
  onLoad: (recipe: Recipe) => void
  onSaved: (recipe: Recipe, isNew: boolean) => void
  onDeleted: (id: string) => void
}) {
  const { setup } = useBrewSession()
  const editing = mode !== null && mode !== 'list' && mode !== 'new' ? mode : null
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  // Fresh each time the form opens: the name of the recipe being edited, or
  // empty for a new one — never whatever was half-typed the last time.
  useEffect(() => {
    if (mode === null || mode === 'list') return
    setName(editing?.name ?? '')
    setError(null)
    setConfirmingDelete(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  const changed = editing ? !matchesRecipe(setup, editing) : false
  const trimmed = name.trim()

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
      onSaved(saved, !editing)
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

  const listing = mode === 'list' || mode === null

  const list =
    recipes.length === 0 ? (
      <p className="text-small leading-relaxed text-muted">
        Nothing saved for {methodLabel(setup.method).toLowerCase()} yet. Set the brew up the way you
        like it and save it here — next time it is one tap.
      </p>
    ) : (
      <div className="rounded-lg bg-surface px-4 shadow-xs">
        {recipes.map((recipe) => {
          const active = recipe.id === loaded?.id
          return (
            <div
              key={recipe.id}
              className="flex items-center gap-2 border-b border-hairline last:border-b-0"
            >
              <button
                type="button"
                onClick={() => onLoad(recipe)}
                aria-current={active || undefined}
                className="press flex min-w-0 flex-1 items-center gap-3 py-3.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-body font-medium ${
                      active ? 'text-accent' : 'text-ink'
                    }`}
                  >
                    {recipe.name}
                  </span>
                  <Facts
                    facts={setupFacts(setupFromRecipe(recipe), true)}
                    className="mt-0.5 truncate text-caption !text-muted"
                  />
                </span>
                {active && <IconCheck className="h-4 w-4 shrink-0 text-accent" strokeWidth={2} />}
              </button>
              <button
                type="button"
                onClick={() => onMode(recipe)}
                aria-label={`Edit ${recipe.name}`}
                className="press -mr-2 shrink-0 p-2.5 text-faint"
              >
                <IconEdit className="h-4 w-4" strokeWidth={1.8} />
              </button>
            </div>
          )
        })}
      </div>
    )

  const form = (
    <>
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
          when editing, what it will change to. */}
      <div className="mt-5 rounded-lg bg-surface p-4 shadow-xs">
        <span className="label">
          {editing ? (changed ? 'Will be saved as' : 'Unchanged') : methodLabel(setup.method)}
        </span>
        <Facts facts={setupFacts(setup, true)} className="mt-1.5 text-body" />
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
              className="text-caption font-medium text-danger"
            >
              Delete recipe
            </button>
          )}
        </div>
      )}
    </>
  )

  return (
    <Sheet
      open={mode !== null}
      title={
        listing
          ? `${methodLabel(setup.method)} recipes`
          : editing
            ? 'Edit recipe'
            : 'Save as recipe'
      }
      onClose={onClose}
      footer={
        listing ? (
          <Button variant="primary" full onClick={() => onMode('new')} className="py-3.5">
            Save this setup as a recipe
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button variant="quiet" onClick={() => onMode('list')} disabled={busy}>
              Back
            </Button>
            <Button
              variant="primary"
              full
              onClick={save}
              disabled={busy || !trimmed}
              className="py-3.5"
            >
              {editing ? (changed ? 'Save changes' : 'Save name') : 'Save recipe'}
            </Button>
          </div>
        )
      }
    >
      {listing ? list : form}
    </Sheet>
  )
}
