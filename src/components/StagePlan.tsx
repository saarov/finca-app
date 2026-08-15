import { SegmentedBar } from './SegmentedBar'
import { Label, Switch } from './ui'
import { MIN_STAGE_S, linkPourWeights, stageWaterG, type Stage } from '../lib/methods'
import { formatClock } from '../lib/format'

const MIN_STAGE_G = 5

/**
 * The staged pour, set as two proportional bars against a target time.
 *
 * Time bar — the whole bar is the target, split into one segment per stage.
 * Weight bar — the whole bar is the brew's water, split across the stages
 * that actually pour. Drawdown pours nothing, so it appears on the time bar
 * only.
 *
 * Both bars are edited through their interior boundaries, which is what makes
 * "growing a stage takes from the next one" fall out of the model rather than
 * needing to be enforced on top of it.
 */
export function StagePlan({
  stages,
  targetS,
  totalWaterG,
  onChange,
  disabled = false,
  elapsedS = null,
  linkPours = false,
  onLinkPours,
}: {
  stages: Stage[]
  targetS: number
  totalWaterG: number
  onChange: (stages: Stage[]) => void
  disabled?: boolean
  /** Draws a progress marker on the time bar while a brew is running. */
  elapsedS?: number | null
  linkPours?: boolean
  onLinkPours?: (linked: boolean) => void
}) {
  if (stages.length === 0) return null

  // --- time -----------------------------------------------------------------
  // Stage i runs from atS[i] to atS[i+1], and the last runs to the target, so
  // the interior boundaries are simply every start time after the first.
  const startTimes = stages.map((s) => s.atS ?? 0)
  const timeBoundaries = startTimes.slice(1)

  const setTimeBoundaries = (next: number[]) => {
    onChange(stages.map((stage, i) => ({ ...stage, atS: i === 0 ? 0 : next[i - 1] })))
  }

  // --- weight ---------------------------------------------------------------
  // Only pouring stages carry weight, and the last of them always reaches the
  // full brew weight, so its boundary is fixed rather than draggable.
  const pouring = stages.filter((s) => s.waterPct !== null)
  const weightBoundaries = pouring.slice(0, -1).map((s) => (s.waterPct ?? 0) * totalWaterG)

  const setWeightBoundaries = (next: number[]) => {
    let poured = 0
    const updated = stages.map((stage) => {
      if (stage.waterPct === null) return stage
      const isLast = poured === next.length
      const grams = isLast ? totalWaterG : next[poured]
      poured += 1
      return { ...stage, waterPct: totalWaterG > 0 ? grams / totalWaterG : 0 }
    })
    // Linked, only the bloom boundary moves; the rest is re-split from it.
    onChange(linkPours ? linkPourWeights(updated) : updated)
  }

  // Every cut after the bloom is derived when linked, so only the first is
  // draggable.
  const weightLocks = linkPours ? weightBoundaries.map((_, i) => i > 0) : undefined

  const durationOf = (index: number) =>
    (index === stages.length - 1 ? targetS : startTimes[index + 1]) - startTimes[index]

  const addedGramsOf = (index: number) => {
    const stage = stages[index]
    if (stage.waterPct === null) return null
    const previousPour = stages
      .slice(0, index)
      .filter((s) => s.waterPct !== null)
      .pop()
    return Math.round(
      (stage.waterPct - (previousPour?.waterPct ?? 0)) * totalWaterG,
    )
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <Label>Time</Label>
          <span className="tnum text-[0.8125rem] text-faint">{formatClock(targetS)} total</span>
        </div>
        <SegmentedBar
          total={targetS}
          boundaries={timeBoundaries}
          onChange={setTimeBoundaries}
          labels={stages.map((s) => s.label)}
          shortLabels={stages.map((s) => s.short ?? s.label.slice(0, 1).toUpperCase())}
          minSegment={MIN_STAGE_S}
          snap={1}
          disabled={disabled}
          marker={elapsedS !== null ? Math.min(elapsedS, targetS) : null}
          formatValue={formatClock}
        />
      </section>

      {pouring.length > 1 && (
        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <Label className="text-water">Water</Label>
            <div className="flex items-center gap-3">
              <span className="tnum text-[0.8125rem] text-faint">
                {Math.round(totalWaterG)} g total
              </span>
              {!disabled && onLinkPours && pouring.length > 2 && (
                <>
                  <span className="text-[0.8125rem] text-muted">Equal pours</span>
                  <Switch
                    checked={linkPours}
                    label="Keep the pours after the bloom equal"
                    onChange={onLinkPours}
                  />
                </>
              )}
            </div>
          </div>
          <SegmentedBar
            total={totalWaterG}
            boundaries={weightBoundaries}
            onChange={setWeightBoundaries}
            labels={pouring.map((s) => s.label)}
            shortLabels={pouring.map((s) => s.short ?? s.label.slice(0, 1).toUpperCase())}
            minSegment={MIN_STAGE_G}
            snap={1}
            disabled={disabled}
            locked={weightLocks}
            tint="var(--water)"
            formatValue={(g) => `${Math.round(g)} g`}
          />
        </section>
      )}

      <section>
        <div className="mb-1 grid grid-cols-[1fr_auto_auto_auto] items-baseline gap-x-3 border-b border-hairline pb-2">
          <Label>Stage</Label>
          <span className="label w-12 text-right">Time</span>
          <span className="label w-14 text-right">Pours</span>
          <span className="label w-14 text-right">Total</span>
        </div>

        {stages.map((stage, i) => {
          const added = addedGramsOf(i)
          const cumulative = stageWaterG(stage, totalWaterG)
          const active =
            elapsedS !== null &&
            elapsedS >= startTimes[i] &&
            (i === stages.length - 1 || elapsedS < startTimes[i + 1])

          return (
            <div
              key={stage.id}
              className={`grid grid-cols-[1fr_auto_auto_auto] items-baseline gap-x-3 border-b border-hairline py-2.5 last:border-b-0 ${
                active ? 'text-accent' : ''
              }`}
            >
              <span className="truncate text-[0.9375rem]">{stage.label}</span>
              <span className="tnum w-12 text-right text-[0.875rem]">
                {formatClock(durationOf(i))}
              </span>
              <span className={`tnum w-14 text-right text-[0.875rem] ${active ? '' : 'text-muted'}`}>
                {added === null ? '—' : `${added} g`}
              </span>
              <span className={`tnum w-14 text-right text-[0.875rem] ${active ? '' : 'text-faint'}`}>
                {cumulative === null ? '—' : `${cumulative} g`}
              </span>
            </div>
          )
        })}
      </section>
    </div>
  )
}
