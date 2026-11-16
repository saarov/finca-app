import { useState } from 'react'
import { useBrewSession } from '../lib/brewSession'
import { useAsync } from '../lib/useAsync'
import { cacheOwner } from '../lib/readCache'
import { formatClock } from '../lib/format'
import { targetWaterG } from '../lib/methods'
import {
  WORK_CUPS,
  listWorkLineup,
  recipeName,
  recipeSummary,
  setupForWorkRecipe,
  type WorkCoffee,
  type WorkRecipe,
} from '../lib/work'
import { Chip, ErrorNote, Label } from './ui'
import { IconChevron } from './Icons'

/**
 * The top of the Brew tab in Work mode, where the method row, the suggester
 * and the recipe card are otherwise: the coffees on the bar, and for the one
 * chosen, its cups to choose between.
 *
 * Choosing puts the recipe on the tab exactly as a saved recipe would, so
 * everything below (the figures, the plan, the overview, Start) is the Brew
 * tab as it always is. Choosing a coffee puts its first cup on straight
 * away, so a coffee and Start is the whole of it on a busy bar; the other
 * cups are one tap.
 *
 * The coffee on the tab is read back from the setup (`workRecipeId`), not
 * kept here, so it survives a reload and a trip to Settings, and the list
 * only opens again when asked for.
 */

let lineupSeen: { owner: string | null; list: WorkCoffee[] } | null = null

export function WorkCard() {
  const { setup, applyRecipe } = useBrewSession()
  const { data: fetched, error, reload } = useAsync(listWorkLineup)
  if (fetched) lineupSeen = { owner: cacheOwner(), list: fetched }
  // Last visit's list until this one's arrives, as the recipe card does.
  const lineup = fetched ?? (lineupSeen && lineupSeen.owner === cacheOwner() ? lineupSeen.list : null)
  const [choosing, setChoosing] = useState(false)

  const current =
    lineup?.flatMap((coffee) => coffee.work_recipes.map((recipe) => ({ coffee, recipe })))
      .find(({ recipe }) => recipe.id === setup.workRecipeId) ?? null

  const choose = (recipe: WorkRecipe) => {
    applyRecipe(setupForWorkRecipe(recipe))
    setChoosing(false)
  }

  if (error && !lineup) {
    return (
      <section className="mt-4 rounded-lg bg-surface p-5 shadow-sm">
        <Label>Work</Label>
        <div className="mt-3">
          <ErrorNote>Could not load the coffees.</ErrorNote>
        </div>
        <button type="button" onClick={reload} className="press mt-2 min-h-11 text-caption font-medium text-accent">
          Try again
        </button>
      </section>
    )
  }

  if (!lineup) {
    return <section className="mt-4 h-40 rounded-lg bg-surface shadow-sm" aria-busy="true" />
  }

  if (lineup.length === 0) {
    return (
      <section className="mt-4 rounded-lg bg-surface p-5 shadow-sm">
        <Label>Work</Label>
        <p className="mt-2 text-caption leading-relaxed text-muted">
          No coffees on the bar yet. They are added from the admin screen.
        </p>
      </section>
    )
  }

  if (!current || choosing) {
    return (
      <section className="mt-4 rounded-lg bg-surface shadow-sm" aria-label="Coffees">
        <div className="flex items-baseline justify-between px-5 pt-4 pb-1">
          <Label>Which coffee?</Label>
          {current && (
            <button
              type="button"
              onClick={() => setChoosing(false)}
              className="press -my-3 min-h-11 px-1 text-caption font-medium text-accent"
            >
              Cancel
            </button>
          )}
        </div>
        <ul>
          {lineup.map((coffee) => {
            const first = coffee.work_recipes[0]
            return (
              <li key={coffee.id} className="border-t border-hairline first:border-t-0">
                <button
                  type="button"
                  disabled={!first}
                  onClick={() => first && choose(first)}
                  className="press flex w-full items-center gap-3 px-5 py-3.5 text-left disabled:opacity-40"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-ink">{coffee.name}</span>
                    <span className="mt-0.5 block text-caption text-muted">
                      {[coffee.origin, coffee.process].filter(Boolean).join(' · ')}
                    </span>
                    {coffee.flavours && (
                      <span className="mt-0.5 block text-caption text-faint">{coffee.flavours}</span>
                    )}
                  </span>
                  <IconChevron className="h-4 w-4 shrink-0 text-faint" />
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    )
  }

  const { coffee, recipe } = current
  const water = Math.round(targetWaterG(setup.doseG, setup.ratio))
  return (
    <section className="mt-4 rounded-lg bg-surface p-5 shadow-sm" aria-label="Work recipe">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Label>{coffee.origin ?? 'Coffee'}</Label>
          <p className="mt-1 font-display text-title font-semibold tracking-tight text-ink">{coffee.name}</p>
          {coffee.flavours && <p className="mt-0.5 text-caption text-muted">{coffee.flavours}</p>}
        </div>
        <button
          type="button"
          onClick={() => setChoosing(true)}
          className="press -my-2 min-h-11 shrink-0 px-1 text-caption font-medium text-accent"
        >
          Change
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Cup">
        {WORK_CUPS.map((cup) => {
          const option = coffee.work_recipes.find((r) => r.cup === cup.id)
          if (!option) return null
          return (
            <Chip choice key={cup.id} selected={option.id === recipe.id} onClick={() => choose(option)}>
              {cup.label}
            </Chip>
          )
        })}
      </div>

      <p className="mt-4 text-small font-semibold text-ink">{recipeName(recipe)}</p>
      {recipeSummary(recipe) && (
        <p className="mt-1 text-caption leading-relaxed text-muted">{recipeSummary(recipe)}</p>
      )}
      <p className="tnum mt-3 text-caption text-muted">
        {[
          `${setup.doseG} g`,
          `${water} g water`,
          setup.tempC !== null ? `${setup.tempC} °C` : null,
          setup.grind ? `EK43 ${setup.grind}` : null,
          formatClock(setup.targetS),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </section>
  )
}
