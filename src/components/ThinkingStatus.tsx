import { useEffect, useState } from 'react'
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react'

/**
 * What the recipe suggester is doing while it waits for Claude: one short
 * line at a time, each settling in out of a soft blur as the last one lifts
 * away, beside three dots breathing in turn.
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

export function ThinkingStatus({ source }: { source: 'photo' | 'coffee' | 'text' }) {
  const steps = source === 'photo' ? PHOTO_STEPS : source === 'coffee' ? COFFEE_STEPS : TEXT_STEPS
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (index >= steps.length - 1) return
    const next = window.setTimeout(() => setIndex((i) => i + 1), STEP_MS)
    return () => window.clearTimeout(next)
  }, [index, steps.length])

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div role="status" aria-live="polite" className="flex items-center gap-3">
          <Dots />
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

const PHOTO_STEPS = [
  'Reading the label',
  'Looking over your recent brews',
  'Working out the grind',
  'Balancing dose and ratio',
  'Writing it up',
]

// A coffee from Beans: its saved photo, when there is one, is read too, but
// what is certain to be there is what was saved about it.
const COFFEE_STEPS = [
  'Reading what you saved about it',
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

/** Three dots in the accent, breathing one after another. */
function Dots() {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center gap-1">
      {[0, 1, 2].map((i) => (
        <m.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-accent"
          animate={{ opacity: [0.25, 1, 0.25], scale: [0.8, 1, 0.8] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
        />
      ))}
    </span>
  )
}
