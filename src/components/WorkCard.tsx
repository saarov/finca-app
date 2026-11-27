import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBrewSession, type BrewSetup } from '../lib/brewSession'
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
import { hasOverview } from '../lib/brewGuide'
import { IconChevron } from './Icons'

/**
 * The top of the Brew tab in Work mode, where the method row, the suggester
 * and the recipe card are otherwise: the coffees on the bar as a row of
 * cards to swipe through, and on each, its cups to choose between.
 *
 * Choosing puts the recipe on the tab exactly as a saved recipe would, so
 * everything below (the figures, the plan, the overview, Start) is the Brew
 * tab as it always is. Settling on a coffee puts it on straight away, so a
 * swipe and Start is the whole of it on a busy bar; the other cups are one
 * tap.
 *
 * It was a list behind a "Change" link at first: two taps and a screen of
 * names to go from one coffee to the next, and the card the list replaced
 * was gone while it was open. As a carousel the coffee in use is always the
 * card in front, the next one shows its edge at the side to say there is
 * more, and the dots under the row say how many and which. A swipe moves one
 * coffee, never several (`snap-always`), because a flick that sails past
 * three coffees lands on one nobody chose.
 *
 * The coffee on the tab is read back from the setup (`workRecipeId`), not
 * kept here, so it survives a reload and a trip to Settings, and the row
 * opens on it.
 */

let lineupSeen: { owner: string | null; list: WorkCoffee[] } | null = null

/**
 * The country chosen above the coffees, kept here rather than in the card's
 * state because the card is unmounted while a brew runs (it folds away above
 * the timer), and a filter that reset after every brew would have to be
 * chosen again for every cup. Not kept across a reload: it is a way of
 * finding a coffee on this shift, not a setting.
 */
let countrySeen: string | null = null

/** How long the row has to be still before the coffee in front is taken as chosen. */
const SETTLE_MS = 140

export function WorkCard({ onOverview }: { onOverview?: () => void }) {
  const { setup, timer, applyRecipe } = useBrewSession()
  const { data: fetched, error, reload } = useAsync(listWorkLineup)
  if (fetched) lineupSeen = { owner: cacheOwner(), list: fetched }
  // Last visit's list until this one's arrives, as the recipe card does.
  const lineup = fetched ?? (lineupSeen && lineupSeen.owner === cacheOwner() ? lineupSeen.list : null)
  // A coffee with no recipes yet has nothing to put on the tab, so it has no
  // card: one in the row would be a place a swipe could stop where Start
  // would still brew the coffee before it.
  const all = lineup?.filter((coffee) => coffee.work_recipes.length > 0) ?? null

  // The countries on the bar, in the bar's own order, for the row of chips
  // above the cards. A country whose last coffee has been hidden since it was
  // chosen is simply no longer a choice, and the row reads as All again.
  const countries = [...new Set((all ?? []).map((coffee) => coffee.origin).filter((o): o is string => !!o))]
  const [chosenCountry, setChosenCountry] = useState<string | null>(countrySeen)
  const country = chosenCountry && countries.includes(chosenCountry) ? chosenCountry : null
  const chooseCountry = (next: string | null) => {
    countrySeen = next
    setChosenCountry(next)
  }
  const coffees = all && country ? all.filter((coffee) => coffee.origin === country) : all

  // The recipe on the tab is looked for among all the coffees, not only the
  // country's, so the cup it is in still carries to the next coffee when a
  // country is chosen that does not include it.
  const currentRecipe =
    all?.flatMap((coffee) => coffee.work_recipes).find((r) => r.id === setup.workRecipeId) ?? null
  const index = coffees?.findIndex((coffee) => coffee.work_recipes.some((r) => r.id === setup.workRecipeId)) ?? -1

  // What each card offers before it is in front: the cup being brewed now, if
  // that coffee has it, else its first. Swiping from the iced recipe of one
  // coffee to the next is asking for the next one iced, and the card shows
  // that before it lands, so what was seen is what goes on the tab.
  const offered = (coffee: WorkCoffee): WorkRecipe =>
    (currentRecipe && coffee.work_recipes.find((r) => r.cup === currentRecipe.cup)) ?? coffee.work_recipes[0]

  // Set once a recipe is chosen on the card in front, for the fade below; a
  // coffee arrived at by swiping shows its recipe with no fade, since that
  // recipe was already on its card as it came in.
  const [switched, setSwitched] = useState(false)

  // Counts swipes begun, and every card's About folds shut on each: an About
  // left open kept the whole row its height (the cards stretch to the
  // tallest), so the next coffee came in as a tall card with a gap down its
  // middle and its own About pinned to the bottom, and the row only dropped
  // back once the old card was swiped well away. Folding as the swipe starts
  // has the row shrink back while the card is still moving, which is the
  // swipe's own change of state, and the next card arrives at its own size.
  const [folds, setFolds] = useState(0)

  const choose = (recipe: WorkRecipe) => applyRecipe(setupForWorkRecipe(recipe))

  // With none of the coffees in the row on the tab (the first visit, a setup
  // from outside Work mode, or a country just chosen that the coffee on the
  // tab is not from), the first in the row is put on, in the cup already
  // chosen where it has it, since it is the card in front and Start would
  // otherwise brew something the card does not say. Never under a brew: the
  // card is folded away then, but a recipe applied would reset the clock.
  const arriving = index === -1 && coffees?.[0] ? offered(coffees[0]) : null
  useEffect(() => {
    if (arriving && !timer.started) applyRecipe(setupForWorkRecipe(arriving))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arriving?.id, timer.started, applyRecipe])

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

  if (!coffees) {
    return <section className="mt-4 h-40 rounded-lg bg-surface shadow-sm" aria-busy="true" />
  }

  if (coffees.length === 0) {
    return (
      <section className="mt-4 rounded-lg bg-surface p-5 shadow-sm">
        <Label>Work</Label>
        <p className="mt-2 text-caption leading-relaxed text-muted">
          No coffees on the bar yet. They are added from the admin screen.
        </p>
      </section>
    )
  }

  return (
    <>
      {countries.length > 1 && <CountryRow countries={countries} selected={country} onChoose={chooseCountry} />}
      {/* Keyed on the country, so a new choice mounts the row afresh: placed
          straight on its card rather than gliding there from wherever the
          last list left it, past coffees that are no longer in it. */}
      <CoffeeCarousel
        key={country ?? ''}
        coffees={coffees}
        index={Math.max(0, index)}
        onLeave={() => setFolds((n) => n + 1)}
        onSettle={(i) => {
          if (i === index || timer.started) return
          setSwitched(false)
          choose(offered(coffees[i]))
        }}
        renderSlide={(coffee, i) => {
          const live = i === index
          const recipe = live ? currentRecipe! : offered(coffee)
          return (
            <CoffeeSlide
              coffee={coffee}
              recipe={recipe}
              // The card in front reads the tab's own setup, which is what Start
              // brews; the others read the setup their recipe would make.
              setup={live ? setup : setupForWorkRecipe(recipe)}
              fade={live && switched}
              onChoose={(option) => {
                setSwitched(true)
                choose(option)
              }}
              onOverview={onOverview}
              fold={folds}
            />
          )
        }}
      />
    </>
  )
}

/**
 * The row itself: native horizontal scrolling with CSS snap points, so the
 * swipe is the phone's own, with its momentum and its rubber band, and
 * nothing here moves a card by hand. Which card is in front is read off the
 * scroll position, and it is only taken as a choice once the row has been
 * still for a moment and no finger is on it (`SETTLE_MS`, or `scrollend`
 * where the browser has it): a coffee applied mid-drag would be a coffee
 * nobody picked, put on the tab and taken off again a moment later.
 *
 * The row runs out to the screen's edges (`-mx-6`, the frame's padding) and
 * pads itself back in, so each card sits where the old one did and the next
 * one shows the twelve pixels of its edge past the gap. The cards stretch to
 * the tallest, so swiping does not move the timer underneath them up and
 * down by a line of flavour notes; each card's foot (About this coffee) sits
 * at its bottom.
 *
 * The cards not in front are `inert`: their recipe buttons would choose a
 * cup for a coffee that is not on the tab, and a screen reader would read
 * five cards as one. A touch on one still swipes, because the row is what
 * scrolls. The dots are buttons, for a thumb and for anyone who cannot
 * swipe, and scroll to their card the same way a swipe does, so the choice
 * is made in one place.
 */
function CoffeeCarousel({
  coffees,
  index,
  onLeave,
  onSettle,
  renderSlide,
}: {
  coffees: WorkCoffee[]
  index: number
  /** Once per swipe, as soon as the row moves off the card in front. */
  onLeave: () => void
  onSettle: (index: number) => void
  renderSlide: (coffee: WorkCoffee, index: number) => React.ReactNode
}) {
  const row = useRef<HTMLDivElement>(null)
  const dots = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(index)
  const touching = useRef(false)
  const settleTimer = useRef<number | undefined>(undefined)
  const frame = useRef(0)
  const placed = useRef(false)
  // The latest handler, so the listeners below need not be rebound on every
  // render to see the current coffee.
  const settleRef = useRef(onSettle)
  settleRef.current = onSettle
  const leaveRef = useRef(onLeave)
  leaveRef.current = onLeave
  const indexRef = useRef(index)
  indexRef.current = index
  // Whether the row has moved off the card in front since it last settled.
  const leaving = useRef(false)

  // The cards are drawn once per change of the tab, not once per scroll
  // event. `shown` moves as the row scrolls and re-renders this component
  // for the dots; rebuilding nine cards (each working out its recipe's
  // setup) on every one of those was most of what made the first version
  // stutter on a phone. `renderSlide` is a new function only when the card
  // above re-renders, which is when the cards have something new to say.
  const slideNodes = useMemo(() => coffees.map(renderSlide), [coffees, renderSlide])

  const slides = () => Array.from(row.current?.querySelectorAll<HTMLElement>('[data-slide]') ?? [])

  /** The card whose middle is nearest the row's middle. */
  const nearest = () => {
    const el = row.current
    if (!el) return 0
    const mid = el.scrollLeft + el.clientWidth / 2
    let best = 0
    let distance = Infinity
    slides().forEach((slide, i) => {
      const d = Math.abs(slide.offsetLeft + slide.offsetWidth / 2 - mid)
      if (d < distance) {
        distance = d
        best = i
      }
    })
    return best
  }

  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

  /**
   * The motion, drawn from the scroll position itself, once per frame, so it
   * is exactly as fast as the finger and stops when the finger does: no
   * animation runs on its own, which is the rule for motion here (it has to
   * mark a change, and this one is the change of coffee as it happens).
   *
   * Each card's distance from the middle, in cards (`p`, -1 to 1), sets:
   * - its size, down to 92% beside the middle, moved in by what the shrink
   *   took off so the neighbour's edge still shows past the gap (a plain
   *   scale pulled the twelve-pixel edge out of sight, and with it the only
   *   sign that the row swipes);
   * - its contents' place and strength: they sit up to 24 px further out
   *   than the card, on its outer side, and fade to 45%, so as a card comes
   *   in its words trail it and settle a beat after the card does, which
   *   reads as the coffee coming forward rather than a printed sheet sliding
   *   past. The card clips them, so they never run over its edge. (The first
   *   try moved them the other way, ahead of the card, and the incoming
   *   card's text sat hard against its left edge);
   * - its dot's length, so the dots stretch from one to the next with the
   *   swipe instead of jumping across when the middle is passed.
   * With reduced motion asked for, only the fade and the dots: nothing
   * changes size or drifts.
   *
   * Written to the elements' styles rather than through React state, since
   * a render per frame is the stutter this replaced.
   */
  const paint = () => {
    frame.current = 0
    const el = row.current
    if (!el) return
    const still = reduceMotion()
    const mid = el.scrollLeft + el.clientWidth / 2
    const dotEls = dots.current ? Array.from(dots.current.querySelectorAll<HTMLElement>('[data-dot]')) : []
    slides().forEach((slide, i) => {
      const stride = slide.offsetWidth + 12
      const p = Math.max(-1, Math.min(1, (slide.offsetLeft + slide.offsetWidth / 2 - mid) / stride))
      const a = Math.abs(p)
      const scale = 1 - 0.08 * a
      const inward = (-p * slide.offsetWidth * (1 - scale)) / 2
      slide.style.transform = still ? '' : `translateX(${inward.toFixed(2)}px) scale(${scale.toFixed(4)})`
      const face = slide.querySelector<HTMLElement>('[data-face]')
      if (face) {
        face.style.transform = still ? '' : `translateX(${(p * 24).toFixed(2)}px)`
        face.style.opacity = (1 - 0.55 * a).toFixed(3)
      }
      const dot = dotEls[i]
      if (dot) {
        dot.style.width = `${(6 + 10 * (1 - a)).toFixed(2)}px`
        dot.dataset.on = a < 0.5 ? 'true' : 'false'
      }
    })
  }
  const schedulePaint = () => {
    if (!frame.current) frame.current = requestAnimationFrame(paint)
  }

  const scrollTo = (i: number, smooth: boolean) => {
    const el = row.current
    const slide = slides()[i]
    if (!el || !slide) return
    const left = slide.offsetLeft + slide.offsetWidth / 2 - el.clientWidth / 2
    if (Math.abs(el.scrollLeft - left) < 2) return
    el.scrollTo({ left, behavior: smooth && !reduceMotion() ? 'smooth' : 'instant' })
  }

  // Follow the tab: on first showing straight to the coffee in use, with no
  // glide past the ones before it, and afterwards to whichever coffee the
  // tab says, which after a swipe is the card already in front. Painted at
  // once, so the first frame already has the side cards drawn back.
  useLayoutEffect(() => {
    scrollTo(index, placed.current)
    placed.current = true
    setShown(index)
    paint()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, coffees.length])

  useEffect(() => {
    const el = row.current
    if (!el) return
    const settle = () => {
      window.clearTimeout(settleTimer.current)
      if (touching.current) return
      leaving.current = false
      settleRef.current(nearest())
    }
    const onScroll = () => {
      schedulePaint()
      // Six pixels off the card in front is a swipe begun, not a wobble of
      // the snap, nor this component's own scroll to the card already there.
      const front = slides()[indexRef.current]
      if (!leaving.current && front) {
        const rest = front.offsetLeft + front.offsetWidth / 2 - el.clientWidth / 2
        if (Math.abs(el.scrollLeft - rest) > 6) {
          leaving.current = true
          leaveRef.current()
        }
      }
      setShown(nearest())
      window.clearTimeout(settleTimer.current)
      settleTimer.current = window.setTimeout(settle, SETTLE_MS)
    }
    const onTouchStart = () => {
      touching.current = true
    }
    const onTouchEnd = () => {
      touching.current = false
      // Momentum carries on past the lift, and every scroll it makes puts
      // this off again, so the choice waits for the row to stop.
      window.clearTimeout(settleTimer.current)
      settleTimer.current = window.setTimeout(settle, SETTLE_MS)
    }
    // A turn of the phone changes the cards' width under a scroll position
    // measured in pixels; put the card in front back in the middle.
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      scrollTo(nearest(), false)
      paint()
    })
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', settle)
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('touchcancel', onTouchEnd, { passive: true })
    observer.observe(el)
    return () => {
      window.clearTimeout(settleTimer.current)
      cancelAnimationFrame(frame.current)
      frame.current = 0
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', settle)
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
      observer.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const many = coffees.length > 1

  return (
    <section aria-roledescription="carousel" aria-label="Coffees" className="mt-3">
      <div
        ref={row}
        className={`relative -mx-6 flex items-stretch gap-3 overflow-y-hidden px-6 pt-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          many ? 'snap-x snap-mandatory overflow-x-auto overscroll-x-contain' : 'overflow-x-hidden'
        }`}
      >
        {coffees.map((coffee, i) => (
          <div
            key={coffee.id}
            data-slide
            role="group"
            aria-roledescription="slide"
            aria-label={many ? `${coffee.name}, ${i + 1} of ${coffees.length}` : coffee.name}
            inert={i !== index}
            className="flex w-full shrink-0 snap-center snap-always flex-col overflow-hidden rounded-lg bg-surface p-5 shadow-sm will-change-transform"
          >
            {/* The card's contents, which drift and fade apart from the card
                itself (see `paint`); a column, so About still sits at the
                foot of a stretched card. */}
            <div data-face className="flex flex-1 flex-col will-change-transform">
              {slideNodes[i]}
            </div>
          </div>
        ))}
      </div>
      {many && (
        <div ref={dots} className="-mt-1 flex justify-center" role="group" aria-label="Choose a coffee">
          {coffees.map((coffee, i) => (
            <button
              key={coffee.id}
              type="button"
              aria-label={coffee.name}
              aria-current={i === shown ? 'true' : undefined}
              onClick={() => scrollTo(i, true)}
              className="press flex min-h-9 min-w-6 items-center justify-center"
            >
              {/* Its length is set per frame by `paint`; only its colour
                  eases, so the one in front lights as it arrives. */}
              <span
                aria-hidden="true"
                data-dot
                data-on={i === index ? 'true' : 'false'}
                style={{ width: i === index ? 16 : 6 }}
                className="h-1.5 rounded-full bg-faint/50 transition-colors duration-(--duration-quick) data-[on=true]:bg-accent"
              />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

/** One coffee's card: its name, its cups, the figures of the cup chosen, the steps, and what it is. */
function CoffeeSlide({
  coffee,
  recipe,
  setup,
  fade,
  onChoose,
  onOverview,
  fold,
}: {
  coffee: WorkCoffee
  recipe: WorkRecipe
  setup: BrewSetup
  fade: boolean
  onChoose: (recipe: WorkRecipe) => void
  onOverview?: () => void
  /** A count that shuts About whenever it moves (see `folds`). */
  fold: number
}) {
  // Iced, the water is what is poured and the ice is said beside it, as the
  // Brew tab's own readout does: 168 g poured onto 72 g of ice, not 240 g.
  const { iceG, brewWaterG: water } = iceSplit(targetWaterG(setup.doseG, setup.ratio), setup.iced, setup.icePct)
  return (
    <>
      <div className="min-w-0">
        <Label>{coffee.origin ?? 'Coffee'}</Label>
        <p className="mt-1 font-display text-title font-semibold tracking-tight text-ink">{coffee.name}</p>
        {coffee.flavours && <p className="mt-0.5 text-caption text-muted">{coffee.flavours}</p>}
      </div>

      <RecipeRow
        options={WORK_CUPS.flatMap((cup) => {
          const option = coffee.work_recipes.find((r) => r.cup === cup.id)
          return option ? [{ id: option.id, label: cup.label, short: cup.short, recipe: option }] : []
        })}
        selected={recipe.id}
        onChoose={onChoose}
      />

      {/* Keyed on the recipe, so a switch mounts it afresh and it fades in
          as the pill arrives, rather than the words changing under the eye.
          Not on the first showing nor on a swipe (`fade`): the card itself
          arriving is not a change to mark. Opacity only, `route-in`, so
          nothing in the card shifts. */}
      <div key={recipe.id} className={fade ? 'route-in' : undefined}>
        <p className="mt-4 text-small font-semibold text-ink">{recipeName(recipe)}</p>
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
          below the timer. On every card, describing that card's recipe, so
          it comes in with the card: drawn only on the card in front, it
          appeared a beat after a swipe had stopped, once the recipe had gone
          on. Only the card in front can be tapped (the others are inert), and
          by then its recipe is the tab's, which is what the overview opens. */}
      {onOverview && hasOverview(setup) && <OverviewTile onOpen={onOverview} setup={setup} />}

      {/* At the card's foot whatever its height: the cards stretch to the
          tallest in the row, and this stays at the bottom edge of each. */}
      {(coffee.about_en || coffee.about_he) && (
        <div className="mt-auto">
          <AboutCoffee key={coffee.id} en={coffee.about_en ?? null} he={coffee.about_he ?? null} fold={fold} />
        </div>
      )}
    </>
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
function AboutCoffee({ en, he, fold }: { en: string | null; he: string | null; fold: number }) {
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [fold])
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
        onClick={() => {
          // Read again on opening, not only on mounting: every coffee's card
          // is mounted at once in the row, so a language chosen on one would
          // otherwise not reach the others until the tab was left and
          // come back to.
          if (!open) setChosen(savedLang())
          setOpen((o) => !o)
        }}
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
 * changes. Its first placement, and any made while the row is resized, are not animated:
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
 * The countries on the bar, as chips above the coffees: All, then each
 * country in the order its first coffee stands on the bar. Choosing one
 * narrows the row of cards to that country's coffees (see `WorkCard`).
 *
 * Chips in a row that scrolls sideways rather than a segmented control like
 * the recipes': six countries and All are wider than any phone, and a
 * control that has to shrink its words to fit would not fit the next country
 * either. The row runs to the screen's edges like the cards under it. The
 * filled pill slides from one chip to the next, the same pill as the recipe
 * row's, and the chosen chip is scrolled into view, so a choice at the far
 * end is not left half under the edge.
 */
const ALL = ''

function CountryRow({
  countries,
  selected,
  onChoose,
}: {
  countries: string[]
  selected: string | null
  onChoose: (country: string | null) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const id = selected ?? ALL
  const pill = useSlidingPill(row, id, countries.length + 1)
  const placed = useRef(false)

  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
    const el = row.current
    if (!chip || !el) return
    const left = chip.offsetLeft - 24
    const right = chip.offsetLeft + chip.offsetWidth + 24 - el.clientWidth
    const target = el.scrollLeft > left ? left : el.scrollLeft < right ? right : null
    if (target !== null) el.scrollTo({ left: target, behavior: placed.current ? 'smooth' : 'instant' })
    placed.current = true
  }, [id])

  const options: { id: string; label: string }[] = [
    { id: ALL, label: 'All' },
    ...countries.map((country) => ({ id: country, label: country })),
  ]

  return (
    <div
      ref={row}
      role="group"
      aria-label="Country"
      className="relative -mx-6 mt-4 flex gap-1.5 overflow-x-auto px-6 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <Pill pill={pill} />
      {options.map((option) => {
        const on = option.id === id
        return (
          <button
            key={option.id}
            data-id={option.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChoose(option.id === ALL ? null : option.id)}
            className={`press relative min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-caption font-medium transition-colors duration-(--duration-quick) ${
              on ? 'text-on-accent' : 'bg-raised text-muted'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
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
