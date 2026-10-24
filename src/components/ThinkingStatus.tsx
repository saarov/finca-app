import { useEffect, useState } from 'react'
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react'
import { WorkingOrb } from './WorkingOrb'

/**
 * What the recipe suggester is doing while it waits for Claude: one short
 * line at a time, each settling in out of a soft blur as the last one lifts
 * away, in a pill with the working orb (WorkingOrb.tsx). It took the place of three
 * dots breathing in turn, which said "busy" but nothing about what kind.
 *
 * It replaced a shimmer run through the words themselves, which was painted
 * in the accent — and on the accent-filled button that is where it sat, so
 * what showed was an empty orange bar pulsing. The words are ink now, on the
 * sheet's ground, and the button under them only says it is busy.
 *
 * The lines are what one request actually involves, in the order it does
 * it, paced to the five to ten seconds it takes. They walk forward and stop
 * on the last one rather than looping: a status that goes back to "Reading
 * the label" after twelve seconds would be saying something untrue.
 *
 * Built on `motion` (motion.dev) for the enter and exit, which CSS alone
 * cannot do for an element on its way out of the tree. Only this sheet uses
 * it, and the sheet is loaded when first opened (see Brew.tsx), so none of
 * it is in what the app paints first. `reducedMotion="user"` drops the
 * movement and the blur for anyone who has asked for less motion, leaving
 * the words to change in place.
 */
const STEP_MS = 1700

export function ThinkingStatus({
  source,
  lookup = false,
}: {
  source: 'photo' | 'coffee' | 'text'
  /** The grinder is being looked up first, which takes a few seconds of its own. */
  lookup?: boolean
}) {
  const base = source === 'photo' ? PHOTO_STEPS : source === 'coffee' ? COFFEE_STEPS : TEXT_STEPS
  // First, because that is the order the function does it in: the scale is
  // settled before the recipe is designed against it. It stays up for two
  // steps' worth of time, which is about what a search takes.
  const steps = lookup ? [LOOKUP_STEP, ...base] : base
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (index >= steps.length - 1) return
    const hold = lookup && index === 0 ? STEP_MS * 2 : STEP_MS
    const next = window.setTimeout(() => setIndex((i) => i + 1), hold)
    return () => window.clearTimeout(next)
  }, [index, steps.length, lookup])

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        {/* A pill, so the orb sits in something rather than floating on the
            sheet: on the bare ground, at 64px, it looked dropped there. 32px
            inside it, which keeps the pill within the height of the paragraph
            it takes the place of, so the sheet does not grow when it appears. */}
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 rounded-full bg-surface py-1.5 pr-5 pl-1.5 shadow-sm"
        >
          <WorkingOrb />
          <div className="relative h-[1.5em] min-w-0 flex-1 overflow-hidden text-body leading-[1.5em]">
            <AnimatePresence mode="popLayout" initial={false}>
              <m.span
                key={index}
                initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -12, filter: 'blur(6px)' }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="thinking-text absolute inset-x-0 top-0 truncate font-medium"
              >
                {steps[index]}
              </m.span>
            </AnimatePresence>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  )
}

const LOOKUP_STEP = 'Looking up how your grinder is set'

// Said for a bag and for a saved coffee, where there is a particular coffee
// to look for, and not for words, which are as often a kind of cup.
const ONLINE_STEP = 'Looking for it on the roaster’s site'

const PHOTO_STEPS = [
  'Reading the label',
  ONLINE_STEP,
  'Looking over your recent brews',
  'Working out the grind',
  'Balancing dose and ratio',
  'Writing it up',
]

// A coffee from Beans: its saved photo, when there is one, is read too, but
// what is certain to be there is what was saved about it.
const COFFEE_STEPS = [
  'Reading what you saved about it',
  ONLINE_STEP,
  'Looking over your recent brews',
  'Working out the grind',
  'Balancing dose and ratio',
  'Writing it up',
]

const TEXT_STEPS = [
  'Reading what you wrote',
  'Looking over your recent brews',
  'Working out the grind',
  'Balancing dose and ratio',
  'Writing it up',
]
