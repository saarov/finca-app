import { useLayoutEffect, useRef, useState } from 'react'
import { useBrewSession } from '../lib/brewSession'
import { useAsync } from '../lib/useAsync'
import { cacheOwner } from '../lib/readCache'
import { formatClock } from '../lib/format'
import { iceSplit, targetWaterG } from '../lib/methods'
import {
  WORK_CUPS,
  listWorkLineup,
  recipeName,
  recipeSummary,
  setupForWorkRecipe,
  type WorkCoffee,
  type WorkRecipe,
} from '../lib/work'
import { ErrorNote, Label } from './ui'
import { OverviewTile } from './BrewOverview'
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

export function WorkCard({ onOverview }: { onOverview?: () => void }) {
  const { setup, applyRecipe } = useBrewSession()
  const { data: fetched, error, reload } = useAsync(listWorkLineup)
  if (fetched) lineupSeen = { owner: cacheOwner(), list: fetched }
  // Last visit's list until this one's arrives, as the recipe card does.
  const lineup = fetched ?? (lineupSeen && lineupSeen.owner === cacheOwner() ? lineupSeen.list : null)
  const [choosing, setChoosing] = useState(false)

  const current =
    lineup
      ?.flatMap((coffee) => coffee.work_recipes.map((recipe) => ({ coffee, recipe })))
      .find(({ recipe }) => recipe.id === setup.workRecipeId) ?? null

  // Set once a recipe is chosen on this card, for the fade below; a coffee
  // picked from the list shows its card with no fade, as on first showing.
  const [switched, setSwitched] = useState(false)

  // How many cups the setup is brewing: its dose as a whole number of the
  // recipe's own one-cup dose, or null when the dose has been set to
  // something else by hand in the dose field below. Read back from the setup,
  // like the coffee, so it survives a reload.
  const cupsOf = (recipe: WorkRecipe | null) => {
    if (!recipe) return null
    const one = setupForWorkRecipe(recipe).doseG
    const n = setup.doseG / one
    return Math.abs(n - Math.round(n)) < 0.01 && n >= 1 && n <= MAX_CUPS ? Math.round(n) : null
  }
  const cups = cupsOf(current?.recipe ?? null)

  // A recipe goes on at the number of cups already chosen, so switching
  // recipe or coffee mid-order keeps the 2 or 3 someone asked for.
  const choose = (recipe: WorkRecipe, n = cups ?? 1) => {
    const next = setupForWorkRecipe(recipe)
    applyRecipe({ ...next, doseG: next.doseG * n })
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
                  onClick={() => {
                    if (!first) return
                    setSwitched(false)
                    choose(first)
                  }}
                  className="press flex w-full items-center gap-3 px-5 py-3.5 text-left disabled:opacity-40"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold text-ink">{coffee.name}</span>
                    <span className="mt-0.5 block text-caption text-muted">
                      {[coffee.origin, coffee.process].filter(Boolean).join(' · ')}
                    </span>
                    {coffee.flavours && <span className="mt-0.5 block text-caption text-faint">{coffee.flavours}</span>}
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
  // Iced, the water is what is poured and the ice is said beside it, as the
  // Brew tab's own readout does: 168 g poured onto 72 g of ice, not 240 g.
  const { iceG, brewWaterG: water } = iceSplit(targetWaterG(setup.doseG, setup.ratio), setup.iced, setup.icePct)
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

      <RecipeRow
        options={WORK_CUPS.flatMap((cup) => {
          const option = coffee.work_recipes.find((r) => r.cup === cup.id)
          return option ? [{ id: option.id, label: cup.label, short: cup.short, recipe: option }] : []
        })}
        selected={recipe.id}
        onChoose={(option) => {
          setSwitched(true)
          choose(option)
        }}
      />

      {/* Keyed on the recipe, so a switch mounts it afresh and it fades in
          as the pill arrives, rather than the words changing under the eye.
          Not on the first showing (`switched`): the card itself arriving is
          not a change to mark. Opacity only, `route-in`, so nothing in the
          card shifts. */}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p key={recipe.id} className={`min-w-0 text-small font-semibold text-ink ${switched ? 'route-in' : ''}`}>
          {recipeName(recipe)}
        </p>
        <CupsPicker cups={cups} onChoose={(n) => choose(recipe, n)} />
      </div>
      <div key={recipe.id} className={switched ? 'route-in' : undefined}>
        {recipeSummary(recipe) && (
          <p className="mt-1 text-caption leading-relaxed text-muted">{recipeSummary(recipe)}</p>
        )}
        {/* Each figure kept whole ("72 g ice", never "72 g" and "ice"), and the
            lines balanced, so an iced recipe's longer line breaks between
            figures, evenly, rather than leaving the time alone on a second. */}
        <p className="tnum mt-3 text-caption text-balance text-muted">
          {[
            `${setup.doseG} g`,
            `${water} g water`,
            iceG > 0 ? `${iceG} g ice` : null,
            setup.tempC !== null ? `${setup.tempC} °C` : null,
            setup.grind ? `EK43 ${setup.grind}` : null,
            formatClock(setup.targetS),
          ]
            .filter(Boolean)
            .map((figure, i) => (
              <span key={i}>
                {i > 0 && ' · '}
                <span className="whitespace-nowrap">{figure}</span>
              </span>
            ))}
        </p>
      </div>

      {/* The steps, on the card rather than under Start as on the ordinary
          Brew tab: at the bar the card is what is read first, and the owner
          wanted the way into them in sight with the coffee, not a scroll
          below the timer. */}
      {onOverview && <OverviewTile onOpen={onOverview} />}

      {(coffee.about_en || coffee.about_he) && (
        <AboutCoffee key={coffee.id} en={coffee.about_en ?? null} he={coffee.about_he ?? null} />
      )}
    </section>
  )
}

const MAX_CUPS = 3

/**
 * How many cups to brew, on the card itself rather than through the dose
 * field further down the tab, because at the bar it is the first thing an
 * order says. Each recipe is written for one cup (the house 15 g), so two or
 * three multiply the dose; the plan's pours are fractions of the water, so
 * every pour scales with it, and the ice of the iced recipe with the water.
 * The times and the grind stay the recipe's: what a bigger bed wants there
 * is the barista's call, and the grind field below is where to make it.
 *
 * One up to three, which is what a V60 02 holds, as a minus and a plus
 * around the count: the owner's choice over three numbered buttons, which
 * read as one more segmented row on a card that already has one. It shares
 * the line of the recipe's name rather than having a row of its own, and the
 * minus and the plus go faint at the ends.
 */
function CupsPicker({ cups, onChoose }: { cups: number | null; onChoose: (n: number) => void }) {
  // With the dose set by hand to something else, either button puts the
  // recipe back at one cup, the house dose, rather than stepping from a
  // number that is not there.
  const less = cups === null ? 1 : Math.max(1, cups - 1)
  const more = cups === null ? 1 : Math.min(MAX_CUPS, cups + 1)
  const button =
    'press flex size-11 shrink-0 items-center justify-center rounded-full text-lead text-ink transition-opacity duration-(--duration-quick) disabled:opacity-30'
  return (
    <div className="flex shrink-0 items-center rounded-full bg-raised p-0.5" role="group" aria-label="Cups">
      <button
        type="button"
        aria-label="One cup fewer"
        disabled={cups === 1}
        onClick={() => onChoose(less)}
        className={button}
      >
        −
      </button>
      {/* Keyed on the count so a new number fades in, as a new recipe's words
          do, rather than swapping under the thumb. Wide enough for "3 cups"
          either way, so the buttons never move. */}
      <span
        key={cups ?? 'custom'}
        aria-live="polite"
        className="route-in tnum w-14 text-center text-caption font-medium text-ink"
      >
        {cups === null ? 'Custom' : cups === 1 ? '1 cup' : `${cups} cups`}
      </span>
      <button
        type="button"
        aria-label="One cup more"
        disabled={cups === MAX_CUPS}
        onClick={() => onChoose(more)}
        className={button}
      >
        +
      </button>
    </div>
  )
}

type AboutLang = 'en' | 'he'
const LANG_KEY = 'work:aboutLang'

function savedLang(): AboutLang {
  try {
    return localStorage.getItem(LANG_KEY) === 'he' ? 'he' : 'en'
  } catch {
    return 'en'
  }
}

/**
 * A section title is a paragraph of one short line with no full stop: "The
 * farm", "בכוס". No marker, so the build that first showed these texts,
 * which drew every paragraph alike, shows a title as a short line of its own
 * rather than as a stray "#" (see scripts/work/about.mjs).
 */
function isTitle(para: string): boolean {
  return !para.includes('\n') && para.length <= 32 && !/[.:;!?]$/.test(para)
}

/** The text as sections: a title and the paragraphs under it, or no title for text before the first. */
function aboutSections(text: string): { title: string | null; body: string[] }[] {
  const sections: { title: string | null; body: string[] }[] = []
  for (const para of text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    if (isTitle(para)) sections.push({ title: para, body: [] })
    else if (sections.length) sections[sections.length - 1].body.push(para)
    else sections.push({ title: null, body: [para] })
  }
  return sections.filter((section) => section.body.length > 0)
}

/**
 * What the coffee is and where it comes from, at the foot of the card: the
 * farm or mill, the variety, the process, what to expect in the cup.
 * Written by hand from Unico's page and what is published about the farm
 * (scripts/work/about.mjs), in English and Hebrew, since the bar works in
 * both.
 *
 * Closed until asked for (it slides open and shut, below), and below the
 * figures, because on a busy bar the card's job is the recipe and Start, and four paragraphs above them would
 * push Start off a short screen. Closed again for each coffee (the card keys
 * it on the coffee), since having read about one is no reason to have the
 * next one open.
 *
 * The language is the phone's, kept in localStorage: whoever reads Hebrew
 * reads it for every coffee, and nothing about it needs to follow the
 * account. With only one language written, that one is shown and the switch
 * is not.
 */
function AboutCoffee({ en, he }: { en: string | null; he: string | null }) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<AboutLang>(savedLang)
  const lang: AboutLang = !he ? 'en' : !en ? 'he' : chosen
  const text = (lang === 'he' ? he : en) ?? ''
  const choose = (next: AboutLang) => {
    setChosen(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // Private mode: the choice holds for this visit.
    }
  }

  return (
    <div className="-mx-5 -mb-5 mt-4 border-t border-hairline">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="press-subtle flex min-h-11 w-full items-center gap-3 px-5 py-3 text-left"
      >
        <span className="min-w-0 flex-1 text-small font-medium text-ink">About this coffee</span>
        <IconChevron
          className={`h-4 w-4 shrink-0 text-faint transition-transform duration-(--duration-quick) ${open ? '-rotate-90' : 'rotate-90'}`}
          strokeWidth={2}
        />
      </button>
      {/* Always mounted, and folded by its grid row rather than removed, so
          closing slides it shut as opening slides it open: a block that
          vanishes in one frame took the card's foot with it in a jump. The
          row animates from 0fr to 1fr, which is the one way to transition to
          a height the text decides; the fade rides along so the words are not
          seen being cut by the edge. Inert while shut, so its buttons are
          neither tabbed to nor read out. */}
      <div
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-(--duration-slow) ease-in-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="px-5 pb-5">
            {en && he && (
              <div className="flex justify-end">
                <div className="flex gap-0.5 rounded-full bg-raised p-0.5" role="group" aria-label="Language">
                  {(
                    [
                      ['en', 'English', 'en'],
                      ['he', 'עברית', 'he'],
                    ] as const
                  ).map(([id, label, langAttr]) => (
                    <button
                      key={id}
                      type="button"
                      lang={langAttr}
                      aria-pressed={lang === id}
                      onClick={() => choose(id)}
                      className={`press min-h-9 rounded-full px-3 text-caption font-medium transition-colors duration-(--duration-quick) ${
                        lang === id ? 'bg-accent-fill text-on-accent shadow-sm' : 'text-muted'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* Keyed on the language so a switch fades the new text in rather
              than swapping it under the eye, as the recipe text does. */}
            <div
              key={lang}
              lang={lang}
              dir={lang === 'he' ? 'rtl' : 'ltr'}
              className={`route-in mt-3 space-y-4 ${lang === 'he' ? 'text-right' : ''}`}
            >
              {aboutSections(text).map((section, i) => (
                <section key={i}>
                  {section.title && <h3 className="text-caption font-semibold text-ink">{section.title}</h3>}
                  {section.body.map((para, j) => (
                    <p
                      key={j}
                      className={`${section.title || j > 0 ? 'mt-1' : ''} text-small leading-relaxed text-muted`}
                    >
                      {para}
                    </p>
                  ))}
                </section>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

type PillBox = { x: number; w: number; animate: boolean }

/**
 * The filled pill of a segmented row, placed under whichever button carries
 * `data-id={selected}` and slid there by transform and width when the choice
 * changes. Shared by the recipe row and the cups, so the two move alike. Its
 * first placement, and any made while the row is resized, are not animated:
 * a pill sweeping in from the left edge on every visit to the tab would be
 * motion that marks nothing.
 */
function useSlidingPill(row: React.RefObject<HTMLDivElement | null>, selected: string | null, count: number) {
  const [pill, setPill] = useState<PillBox | null>(null)
  const placed = useRef(false)

  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const place = (animate: boolean) => {
      const button = selected === null ? null : el.querySelector<HTMLElement>(`[data-id="${selected}"]`)
      if (!button) {
        setPill(null)
        placed.current = false
        return
      }
      setPill({ x: button.offsetLeft, w: button.offsetWidth, animate })
    }
    place(placed.current)
    if (selected !== null) placed.current = true
    // An observer reports once as soon as it starts watching, which here is
    // the moment the pill sets off; only a real change of width re-places it.
    let width = el.offsetWidth
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth === width) return
      width = el.offsetWidth
      place(false)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [row, selected, count])

  return pill
}

function Pill({ pill }: { pill: PillBox | null }) {
  if (!pill) return null
  return (
    <span
      aria-hidden="true"
      className={`absolute top-0.5 bottom-0.5 left-0 rounded-full bg-accent-fill shadow-sm ${
        pill.animate ? 'transition-[transform,width] duration-(--duration-quick) ease-out' : ''
      }`}
      style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
    />
  )
}

/**
 * The recipes of one coffee as a segmented row, one line however many there
 * are: with the double bloom a fourth chip wrapped onto a line of its own,
 * which read as a separate kind of thing. The segments are their labels'
 * width with almost no padding and share out what is left, so the padding
 * a wide row seems to have costs nothing on a narrow one. Each is the full
 * 44 pt a thumb needs.
 *
 * Even so five full labels need about 310 px, which is more than the row has
 * on any phone but the largest (393 pt gives it 305). So the row's own width
 * decides, by container query, since it is the row and not the screen that
 * matters: from 20rem a label is in full; under it a label with a `short`
 * form uses it, "Double" for the double bloom, whose full name is in the line
 * under the row and in the button's accessible name either way; and under
 * 17rem, a 320 pt phone, the labels drop to micro size and the padding to
 * almost none, which is what fits five across 232 px.
 *
 * The filled pill is one element behind the labels, not a fill on each
 * button, so choosing another recipe slides it across rather than switching
 * one off and another on. It is placed from the chosen button's measured box
 * (the segments are not equal, so no percentage would do) and moves by
 * transform and width. Its first placement, and any made while the row is
 * resized, are not animated: a pill sweeping in from the left edge on every
 * visit to the tab would be motion that marks nothing.
 */
function RecipeRow({
  options,
  selected,
  onChoose,
}: {
  options: { id: string; label: string; short?: string; recipe: WorkRecipe }[]
  selected: string
  onChoose: (recipe: WorkRecipe) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const pill = useSlidingPill(row, selected, options.length)

  return (
    <div
      ref={row}
      className="@container relative mt-4 flex gap-0.5 rounded-full bg-raised p-0.5"
      role="group"
      aria-label="Recipe"
    >
      <Pill pill={pill} />
      {options.map((option) => {
        const on = option.id === selected
        return (
          <button
            key={option.id}
            data-id={option.id}
            type="button"
            aria-pressed={on}
            aria-label={option.label}
            onClick={() => onChoose(option.recipe)}
            className={`press relative min-h-11 flex-auto whitespace-nowrap rounded-full px-0.5 text-micro @min-[17rem]:px-1 @min-[17rem]:text-caption font-medium transition-colors duration-(--duration-quick) ${
              on ? 'text-on-accent' : 'text-muted'
            }`}
          >
            {option.short ? (
              <>
                <span className="@min-[20rem]:hidden">{option.short}</span>
                <span className="hidden @min-[20rem]:inline">{option.label}</span>
              </>
            ) : (
              option.label
            )}
          </button>
        )
      })}
    </div>
  )
}
