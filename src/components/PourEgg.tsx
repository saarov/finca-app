import { useCallback, useEffect, useState } from 'react'
import { FincaMark } from './FincaMark'
import { brewFacts, type BrewFacts } from '../lib/db'
import { FACT_MS, showFact } from '../lib/funFact'

/**
 * The carafe pours when you tap it.
 *
 * What it pours is a fact about your own log — the app never volunteers these
 * anywhere else. That is the point: Finca exists to accumulate a record, so
 * the reward for finding this is the record itself, and it is worth more the
 * longer somebody has been keeping it.
 *
 * Deliberately not confetti. The app is restrained everywhere else and an
 * easter egg that shouts would belong to a different one.
 *
 * The mark sits in the header and the fact rises from the bottom of the
 * screen, in the same stack as the toasts (see `FunFact`). It used to be a
 * card that opened under the header and pushed the whole Brew screen down by
 * its height — an aside that moved the timer is not an aside. The facts are
 * fetched on the first tap, so a screen nobody prods costs nothing.
 */
export function usePourEgg() {
  // -1 is closed. Each tap moves on, and stepping off the end closes it again,
  // so the way out is the same gesture as the way in.
  const [index, setIndex] = useState(-1)
  const [pouring, setPouring] = useState(false)
  const [facts, setFacts] = useState<BrewFacts | null>(null)

  // Retires itself. It is an aside, and an aside that stays on screen until
  // dismissed has stopped being one — the header would carry a leftover fact
  // through the whole brew. Every tap restarts the clock, so reading on is
  // never interrupted by the last line vanishing.
  useEffect(() => {
    if (index < 0) return
    const timer = window.setTimeout(() => setIndex(-1), FACT_MS)
    return () => window.clearTimeout(timer)
  }, [index])

  const lines = facts ? factLines(facts) : []

  const advance = useCallback(() => {
    if (!facts) return
    setIndex((current) => (current + 1 >= factLines(facts).length ? -1 : current + 1))
  }, [facts])

  // Hand the current fact to the popup, and take it back when the fact runs
  // out or the Brew screen goes — a fact left floating over Beans would
  // belong to nothing on the screen.
  const text = index >= 0 ? lines[index] : undefined
  useEffect(() => {
    showFact(text ? { text, index, total: lines.length, next: advance } : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, index, advance])
  useEffect(() => () => showFact(null), [])

  const tap = useCallback(() => {
    setPouring(true)
    window.setTimeout(() => setPouring(false), 1100)

    if (!facts) {
      brewFacts()
        .then((next) => {
          setFacts(next)
          setIndex(0)
        })
        .catch(() => {
          // Nothing to say and no reason to make a fuss about it.
          setIndex(-1)
        })
      return
    }
    advance()
  }, [facts, advance])

  const mark = (
    <button
      type="button"
      onClick={tap}
      // No aria-label naming it as a surprise, and nothing in the tab order
      // suggesting it matters: it is decoration that happens to answer back.
      aria-label="Finca"
      className="-m-2 shrink-0 p-2"
    >
      {/* Inline, standing on the baseline, so the button has a baseline of
          its own for the heading to line up: the foot of the jug. As a block
          it had none, and the heading's `items-baseline` was left to make
          one up, which browsers do differently. Safari took the jug's foot
          and it sat right; Chrome took the button's padded edge and the jug
          hung eight pixels high. */}
      <FincaMark
        className={`inline-block h-[0.83em] shrink-0 translate-y-[0.04em] align-baseline ${pouring ? 'mark-pour' : ''}`}
      />
    </button>
  )

  return { mark }
}

/**
 * The facts, in the order they are worth reading.
 *
 * The first is the one that lands: two numbers nobody tracks about themselves.
 * The rest reward a second and third tap, and any that would read as nothing —
 * a streak of one day, a coffee brewed once — are left out rather than padded.
 */
function factLines(facts: BrewFacts): string[] {
  if (facts.count === 0) {
    return ['Nothing logged yet. The first cup is the most interesting one.']
  }

  const lines = [
    `You have ground ${grams(facts.doseG)} of coffee and spent ${duration(facts.seconds)} making it.`,
  ]

  if (facts.firstAt) {
    const since = new Date(facts.firstAt).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'long',
    })
    lines.push(
      `${facts.count} brew${facts.count === 1 ? '' : 's'} logged, the first on ${since}.`,
    )
  }

  if (facts.streak > 1) {
    lines.push(`Your longest run is ${facts.streak} days in a row.`)
  }

  // One brew of one coffee is not a habit, and calling it a favourite would
  // be reading something into a single cup.
  if (facts.favourite && facts.favourite.count > 1) {
    lines.push(
      `You have brewed ${facts.favourite.name} ${facts.favourite.count} times, more than any other.`,
    )
  }

  return lines
}

/** Grams under a kilo, kilos over it — nobody reads 1240 g as a quantity. */
function grams(value: number): string {
  const rounded = Math.round(value)
  if (rounded < 1000) return `${rounded} g`
  return `${(rounded / 1000).toFixed(rounded < 10_000 ? 1 : 0)} kg`
}

/** `8420` -> `2 hours and 20 minutes`. Rounded: this is a remark, not a total. */
function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return 'under a minute'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`

  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const hoursText = `${hours} hour${hours === 1 ? '' : 's'}`
  if (rest === 0) return hoursText
  return `${hoursText} and ${rest} minute${rest === 1 ? '' : 's'}`
}
