import { stageWaterG, type Stage } from '../lib/methods'
import { formatClock } from '../lib/format'

/**
 * The whole plan, listed while the brew runs.
 *
 * Deliberately shows every stage rather than only the current one: if the
 * timing has drifted, the weight to pour to still has to be readable without
 * waiting for the app to agree that the stage has started.
 */
export function StageTicker({
  stages,
  targetS,
  totalWaterG,
  elapsedS,
  currentIndex,
  timed = true,
  className = 'mt-6',
}: {
  /** Spacing above, for the one caller that puts a switch there. */
  className?: string
  stages: Stage[]
  targetS: number
  totalWaterG: number
  elapsedS: number
  currentIndex: number
  /**
   * Untimed, the same list is shown with the clock taken out of it: no start
   * time, no countdown, and nothing marked as current — run by the scale,
   * the app cannot know which pour is in progress, and guessing would be
   * worse than saying nothing.
   */
  timed?: boolean
}) {
  if (stages.length === 0) return null

  return (
    <ol className={`border-t border-hairline ${className}`}>
      {stages.map((stage, i) => {
        const cumulative = stageWaterG(stage, totalWaterG)
        const isCurrent = timed && i === currentIndex
        const isPast = timed && i < currentIndex
        const endsAt = i === stages.length - 1 ? targetS : (stages[i + 1]?.atS ?? targetS)
        const remaining = isCurrent ? Math.max(0, Math.ceil(endsAt - elapsedS)) : null

        return (
          /*
            The other half of the handover. These rows used to snap between
            three states — ahead, current, done — at the instant the clock
            crossed a boundary, which made the most legible thing on the
            screen the one that moved least. Transitioned, the accent leaves
            one row as it arrives on the next and the eye can follow it.

            Slower than the label above it, and deliberately so: the label is
            the announcement and this is the consequence.
          */
          <li
            key={stage.id}
            className={`flex items-baseline gap-3 border-b border-hairline py-2.5 transition-[color,opacity] duration-(--duration-slow) ease-[var(--ease-out)] ${
              isPast ? 'opacity-40' : ''
            } ${isCurrent ? 'text-accent' : ''}`}
          >
            {timed && (
              <span
                className={`tnum w-10 shrink-0 text-caption transition-colors duration-(--duration-slow) ease-[var(--ease-out)] ${isCurrent ? '' : 'text-faint'}`}
              >
                {stage.atS === null ? '—' : formatClock(stage.atS)}
              </span>
            )}

            {/* Timed, the running stage's `how` is under the clock (StageLabel in
                Brew.tsx). Untimed there is no running stage, so each says its
                own here, or "switch to 88 °C" would be nowhere during the brew. */}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body">{stage.label}</span>
              {!timed && stage.how && (
                <span className="mt-0.5 block text-caption text-muted">{stage.how}</span>
              )}
            </span>

            {remaining !== null && (
              <span className="tnum shrink-0 text-caption opacity-70">{remaining}s left</span>
            )}

            <span
              className={`tnum w-16 shrink-0 text-right text-lead ${
                isCurrent ? '' : 'text-muted'
              }`}
            >
              {cumulative === null ? '—' : `${cumulative} g`}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
