import type { ReactNode } from 'react'
import { SegmentedBar } from './SegmentedBar'
import { Collapse, Label, SmoothHeight, Switch } from './ui'
import {
  MIN_STAGE_G,
  MIN_STAGE_S,
  addPour,
  linkPourWeights,
  pourCount,
  removePour,
  stageWaterG,
  type Stage,
} from '../lib/methods'
import { formatClock } from '../lib/format'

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
  timed = true,
  onTimed,
  pourRange = null,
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
  /** Whether the stages divide the clock as well as the water. */
  timed?: boolean
  onTimed?: (timed: boolean) => void
  /**
   * How many pours the plan may be built from, when that is the user's to
   * choose. Absent, the plan has the stages the method gave it and no more.
   */
  pourRange?: { min: number; max: number } | null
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

  // --- how many pours -------------------------------------------------------
  // Worked out here rather than at the button, because the same answer decides
  // both whether the control is offered and what it does: a plan with no room
  // for another cut has nothing to add, and a button that would compute `null`
  // should be visibly unavailable rather than inert.
  const pours = pourCount(stages)
  const grown =
    pourRange && pours < pourRange.max ? addPour(stages, targetS, totalWaterG) : null
  const shrunk = pourRange && pours > pourRange.min ? removePour(stages, targetS) : null

  const applyPours = (next: Stage[]) => {
    // Linked, the pours are re-split from the bloom the moment their number
    // changes — otherwise the switch would be on while the bar showed a
    // half-and-half cut that nothing was keeping equal.
    onChange(linkPours ? linkPourWeights(next) : next)
    // Down to a single pour there is no water bar left to divide, and the
    // Timed switch lives under that bar. An untimed plan of one weight and no
    // times is barely a plan and there would be no switch on screen to get
    // the clock back, so the clock comes back with it.
    if (pourCount(next) < 2 && !timed) onTimed?.(true)
  }

  // Written out rather than composed, because Tailwind only ships the classes
  // it can see spelled in full.
  const columns = timed
    ? 'grid-cols-[1fr_auto_auto_auto]'
    : 'grid-cols-[1fr_auto_auto]'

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
    <div>
      <Collapse open={timed} animateOnMount={false}>
        <section className="pb-6">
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
      </Collapse>

      {/* Folded away rather than simply gone when the plan comes down to a
          single pour, which is the one case where there is no water left to
          divide. The card is shrinking under a thumb that has just pressed
          something, and a section that disappears between two frames reads as
          having been deleted rather than as no longer applying. */}
      <Collapse open={pouring.length > 1} animateOnMount={false}>
        <section className="pb-6">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <Label className="text-water">Water</Label>
            <span className="tnum text-[0.8125rem] text-faint">
              {Math.round(totalWaterG)} g total
            </span>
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

          {/* Both toggles sit under the bar rather than beside the label:
              two of them plus the total will not fit across a phone, and a
              switch reads as belonging to the bar it is under. `Timed` lives
              here because the water bar is what is left when it is off — and
              only where there is more than one pour to weigh, since for a
              method whose stages are nothing but a clock, untiming them
              would leave no plan at all. */}
          {!disabled && (onLinkPours || onTimed) && (
            <div className="mt-3 flex items-center justify-end gap-x-5 gap-y-2">
              {onTimed && (
                <label className="flex items-center gap-2">
                  <span className="text-[0.8125rem] text-muted">Timed</span>
                  <Switch
                    checked={timed}
                    label="Count the stages against the clock"
                    onChange={onTimed}
                  />
                </label>
              )}
              {onLinkPours && pouring.length > 2 && (
                <label className="flex items-center gap-2">
                  <span className="text-[0.8125rem] text-muted">Equal pours</span>
                  {/* Blue, because what it moves is the water bar. */}
                  <Switch
                    checked={linkPours}
                    tone="water"
                    label="Keep the pours after the bloom equal"
                    onChange={onLinkPours}
                  />
                </label>
              )}
            </div>
          )}
        </section>
      </Collapse>

      <section>
        <div className={`mb-1 grid ${columns} items-baseline gap-x-3 border-b border-hairline pb-2`}>
          <Label>Stage</Label>
          {timed && <span className="label w-12 text-right">Time</span>}
          <span className="label w-14 text-right">Pours</span>
          <span className="label w-14 text-right">Total</span>
        </div>

        {/* Measured height, so a plan that gains or loses a pour grows and
            shrinks at a rate the eye can follow. Everything below this list —
            the counter that just did it, and the recipe under the card — would
            otherwise be teleported by a row's height the instant it is
            pressed. */}
        <SmoothHeight>
          {stages.map((stage, i) => {
            const added = addedGramsOf(i)
            const cumulative = stageWaterG(stage, totalWaterG)
            // Untimed, nothing is "now": the brew is being run by the scale,
            // and the app has no way to know which pour is in progress.
            const active =
              timed &&
              elapsedS !== null &&
              elapsedS >= startTimes[i] &&
              (i === stages.length - 1 || elapsedS < startTimes[i + 1])

            return (
              <div
                key={stage.id}
                className={`grid ${columns} items-baseline gap-x-3 border-b border-hairline py-2.5 last:border-b-0 ${
                  active ? 'text-accent' : ''
                }`}
              >
                <span className="truncate text-[0.9375rem]">{stage.label}</span>
                {timed && (
                  <span className="tnum w-12 text-right text-[0.875rem]">
                    {formatClock(durationOf(i))}
                  </span>
                )}
                <span
                  className={`tnum w-14 text-right text-[0.875rem] ${active ? '' : 'text-muted'}`}
                >
                  {added === null ? '—' : `${added} g`}
                </span>
                <span
                  className={`tnum w-14 text-right text-[0.875rem] ${active ? '' : 'text-faint'}`}
                >
                  {cumulative === null ? '—' : `${cumulative} g`}
                </span>
              </div>
            )
          })}
        </SmoothHeight>

        {/* The counter for the list above it.

            Down here rather than up with the switches, because those two
            change how the bars behave and this changes how many rows there
            are: what it edits is the list it sits directly under, which grows
            and shrinks under the finger that pressed it.

            No separate label, either. "Pours" is already a column heading in
            this table, where it means the grams a stage adds, and one word
            cannot hold both jobs a hand's width apart. The count says its own
            unit instead, which is shorter as well as clearer. */}
        {pourRange && !disabled && (
          <div className="mt-3 flex items-center justify-end">
            <div className="flex items-stretch gap-1 rounded-sm border border-hairline bg-surface p-1 shadow-xs">
              <StepButton
                label="Remove the last pour"
                disabled={!shrunk}
                onClick={() => shrunk && applyPours(shrunk)}
              >
                −
              </StepButton>
              <span className="tnum flex items-center px-1 text-[0.9375rem] text-ink">
                {pours} {pours === 1 ? 'pour' : 'pours'}
              </span>
              <StepButton
                label="Add a pour"
                disabled={!grown}
                onClick={() => grown && applyPours(grown)}
              >
                +
              </StepButton>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

/**
 * One end of the pour counter.
 *
 * Its own component only because the disabled state has to be visible: a plan
 * already at five pours, or one with no room in the clock for another cut,
 * cannot grow, and a `+` that looks pressable and then does nothing is worse
 * than one that plainly says it has run out. The pointer events go with the
 * opacity so a greyed end cannot be pressed by a thumb that lands on it
 * anyway.
 */
function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="press flex w-10 shrink-0 items-center justify-center rounded-xs py-1.5 text-lg text-muted transition-opacity disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  )
}
