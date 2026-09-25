import { useEffect, useState } from 'react'
import { FincaMark } from './FincaMark'
import { FACT_MS, useFunFact, type Fact } from '../lib/funFact'

/**
 * The fact the carafe poured, as a small card above the tab bar.
 *
 * It lives in App's fixed stack with the toasts, so it can never land on top
 * of one, and it moves nothing on the screen underneath — the Brew screen
 * keeps its timer exactly where it was.
 *
 * Three pieces of motion, each marking something that happened rather than
 * decorating:
 *
 * - It arrives the way every popup in the app does (`toast-in`), rising and
 *   settling, because it is the same kind of thing.
 * - A new fact rises into the card when it is tapped (`stage-in`, the stage
 *   handover's own movement): the card stays, its words change.
 * - A line along its foot drains over the five seconds it has left, so going
 *   away is something that can be seen coming rather than a surprise. Each
 *   tap refills it.
 *
 * And it leaves by sinking back the way it came instead of blinking out,
 * which means holding on to the last fact for the length of the exit.
 *
 * Tapping the card moves to the next fact, exactly as tapping the carafe
 * does; after the last it closes.
 */
export function FunFact() {
  const fact = useFunFact()
  const [shown, setShown] = useState<Fact | null>(fact)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (fact) {
      setShown(fact)
      setLeaving(false)
      return
    }
    if (!shown) return
    setLeaving(true)
    const timer = window.setTimeout(() => {
      setShown(null)
      setLeaving(false)
    }, EXIT_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fact])

  if (!shown) return null

  return (
    <div className="pointer-events-auto w-full max-w-[420px]">
      <button
        type="button"
        onClick={shown.next}
        aria-live="polite"
        style={{
          animation: leaving
            ? `toast-out ${EXIT_MS}ms var(--ease-out) both`
            : 'toast-in var(--duration-base) var(--ease-spring) both',
        }}
        // Centred, not top-aligned. The facts run one line or two, and a mark
        // pinned to the first line of two hung above an empty corner, as if
        // it belonged to the first line only; centred on the block it reads
        // as belonging to the whole fact at any length. The counter follows
        // for the same reason.
        className="press relative flex w-full items-center gap-3 overflow-hidden rounded-lg border border-hairline bg-surface py-3 pl-3.5 pr-4 text-left shadow-lg"
      >
        {/* A fixed box for the mark: its own width is set from its height, so
            the text beside it starts at the same place on every fact. */}
        <span className="flex h-5 w-6 shrink-0 items-center justify-center text-accent">
          <FincaMark className="h-5" />
        </span>
        <span key={shown.index} className="stage-in min-w-0 flex-1 text-small leading-snug text-ink">
          {shown.text}
        </span>
        {shown.total > 1 && (
          <span className="tnum shrink-0 text-caption text-muted">
            {shown.index + 1}/{shown.total}
          </span>
        )}
        {/* The time it has left. Keyed on the fact, so a tap starts it over. */}
        <span
          key={`drain-${shown.index}`}
          aria-hidden="true"
          className="fact-drain absolute inset-x-0 bottom-0 h-[2px] origin-left bg-accent/50"
          style={{ animationDuration: `${FACT_MS}ms`, animationPlayState: leaving ? 'paused' : 'running' }}
        />
      </button>
    </div>
  )
}

/** Matches `--duration-quick`; the card must still be mounted while it sinks. */
const EXIT_MS = 240
