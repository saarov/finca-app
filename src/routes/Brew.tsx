import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import {
  Button,
  DurationStepper,
  Field,
  Label,
  OptionalStepper,
  Row,
  Stepper,
  Switch,
  TextInput,
} from '../components/ui'
import { IconSettings } from '../components/Icons'
import { useBrewSession } from '../lib/brewSession'
import { METHOD_LIST, METHODS, stageAt, stageWaterG, targetWaterG, type Stage } from '../lib/methods'
import { cueStage, cueTarget, primeAudio } from '../lib/cue'
import { formatClock, formatDelta, formatElapsed, round } from '../lib/format'
import { BrewFinish } from './BrewFinish'

export function Brew() {
  const { setup, timer, patchSetup, selectMethod } = useBrewSession()
  const [finishing, setFinishing] = useState(false)

  const def = METHODS[setup.method]
  const elapsedS = timer.elapsedMs / 1000
  const totalWater = targetWaterG(setup.doseG, setup.ratio)

  const staged = setup.useStages && setup.stages.length > 0
  // The target can be switched off for a staged pour, in which case there is
  // nothing to overrun and the timer simply counts.
  const targetS = setup.useTarget ? setup.targetS : null
  const overTarget = timer.started && targetS !== null && elapsedS >= targetS
  const { current: stage, currentIndex, next: nextStage } = stageAt(
    staged ? setup.stages : [],
    elapsedS,
  )

  useStageCues(timer.running, staged ? currentIndex : -1, overTarget)

  return (
    <>
      <Screen
        title="Brew"
        action={
          <Link to="/settings" aria-label="Settings" className="block p-2 text-muted">
            <IconSettings className="h-5 w-5" />
          </Link>
        }
      >
        <MethodPicker value={setup.method} disabled={timer.started} onChange={selectMethod} />

        <TimerFace
          elapsedMs={timer.elapsedMs}
          targetS={targetS}
          overTarget={overTarget}
          started={timer.started}
          running={timer.running}
        >
          {staged ? (
            <StageReadout
              stage={stage}
              nextStage={nextStage}
              elapsedS={elapsedS}
              totalWater={totalWater}
              started={timer.started}
              overTarget={overTarget}
              targetS={targetS}
              overrunLabel={def.overrunLabel}
            />
          ) : (
            <PlainReadout
              ratio={setup.ratio}
              totalWater={totalWater}
              yieldMode={def.yieldMode}
              overTarget={overTarget}
              elapsedS={elapsedS}
              targetS={targetS}
              overrunLabel={def.overrunLabel}
            />
          )}
        </TimerFace>

        {def.stages.length > 0 && (
          <Stages
            enabled={setup.useStages}
            stages={setup.stages}
            totalWater={totalWater}
            currentIndex={staged ? currentIndex : -1}
            started={timer.started}
            onToggle={() => patchSetup({ useStages: !setup.useStages })}
            onChange={(stages) => patchSetup({ stages })}
          />
        )}

        <Controls
          timer={timer}
          onStart={() => {
            primeAudio()
            timer.start()
          }}
          onFinish={() => setFinishing(true)}
        />

        {/* Editable at every point in the brew — an explicit requirement. */}
        <section className="mt-8">
          <div className="flex items-center justify-between gap-3">
            <Label>Target time</Label>
            {/* Only a staged pour can go without one; a shot is defined by its
                time, and the other methods are timed all the way through. */}
            {staged && (
              <Switch
                checked={setup.useTarget}
                disabled={timer.started}
                label="Use a target time"
                onChange={(useTarget) => patchSetup({ useTarget })}
              />
            )}
          </div>

          <div className="mt-2">
            {!setup.useTarget ? (
              <p className="text-[0.8125rem] leading-relaxed text-faint">
                No target. The timer counts up and the stages below are the guide.
              </p>
            ) : def.timeFormat === 'clock' ? (
              <DurationStepper
                value={setup.targetS}
                onChange={(targetS) => patchSetup({ targetS })}
                step={15}
                min={15}
                max={3600}
              />
            ) : (
              <Stepper
                value={setup.targetS}
                onChange={(targetS) => patchSetup({ targetS: Math.round(targetS) })}
                step={1}
                min={5}
                max={180}
                decimals={0}
                suffix="sec"
              />
            )}
          </div>
        </section>

        <Recipe
          doseG={setup.doseG}
          ratio={setup.ratio}
          tempC={setup.tempC}
          grind={setup.grind}
          totalWater={totalWater}
          def={def}
          locked={timer.started}
          onPatch={patchSetup}
        />
      </Screen>

      <BrewFinish
        open={finishing}
        onClose={() => setFinishing(false)}
        onSaved={() => setFinishing(false)}
      />
    </>
  )
}

/* -------------------------------------------------------------------------- */

function MethodPicker({
  value,
  disabled,
  onChange,
}: {
  value: string
  disabled: boolean
  onChange: (method: (typeof METHOD_LIST)[number]['id']) => void
}) {
  return (
    <div className="-mx-5 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="flex gap-2 pb-1">
        {METHOD_LIST.map((method) => {
          const selected = method.id === value
          return (
            <button
              key={method.id}
              type="button"
              disabled={disabled && !selected}
              onClick={() => onChange(method.id)}
              className={`shrink-0 rounded-sm border px-3.5 py-2 text-sm transition-colors disabled:opacity-30 ${
                selected
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-hairline bg-surface text-muted'
              }`}
            >
              {method.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function TimerFace({
  elapsedMs,
  targetS,
  overTarget,
  started,
  running,
  children,
}: {
  elapsedMs: number
  targetS: number | null
  overTarget: boolean
  started: boolean
  running: boolean
  children: React.ReactNode
}) {
  const progress = targetS === null ? 0 : Math.min(1, elapsedMs / 1000 / Math.max(1, targetS))

  return (
    <section className="mt-9 text-center">
      <div
        className={`tnum font-display leading-none tracking-tight transition-colors ${
          overTarget ? 'text-overrun' : 'text-ink'
        } ${started ? '' : 'text-faint'}`}
        style={{ fontSize: 'clamp(3.75rem, 22vw, 5.5rem)' }}
      >
        {formatElapsed(elapsedMs)}
      </div>

      {/* A hairline that fills to the target, then holds. With no target
          there is nothing to fill toward, so only the rule is drawn. */}
      <div className="mx-auto mt-5 h-px w-full max-w-[280px] bg-hairline">
        {targetS !== null && (
          <div
            className={`h-px transition-[width] duration-150 ease-linear ${
              overTarget ? 'bg-overrun' : 'bg-accent'
            }`}
            style={{ width: `${progress * 100}%`, opacity: running || started ? 1 : 0.4 }}
          />
        )}
      </div>

      <div className="mt-4 min-h-[3.25rem]">{children}</div>
    </section>
  )
}

/** Ratio-first readout, for a shot or for an unstaged brew. */
function PlainReadout({
  ratio,
  totalWater,
  yieldMode,
  overTarget,
  elapsedS,
  targetS,
  overrunLabel,
}: {
  ratio: number
  totalWater: number
  yieldMode: 'weight' | 'water'
  overTarget: boolean
  elapsedS: number
  targetS: number | null
  overrunLabel: string
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="tnum font-display text-[1.75rem] leading-none tracking-tight">
        1:{round(ratio, 1)}
      </div>
      {overTarget && targetS !== null ? (
        <div className="tnum text-sm text-overrun">
          {formatDelta(elapsedS - targetS)} {overrunLabel}
        </div>
      ) : (
        <div className="tnum text-sm text-muted">
          {totalWater.toFixed(yieldMode === 'weight' ? 1 : 0)} g{' '}
          {yieldMode === 'weight' ? 'out' : 'water'}
          {targetS !== null && ` · ${formatClock(targetS)} target`}
        </div>
      )}
    </div>
  )
}

function StageReadout({
  stage,
  nextStage,
  elapsedS,
  totalWater,
  started,
  overTarget,
  targetS,
  overrunLabel,
}: {
  stage: Stage | null
  nextStage: Stage | null
  elapsedS: number
  totalWater: number
  started: boolean
  overTarget: boolean
  targetS: number | null
  overrunLabel: string
}) {
  if (!started) {
    return (
      <div className="tnum text-sm text-muted">
        {totalWater.toFixed(0)} g water
        {targetS !== null && ` · ${formatClock(targetS)} target`}
      </div>
    )
  }

  const water = stage ? stageWaterG(stage, totalWater) : null
  // Only stages whose duration is itself the instruction get a countdown, and
  // only toward a stage that has a time to count toward.
  const countdownTo = stage?.countdown && !overTarget && nextStage?.atS !== null ? nextStage : null

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="font-display text-[1.5rem] leading-none tracking-tight">
        {stage?.label ?? 'Ready'}
        {water !== null && <span className="tnum text-muted"> · {water} g</span>}
      </div>
      {overTarget && targetS !== null ? (
        <div className="tnum text-sm text-overrun">
          {formatDelta(elapsedS - targetS)} {overrunLabel}
        </div>
      ) : countdownTo ? (
        <div className="tnum text-sm text-muted">
          {countdownTo.label} in {Math.max(0, Math.ceil((countdownTo.atS ?? 0) - elapsedS))}s
        </div>
      ) : targetS !== null ? (
        <div className="tnum text-sm text-muted">{formatClock(targetS)} target</div>
      ) : (
        <div className="tnum text-sm text-faint">Pour to the weights below</div>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function Controls({
  timer,
  onStart,
  onFinish,
}: {
  timer: ReturnType<typeof useBrewSession>['timer']
  onStart: () => void
  onFinish: () => void
}) {
  if (!timer.started) {
    return (
      <div className="mt-7">
        <Button variant="primary" full onClick={onStart} className="py-3.5">
          Start
        </Button>
      </div>
    )
  }

  if (timer.running) {
    return (
      <div className="mt-7 grid grid-cols-2 gap-3">
        <Button onClick={timer.pause} className="py-3.5">
          Pause
        </Button>
        <Button
          variant="primary"
          className="py-3.5"
          onClick={() => {
            // Freeze the clock, then go straight into the log sheet. Closing
            // the sheet leaves the brew paused, so nothing is lost either way.
            timer.pause()
            onFinish()
          }}
        >
          Stop
        </Button>
      </div>
    )
  }

  return (
    <div className="mt-7 space-y-3">
      <Button variant="primary" full onClick={onFinish} className="py-3.5">
        Finish and log
      </Button>
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={timer.resume}>Resume</Button>
        <Button variant="quiet" onClick={timer.reset}>
          Discard
        </Button>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function Recipe({
  doseG,
  ratio,
  tempC,
  grind,
  totalWater,
  def,
  locked,
  onPatch,
}: {
  doseG: number
  ratio: number
  tempC: number | null
  grind: string
  totalWater: number
  def: (typeof METHOD_LIST)[number]
  locked: boolean
  onPatch: (patch: { doseG?: number; ratio?: number; tempC?: number | null; grind?: string }) => void
}) {
  const waterLabel = def.yieldMode === 'weight' ? 'Target yield' : 'Total water'

  if (locked) {
    return (
      <section className="mt-8">
        <div className="border-t border-hairline">
          <Row label="Dose" value={`${round(doseG, 1)} g`} />
          <Row label="Ratio" value={`1:${round(ratio, 1)}`} />
          <Row
            label={waterLabel}
            value={`${totalWater.toFixed(def.yieldMode === 'weight' ? 1 : 0)} g`}
          />
          <Row
            label="Water temp"
            value={tempC === null ? <span className="text-faint">Not set</span> : `${round(tempC, 1)} °C`}
          />
          <Row label="Grind" value={grind || def.grindHint} />
        </div>
      </section>
    )
  }

  return (
    <section className="mt-8 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Dose">
          <Stepper
            value={doseG}
            onChange={(doseG) => onPatch({ doseG })}
            step={def.doseStep}
            min={1}
            max={200}
            suffix="g"
          />
        </Field>
        <Field label="Ratio 1 :">
          <Stepper
            value={ratio}
            onChange={(ratio) => onPatch({ ratio })}
            step={def.ratioStep}
            min={1}
            max={30}
            suffix={`${totalWater.toFixed(0)} g`}
          />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Water temp">
          <OptionalStepper
            value={tempC}
            onChange={(tempC) => onPatch({ tempC })}
            seed={def.suggestedTempC}
            step={1}
            min={60}
            max={100}
            suffix="°C"
          />
        </Field>
        <Field label="Grind">
          <TextInput
            value={grind}
            placeholder={def.grindHint}
            onChange={(e) => onPatch({ grind: e.target.value })}
          />
        </Field>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * The staged-pour plan, sitting directly under the timer: every stage with the
 * cumulative weight it pours to, so the whole recipe is readable at a glance
 * mid-brew without watching a clock.
 */
function Stages({
  enabled,
  stages,
  totalWater,
  currentIndex,
  started,
  onToggle,
  onChange,
}: {
  enabled: boolean
  stages: Stage[]
  totalWater: number
  currentIndex: number
  started: boolean
  onToggle: () => void
  onChange: (stages: Stage[]) => void
}) {
  const [editing, setEditing] = useState(false)

  const patch = (index: number, patchStage: Partial<Stage>) => {
    onChange(stages.map((s, i) => (i === index ? { ...s, ...patchStage } : s)))
  }

  return (
    <section className="mt-7">
      <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
        <Label>Stages</Label>
        <div className="flex items-center gap-4">
          {enabled && !started && (
            <button
              type="button"
              className="text-[0.8125rem] text-accent"
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? 'Done' : 'Edit'}
            </button>
          )}
          <Switch
            checked={enabled}
            disabled={started}
            label="Staged pours"
            onChange={() => {
              onToggle()
              setEditing(false)
            }}
          />
        </div>
      </div>

      {!enabled ? (
        <p className="pb-1 text-[0.8125rem] leading-relaxed text-faint">
          Just a target time. Turn stages on for a staged pour with a weight for each step.
        </p>
      ) : (
        <ol>
          {stages.map((stage, index) => {
            const water = stageWaterG(stage, totalWater)
            const isCurrent = started && index === currentIndex
            const isPast = started && index < currentIndex

            return (
              <li
                key={stage.id}
                className={`border-b border-hairline py-2.5 last:border-b-0 ${
                  isPast ? 'opacity-40' : ''
                }`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 items-baseline gap-2.5">
                    <span
                      className={`tnum w-9 shrink-0 text-[0.8125rem] ${
                        isCurrent ? 'text-accent' : 'text-faint'
                      }`}
                    >
                      {stage.atS === null ? '—' : formatClock(stage.atS)}
                    </span>
                    <span
                      className={`truncate text-[0.9375rem] ${
                        isCurrent ? 'text-accent' : 'text-ink'
                      }`}
                    >
                      {stage.label}
                    </span>
                  </span>
                  <span
                    className={`tnum shrink-0 text-[0.9375rem] ${
                      isCurrent ? 'text-accent' : 'text-muted'
                    }`}
                  >
                    {water !== null ? `${water} g` : '—'}
                  </span>
                </div>

                {editing && (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[0.8125rem] text-muted">Start at a set time</span>
                      <Switch
                        checked={stage.atS !== null}
                        label={`Time ${stage.label}`}
                        onChange={(timed) =>
                          patch(index, {
                            // Coming back on, land after the previous stage
                            // rather than at zero.
                            atS: timed ? (stages[index - 1]?.atS ?? 0) + 45 : null,
                          })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {stage.atS !== null && (
                        <Stepper
                          value={stage.atS}
                          onChange={(atS) => patch(index, { atS: Math.max(0, Math.round(atS)) })}
                          step={5}
                          min={0}
                          max={3600}
                          decimals={0}
                          suffix="s"
                        />
                      )}
                      {stage.waterPct !== null && (
                        <Stepper
                          value={water ?? 0}
                          onChange={(grams) =>
                            patch(index, {
                              waterPct: totalWater > 0 ? Math.min(1, grams / totalWater) : 0,
                            })
                          }
                          step={5}
                          min={0}
                          max={Math.round(totalWater)}
                          decimals={0}
                          suffix="g"
                        />
                      )}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */

/** Sounds a cue when a stage boundary or the target time is crossed. */
function useStageCues(running: boolean, currentIndex: number, overTarget: boolean) {
  const lastStage = useRef(currentIndex)
  const targetFired = useRef(false)

  useEffect(() => {
    if (running && currentIndex > lastStage.current) cueStage()
    lastStage.current = currentIndex
  }, [running, currentIndex])

  useEffect(() => {
    if (!overTarget) {
      targetFired.current = false
      return
    }
    if (running && !targetFired.current) {
      targetFired.current = true
      cueTarget()
    }
  }, [running, overTarget])
}
