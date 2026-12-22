import { Fragment, Suspense, lazy, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { GrindInput } from '../components/GrindInput'
import {
  Button,
  Collapse,
  DurationStepper,
  Field,
  Label,
  OptionalStepper,
  Row,
  Stepper,
  Switch,
  Ticker,
  revealAfterOpening,
} from '../components/ui'
import { IconCheck, IconRecipes, IconSettings, IconSuggest } from '../components/Icons'
import { NewTag } from '../components/NewTag'
import { libraryOpened } from '../lib/library'
import { SetupCard } from '../components/SetupCard'
import { GrinderChoice } from '../components/GrinderChoice'
import { GrinderHint } from '../components/GrinderHint'
import { grinderFor, useGrinders } from '../lib/grinders'
import { usePourEgg } from '../components/PourEgg'
import { StagePlan } from '../components/StagePlan'
import { StageTicker } from '../components/StageTicker'
import { PourGraph } from '../components/PourGraph'
import { prefetchPourChart } from '../components/pour/PourChartFrame'
import { ScalePanel } from '../components/ScalePanel'
import { MachineCard } from '../components/MachineCard'
import { ShotGraph } from '../components/ShotGraph'
import { ConnectionPill } from '../components/ConnectionPill'
import { useBrewSession } from '../lib/brewSession'
import { useScale } from '../lib/scaleSession'
import { useMachine } from '../lib/machineSession'
import { NUDGE_FOR_S, afterPours, swirlNudges } from '../lib/swirlNudge'
import { CURVE_STEP_S } from '../lib/scale/curve'
import type { SwirlKind } from '../lib/scale/swirl'
import { lastGrindForMethod, type LastGrind } from '../lib/db'
import type { Grinder } from '../lib/types'
import { cacheOwner } from '../lib/readCache'
import { useOnline } from '../lib/connection'
import { adviceLabel } from '../lib/grindAdvice'
import { DialInReference } from '../components/DialInSheet'
import { useAsync } from '../lib/useAsync'
import { usePlanView, useStartDelay } from '../lib/theme'
import {
  MAX_ICE_PCT,
  METHOD_LIST,
  METHODS,
  MIN_ICE_PCT,
  MIN_STAGE_S,
  iceSplit,
  linkPourWeights,
  rescaleStages,
  stageAt,
  stageWaterG,
  targetWaterG,
  type Stage,
} from '../lib/methods'
import { cueCount, cueNudge, cueStage, cueTarget, primeAudio } from '../lib/cue'
import { formatClock, formatDelta, formatElapsed, round } from '../lib/format'
import { BrewFinish } from './BrewFinish'
import { BrewOverview, OverviewTile } from '../components/BrewOverview'
import { WorkCard } from '../components/WorkCard'
import { useWorkMode } from '../lib/work'
import { hasOverview } from '../lib/brewGuide'

/**
 * The last grind note read for each method, for the life of the page.
 *
 * `lastGrindForMethod` is deliberately not behind `cached()` (see db.ts: a
 * failed read and "no suggestion" look the same, so one must not be kept as
 * the other), which means every visit to the tab used to start with no note
 * and grow one when the query came back. Memory, not storage: it only
 * bridges a tab switch, the fresh answer still replaces it every time, and a
 * reload starts clean. Keyed by the signed-in user, the method and the grinder, the
 * same way the read cache is, so signing in as someone else never shows the
 * last person's coffee even for a beat.
 */
const lastGrindSeen = new Map<string, LastGrind | null>()

/**
 * The recipe suggester, fetched the first time it is wanted. It brings the
 * `motion` library for its status line, which nothing on the first paint
 * needs; the fetch starts as soon as a finger touches the row, so by the time
 * the tap lands it is usually already here.
 */
const loadSuggestSheet = () => import('../components/SuggestSheet')
const SuggestSheet = lazy(() => loadSuggestSheet().then((mod) => ({ default: mod.SuggestSheet })))

export function Brew() {
  const { setup, timer, patchSetup, selectMethod } = useBrewSession()
  const [finishing, setFinishing] = useState(false)
  // Work mode (lib/work.ts): the café's coffees in place of the method row
  // and the recipe card, V60 only, and nothing saved at the end.
  const work = useWorkMode()
  useEffect(() => {
    if (work && setup.method !== 'pourover' && !timer.started) selectMethod('pourover')
  }, [work, setup.method, timer.started, selectMethod])
  const [suggesting, setSuggesting] = useState(false)
  const [overviewing, setOverviewing] = useState(false)
  // Mounted from the first open on, so later openings do not wait on Suspense.
  const [suggestWanted, setSuggestWanted] = useState(false)
  if (suggesting && !suggestWanted) setSuggestWanted(true)
  const online = useOnline()
  const { startDelayS } = useStartDelay()
  const { planView, setPlanView } = usePlanView()
  const compact = useShortScreen()

  const leadIn = useLeadIn(startDelayS, timer.start)
  const scale = useScale()
  const machine = useMachine()

  // The scale stopped the brew: straight to the log, as Stop does. Opened
  // here rather than by the scale, which lives above the router; a stop that
  // happened on another tab opens it on the way back. Taken back (the
  // dripper back on, or Keep brewing), the sheet it opened closes again.
  // The espresso machine ending its shot does the same.
  const stoppedAt = scale.autoStopped?.at ?? machine.shotEnded?.at ?? null
  const openedForStop = useRef<number | null>(null)
  useEffect(() => {
    if (stoppedAt !== null) {
      if (openedForStop.current !== stoppedAt) {
        openedForStop.current = stoppedAt
        setFinishing(true)
      }
    } else if (openedForStop.current !== null) {
      openedForStop.current = null
      setFinishing(false)
    }
  }, [stoppedAt])
  // With a scale connected, Start tares it and waits for the water instead of
  // counting in: the pour is a better signal than any number of seconds, and
  // the count-in only ever existed to stand in for it.
  const startsOnPour = scale.status === 'on' && scale.autoStart
  // The grind note is about this grinder's last setting, so it waits for the
  // grinders to be known: asked before, it would answer for all of them and
  // then change its mind.
  const grinders = useGrinders()
  const grinder = grinderFor(setup.method, grinders, setup.grinderId)
  const grinderId = grinder?.id ?? null
  const grindKey = `${cacheOwner()}:${setup.method}:${grinderId ?? '-'}`
  const { data: fetchedGrind } = useAsync(
    () =>
      grinders === null
        ? Promise.resolve(null)
        : lastGrindForMethod(setup.method, grinderId).then((grind) => {
            lastGrindSeen.set(grindKey, grind)
            return grind
          }),
    [grindKey, grinders === null],
  )
  // The answer from the last visit until this visit's arrives, so coming
  // back to the tab paints the card whole instead of growing a note a
  // quarter of a second later. See `lastGrindSeen`.
  const lastGrind = fetchedGrind ?? lastGrindSeen.get(grindKey) ?? null
  const egg = usePourEgg()
  const recipeRef = useRef<HTMLDivElement>(null)

  const def = METHODS[setup.method]
  const elapsedS = timer.elapsedMs / 1000
  // One Start, for the button on the tab and the one at the foot of the
  // overview.
  //
  // With the espresso machine connected and ready, Start is the machine's:
  // it tares the scale and runs the program, and the clock starts when the
  // pump does (lib/machineSession.tsx). Not ready — off, empty, another app
  // on it — and Start times the shot by hand as it always has.
  const machineStarts = setup.method === 'espresso' && machine.ready
  const start = () => {
    primeAudio()
    if (machineStarts) void machine.begin()
    else if (startsOnPour) scale.arm()
    else leadIn.begin()
  }

  // `recipeWater` is the whole recipe. `brewWater` is what actually goes
  // through the grounds — the two differ once ice is waiting in the vessel,
  // and every stage weight is a share of the latter.
  const recipeWater = targetWaterG(setup.doseG, setup.ratio)
  const iced = setup.iced && def.supportsIce
  const { iceG, brewWaterG: brewWater } = iceSplit(recipeWater, iced, setup.icePct)

  const staged = setup.useStages && setup.stages.length > 0
  // Two different questions. `staged` is whether there is a plan at all —
  // which decides whether the list of weights is shown. `timedStaged` is
  // whether that plan divides the clock, which is what everything driven by
  // elapsed time hangs off: the readout, the cues, the implied target.
  const timedStaged = staged && setup.timedStages
  // A timed plan divides the target time, so it implies a target. Untimed,
  // there is nothing dividing anything, and the brew can run without one.
  const targetS = timedStaged || setup.useTarget ? setup.targetS : null
  const overTarget = timer.started && targetS !== null && elapsedS >= targetS
  const { current: stage, currentIndex, next: nextStage } = stageAt(
    timedStaged ? setup.stages : [],
    elapsedS,
  )

  useStageCues(timer.running, timedStaged ? currentIndex : -1, overTarget)

  // What the scale has made of the swirls, for the line under the stage. Two
  // things it can say there, each for a few seconds and neither moving
  // anything else on the screen: that it has just seen one, and, when a
  // suggested recipe's step says to swirl and none has been seen with the
  // moment for it going by, to give it one (lib/swirlNudge.ts). The second
  // needs the scale connected: without it nobody knows whether the brewer
  // was swirled, and saying so regardless would be nagging.
  const seenSwirl = scale.swirlSeen
  const justSwirled =
    timer.started && seenSwirl !== null && elapsedS - seenSwirl.s > -1 && elapsedS - seenSwirl.s < SWIRL_SEEN_FOR_S
  const planned = useMemo(
    () => (timedStaged && setup.method === 'pourover' ? swirlNudges(setup.stages, setup.targetS) : []),
    [timedStaged, setup.method, setup.stages, setup.targetS],
  )
  // Brought forward to just after the pour has stopped, read off the scale's
  // own curve: the bloom is swirled as the kettle lifts, not fifteen seconds
  // on. The curve is redrawn a few times a second; this is a short scan.
  const bloomWater = planned.length > 0 && setup.stages[0] ? stageWaterG(setup.stages[0], brewWater) : null
  const nudges = useMemo(
    () =>
      planned.length === 0
        ? planned
        : afterPours(planned, scale.liveSteps, CURVE_STEP_S, { bloom: bloomWater, final: brewWater }),
    [planned, scale.liveSteps, bloomWater, brewWater],
  )
  const swirlDue =
    scale.status === 'on' && timer.running
      ? (nudges.find(
          (nudge) =>
            elapsedS >= nudge.dueS &&
            elapsedS < nudge.dueS + NUDGE_FOR_S &&
            seenSwirl?.kind !== nudge.kind &&
            !scale.swirls.some((swirl) => swirl.k === nudge.kind),
        )?.kind ?? null)
      : null
  useEffect(() => {
    if (swirlDue) cueNudge()
  }, [swirlDue])
  const swirlNote: SwirlNoteValue | null = justSwirled
    ? { say: 'seen', which: seenSwirl.kind }
    : swirlDue
      ? { say: 'nudge' }
      : null

  // Up to the top the moment the brew begins: the count-in, the wait for the
  // first pour, or the clock itself (which the overview sheet's Start, or the
  // pour, can set going without the tab's button). Start sits under the
  // setup card, so whoever pressed it was scrolled down to it, and the card
  // folding away left them looking at the bottom of a page whose clock was
  // above the screen. Only on the change: a brew restored after a reload or
  // a lock is left where it is, which is already the top.
  const beginning = timer.started || leadIn.remaining !== null || scale.waiting
  const wasBeginning = useRef(beginning)
  useEffect(() => {
    if (beginning && !wasBeginning.current) {
      window.scrollTo({
        top: 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      })
    }
    wasBeginning.current = beginning
  }, [beginning])
  // The graph is a chunk of its own and appears the moment the brew starts,
  // as part of the start sequence. Asked for as soon as there is a plan it
  // could draw, it is here long before anyone reaches for Start.
  // An espresso machine draws its shot too, so with one remembered the chart
  // is fetched before Start in the same way.
  const shotGraphLikely = setup.method === 'espresso' && machine.device !== null
  useEffect(() => {
    if (timedStaged || shotGraphLikely) prefetchPourChart()
  }, [timedStaged, shotGraphLikely])

  // A shot the espresso machine is pulling has a face of its own: smaller
  // figures, so the live graph can stand in the middle of the screen.
  const machineShotOn = machine.shot && timer.started

  // What the face says under its numerals: the count-in, the wait for the
  // first pour, or the stage the brew is in.
  const readout =
    leadIn.remaining !== null ? (
      <div className="text-sm text-muted">Get the kettle ready</div>
    ) : scale.waiting ? (
      <div className="text-sm text-accent">Pour to start the clock</div>
    ) : timedStaged ? (
      <StageReadout
        stage={stage}
        nextStage={nextStage}
        elapsedS={elapsedS}
        totalWater={brewWater}
        started={timer.started}
        overTarget={overTarget}
        targetS={targetS}
        overrunLabel={def.overrunLabel}
        swirlNote={swirlNote}
      />
    ) : (
      <PlainReadout
        swirlNote={swirlNote}
        ratio={setup.ratio}
        totalWater={brewWater}
        yieldMode={def.yieldMode}
        overTarget={overTarget}
        elapsedS={elapsedS}
        targetS={targetS}
        overrunLabel={def.overrunLabel}
      />
    )

  return (
    <>
      <Screen
        title="Finca"
        mark={egg.mark}
        action={
          <div className="flex items-center gap-1">
            {/* The scale and the machine, connected or not, beside Settings. */}
            <ConnectionPill />
            <Link to="/settings" aria-label="Settings" className="-m-0.5 block p-3 text-muted">
              <IconSettings className="h-5 w-5" />
            </Link>
          </div>
        }
      >
        {/* Folded away once the clock runs, with the setup under it. Every
            other method is locked mid-brew anyway, so all the row said then
            was the method's name, at the cost of the height that let the
            pour's controls fit on a short screen. */}
        <Collapse open={!timer.started && !work} animateOnMount={false}>
          <MethodPicker value={setup.method} disabled={timer.started} onChange={selectMethod} />
        </Collapse>

        {/* The recipe, the figures it comes to, and what the last brew said
            about the grind — all decided before Start, so all retired once
            the clock runs. On a height, so the timer rises into the space
            instead of the page snapping shut underneath it.

            Not animated on mount, though. The card is open on every visit to
            the tab, and unfolding it from nothing each time — with the
            recipes and the note then landing mid-unfold and jumping it to
            twice the height — was the card "appearing in a non smooth way".
            It moves when Start and Reset move it, and otherwise it is simply
            there.

            The grind note is an instruction for the grinder, so it has to be
            read before the brew starts — a placeholder inside the grind field
            disappears the moment anything is typed there. It is the foot of
            the card rather than a card of its own because it is about the
            recipe directly above it. */}
        <Collapse open={!timer.started} animateOnMount={false} bleed={work}>
          {work ? (
            // The overview goes on the card in Work mode, where the coffee
            // and its recipe are read, rather than under Start (see WorkCard).
            <WorkCard onOverview={() => setOverviewing(true)} />
          ) : (
          <>
          {/* The two ways to a recipe you have not made up yourself, side by
              side: have one written for this coffee, or pick one that already
              exists. Offline the suggester goes and the library, which is
              kept on the phone, has the row to itself. On espresso both are
              links in the recipe card's header instead (see SetupCard), to
              leave the top of the tab room for the machine. */}
          {setup.method !== 'espresso' && (
            <div className="mt-4 flex gap-3">
              {online && (
                <SuggestTile
                  onOpen={() => setSuggesting(true)}
                  onIntent={() => void loadSuggestSheet()}
                />
              )}
              <RecipesTile />
            </div>
          )}
          <SetupCard
            suggest={
              online && setup.method === 'espresso'
                ? { onOpen: () => setSuggesting(true), onIntent: () => void loadSuggestSheet() }
                : undefined
            }
            note={lastGrind?.advice ? <GrindNote lastGrind={lastGrind} /> : undefined}
            grinder={<GrinderChoice grinders={grinders} disabled={timer.started} />}
            onAdjust={() =>
              recipeRef.current?.scrollIntoView({
                // An explicit behaviour overrides the stylesheet's
                // scroll-behavior, so Reduce Motion has to be asked here.
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                block: 'start',
              })
            }
          />
          </>
          )}
        </Collapse>

        {/* The espresso machine, with the recipe rather than under the face:
            whether it is hot and which program Start will run are part of
            setting up the shot, and under the face it began below the fold
            of a phone. Gone once the shot starts, as the setup is. */}
        {setup.method === 'espresso' && machine.device && !timer.started && <MachineCard />}

        {suggestWanted && (
          <Suspense fallback={null}>
            <SuggestSheet open={suggesting} onClose={() => setSuggesting(false)} />
          </Suspense>
        )}

        {/* With a scale connected the face is the scale's: the weight takes
            the big numeral and the clock stands beside the flow under it.
            Without one it is the clock's, as it always was. What is said
            underneath is the same either way. */}
        {machineShotOn ? (
          <>
            <MachineShotFace
              stopAtMl={
                machine.byWeight && scale.status === 'on'
                  ? null
                  : machine.program === 'man'
                    ? null
                    : (machine.doses?.[machine.program] ?? null)
              }
              byWeight={machine.byWeight && scale.status === 'on'}
              grams={scale.status === 'on' ? scale.grams : null}
              flowG={scale.status === 'on' ? scale.flow : null}
              yieldG={recipeWater}
              elapsedMs={timer.elapsedMs}
              bar={machine.reading?.bar ?? 0}
              flowMl={machine.reading?.flowMl ?? 0}
              volumeMl={machine.reading?.volumeMl ?? 0}
              running={timer.running}
              overTarget={overTarget}
            />
            {/* The shot drawn as it pulls, over the last one, in the middle
                of the screen: between the figures and Stop, which the face
                above is kept small enough to leave in reach. */}
            <ShotGraph
              setup={setup}
              elapsedS={elapsedS}
              yieldG={recipeWater}
              markYield={machine.byWeight && scale.status === 'on'}
              targetS={targetS}
              grams={scale.status === 'on' ? scale.liveSteps : []}
              pressure={machine.liveBar}
              over={overTarget}
            />
          </>
        ) : scale.status === 'on' ? (
          <ScaleFace
            grams={scale.grams}
            flow={scale.flow}
            battery={scale.battery}
            error={scale.error}
            onTare={() => void scale.tare()}
            cupTaredAt={scale.cupTaredAt}
            elapsedMs={timer.elapsedMs}
            targetS={targetS}
            overTarget={overTarget}
            started={timer.started}
            running={timer.running}
            leadIn={leadIn.remaining}
            leadInTotal={startDelayS}
            poised={scale.waiting}
          >
            {readout}
          </ScaleFace>
        ) : (
          <TimerFace
            elapsedMs={timer.elapsedMs}
            targetS={targetS}
            overTarget={overTarget}
            started={timer.started}
            running={timer.running}
            leadIn={leadIn.remaining}
            leadInTotal={startDelayS}
            poised={scale.waiting}
          >
            {readout}
          </TimerFace>
        )}

        <ScalePanel />

        {/* Every stage, not just the current one: if the timing has drifted
            the weight to pour to still has to be readable. A timed plan is
            drawn by default, water against the clock, and can be switched to
            the list; one poured by the scale has no time axis to draw on and
            is always the list.

            The switch only exists while the brew runs, because that is the
            only time the plan is shown this way — before Start the plan is
            the editable bar in the setup below. Right-aligned and quiet, a
            link rather than a control, so it does not compete with the clock
            it sits under. */}
        {/* While the brew runs, the recipe in one line, since the card that
            holds it is folded away above and the figures are still wanted
            mid-pour: how much coffee, how much water, how hot, what grind.
            The graph-or-list switch shares the row, on the right, where it
            had a row of its own; on a short screen that row was the height
            between Pause and Stop being in reach and being under the tab bar. */}
        {timer.started && (
          <div className="mt-2 flex min-h-11 items-center gap-3">
            {/* Centred like the face above it, unless the switch shares the row. */}
            <p
              className={`tnum min-w-0 flex-1 text-caption leading-snug text-muted ${
                staged && setup.timedStages ? '' : 'text-center'
              }`}
            >
              {/* Each figure kept whole, so a narrow line breaks between them
                  and never leaves "grind" at the end of one line and its
                  setting at the start of the next. The separator stays out
                  of the unbreakable part, or there is nowhere to break. */}
              {runningRecipe({
                doseG: setup.doseG,
                // The plain readout above already says the water; a staged
                // one says only the stage's.
                brewWater: timedStaged ? brewWater : null,
                iceG,
                tempC: setup.tempC,
                grind: setup.grind,
                yieldMode: def.yieldMode,
              }).map((part, i) => (
                <Fragment key={part}>
                  {i > 0 && ' · '}
                  <span className="whitespace-nowrap">{part}</span>
                </Fragment>
              ))}
            </p>
            {staged && setup.timedStages && (
              <button
                type="button"
                onClick={() => setPlanView(planView === 'graph' ? 'list' : 'graph')}
                className="press -my-2 flex min-h-11 shrink-0 items-center px-1 text-caption font-medium text-accent"
              >
                {planView === 'graph' ? 'Show as list' : 'Show as graph'}
              </button>
            )}
          </div>
        )}
        {staged && timer.started && setup.timedStages && planView === 'graph' && (
          <PourGraph
            stages={setup.stages}
            targetS={setup.targetS}
            totalWaterG={brewWater}
            elapsedS={elapsedS}
            currentIndex={currentIndex}
            actual={scale.liveSteps}
            swirls={scale.swirls}
            className="mt-1"
            compact={compact}
          />
        )}
        {staged && timer.started && (!setup.timedStages || planView === 'list') && (
          <StageTicker
            className="mt-1"
            stages={setup.stages}
            targetS={setup.targetS}
            totalWaterG={brewWater}
            elapsedS={elapsedS}
            currentIndex={currentIndex}
            timed={setup.timedStages}
          />
        )}

        <Controls
          timer={timer}
          leadIn={leadIn}
          waitingForPour={scale.waiting}
          startingShot={machine.starting}
          machineShot={machine.shot}
          onStopShot={machine.end}
          onStart={start}
          // Only where there is a plan of pours to go over (lib/brewGuide.ts).
          onOverview={hasOverview(setup) ? () => setOverviewing(true) : undefined}
          onStopWaiting={(startNow) => {
            scale.disarm()
            if (startNow) timer.start()
          }}
          onFinish={() => setFinishing(true)}
          work={work}
        />

        {/* Editable at every point in the brew — an explicit requirement. */}
        <section className="mt-8 rounded-lg bg-surface p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <Label>Target time</Label>
            {/* A pour-over can run untimed unless the stage bar is dividing
                the target, in which case there has to be one. */}
            {def.timeFormat === 'clock' && !timedStaged && (
              <Switch
                checked={setup.useTarget}
                disabled={timer.started}
                label="Use a target time"
                onChange={(useTarget) => patchSetup({ useTarget })}
              />
            )}
          </div>

          <div className="mt-2">
            {targetS === null ? (
              <p className="text-caption leading-relaxed text-muted">
                No target. The timer simply counts up.
              </p>
            ) : def.timeFormat === 'clock' ? (
              <DurationStepper
                value={setup.targetS}
                onChange={(next) =>
                  patchSetup({
                    targetS: next,
                    // The stages divide the target, so they travel with it.
                    stages: staged ? rescaleStages(setup.stages, setup.targetS, next) : setup.stages,
                  })
                }
                step={15}
                // A staged plan cannot be squeezed below what its own stages
                // need: every stage has a floor of MIN_STAGE_S, and a target
                // shorter than their sum leaves rescaling with nowhere to put
                // the last of them. Five pours and a drawdown ask for half a
                // minute, which is well under any pour-over anybody sets, so
                // the floor only ever bites on a plan being deliberately
                // squashed.
                min={staged ? Math.max(15, MIN_STAGE_S * setup.stages.length) : 15}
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

        {def.stages.length > 0 && !timer.started && (
          <section className="mt-5 rounded-lg bg-surface p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
              <Label>Stages</Label>
              <Switch
                checked={setup.useStages}
                label="Staged pours"
                onChange={(useStages) => patchSetup({ useStages })}
              />
            </div>

            {/* Two collapses rather than a swap. Both run the same duration
                and the same curve, so the closing one gives up exactly as much
                height as the opening one takes: the section interpolates
                between the two heights instead of jumping to the new one and
                the plan dissolves into the sentence it replaces. */}
            <Collapse open={staged} animateOnMount={false}>
              <StagePlan
                stages={setup.stages}
                targetS={setup.targetS}
                totalWaterG={brewWater}
                onChange={(stages) => patchSetup({ stages })}
                timed={setup.timedStages}
                onTimed={(timedStages) => patchSetup({ timedStages })}
                pourRange={def.pourRange}
                linkPours={setup.linkPours}
                onLinkPours={(linkPours) =>
                  patchSetup({
                    linkPours,
                    // Switching it on re-splits immediately, so the bar shows
                    // the result rather than waiting for the next drag.
                    stages: linkPours ? linkPourWeights(setup.stages) : setup.stages,
                  })
                }
              />
            </Collapse>
            <Collapse open={!staged} animateOnMount={false}>
              <p className="text-caption leading-relaxed text-muted">
                Just a target time. Turn stages on to split it into a bloom and pours, each with a
                weight to hit.
              </p>
            </Collapse>
          </section>
        )}

        <div ref={recipeRef} className="scroll-mt-20">
          <Recipe
            work={work}
            iced={iced}
            icePct={setup.icePct}
            iceG={iceG}
            staged={staged}
            brewWater={brewWater}
            doseG={setup.doseG}
            ratio={setup.ratio}
            tempC={setup.tempC}
            grind={setup.grind}
            totalWater={recipeWater}
            def={def}
            lastGrind={lastGrind}
            grinder={grinder}
            locked={timer.started}
            scaleGrams={scale.status === 'on' ? scale.grams : null}
            onPatch={patchSetup}
          />
        </div>
      </Screen>

      {!work && <GrinderHint grinders={grinders} brewing={timer.started} />}

      <BrewOverview
        open={overviewing && hasOverview(setup) && !timer.started}
        onClose={() => setOverviewing(false)}
        onStart={() => {
          setOverviewing(false)
          start()
        }}
      />

      <BrewFinish
        open={finishing && !work}
        onClose={() => setFinishing(false)}
        onSaved={() => setFinishing(false)}
      />
    </>
  )
}

/* -------------------------------------------------------------------------- */

/** What the last brew of this method said to change about the grind. */
/**
 * The way into the recipe suggester: a tile of its own above the recipe
 * card, in the accent's soft tint, sharing its row with the recipe library.
 *
 * It was a row inside the card, under the figures, and read as one more line
 * of the card rather than as something the app can do — easy to scroll past
 * on the way to Start. Above the card it is the first thing after choosing a
 * method, which is where the question it answers comes up: what should I
 * brew this with? Tinted rather than filled, so it stands apart from the
 * card without competing with Start, the one filled accent on the screen.
 */
function SuggestTile({ onOpen, onIntent }: { onOpen: () => void; onIntent: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onPointerDown={onIntent}
      className="press flex min-h-[64px] flex-1 items-center gap-3 rounded-lg bg-accent-soft px-3.5 py-3 text-left"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-accent shadow-xs">
        <IconSuggest className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <span className="min-w-0 text-small font-semibold leading-snug text-accent">
        Suggest a recipe
      </span>
    </button>
  )
}

/**
 * The way into the recipe library, beside the suggester and the same size,
 * because to whoever is standing there they are two answers to one question.
 * Plain where that one is tinted: the spark marks what Claude writes, and
 * nothing behind this one is written to order.
 *
 * "New" until the library has been opened once. It sits on the tile's top edge
 * rather than beside the words, which already fill the tile on a small phone.
 */
function RecipesTile() {
  return (
    <Link
      to="/recipes"
      className="press relative flex min-h-[64px] flex-1 items-center gap-3 rounded-lg bg-surface px-3.5 py-3 shadow-xs"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-raised text-ink">
        <IconRecipes className="h-5 w-5" strokeWidth={1.7} />
      </span>
      <span className="min-w-0 text-small font-semibold leading-snug text-ink">Browse recipes</span>
      {!libraryOpened() && <NewTag className="absolute -top-2 right-3" />}
    </Link>
  )
}

function GrindNote({ lastGrind }: { lastGrind: LastGrind }) {
  // "Spot on" is the one note that asks for nothing, so it should not wear
  // the same warm red as the two that do.
  const perfect = lastGrind.advice === 'perfect'
  const tone = perfect ? 'good' : 'accent'

  return (
    <div
      className={`flex items-center gap-2.5 px-4 py-2.5 ${perfect ? 'bg-good-soft' : 'bg-accent-soft'}`}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: `var(--${tone})` }}
      />
      {/*
        One line, instruction first. This was two — "From your last brew" and
        the coffee on a line of their own, the instruction under them at body
        size — and at the foot of a card whose whole job is to be short, the
        note ended up nearly as tall as the recipe it annotates. What has to be
        read before Start is the instruction and the setting, so those lead in
        ink; where they came from is the muted tail on the same line, and the
        part that gives way (truncating) when a coffee's name is long.

        The coffee still has to be there: this query is scoped to the method,
        not the beans, so the setting may have been dialled on a different
        bag, and naming it is what lets the number be judged rather than
        merely obeyed.
      */}
      <p className="min-w-0 flex-1 truncate text-small leading-snug text-ink">
        {perfect ? (
          <>
            Spot on at <span className="tnum font-medium">{lastGrind.setting}</span>
          </>
        ) : (
          <>
            <span className="font-medium">{adviceLabel(lastGrind.advice)}</span> than{' '}
            <span className="tnum font-medium">{lastGrind.setting}</span>
          </>
        )}
        <span className="text-muted">
          {' · '}last brew{lastGrind.coffee ? `, ${lastGrind.coffee}` : ''}
        </span>
      </p>
    </div>
  )
}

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
              className={`press shrink-0 rounded-full border px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-30 ${
                selected
                  ? 'border-accent-fill bg-accent-fill text-on-accent shadow-sm'
                  : 'border-hairline bg-surface text-muted shadow-xs'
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

/**
 * True for a beat after `value` turns true, then false until it turns off and
 * on again. Lets a one-shot animation key off a state change without the
 * component having to remember whether it already fired.
 *
 * Seeded with the current value, so a brew restored from a locked phone
 * arrives already running rather than replaying its own start.
 */
/**
 * The running brew's recipe as one line: the coffee, the water (or, for a
 * shot, what comes out) unless the readout is already saying it, the ice
 * waiting in the carafe, the temperature and the grind. Only what is set: an unset temperature or grind is left out
 * rather than shown as a dash, since nothing can be done about it mid-pour.
 */
function runningRecipe({
  doseG,
  brewWater,
  iceG,
  tempC,
  grind,
  yieldMode,
}: {
  doseG: number
  /** Null to leave the water out, where the readout already shows it. */
  brewWater: number | null
  iceG: number
  tempC: number | null
  grind: string
  yieldMode: 'weight' | 'water'
}): string[] {
  return [
    yieldMode === 'weight' ? `${round(doseG, 1)} g in` : `${round(doseG, 1)} g coffee`,
    brewWater !== null &&
      (yieldMode === 'weight' ? `${round(brewWater, 1)} g out` : `${Math.round(brewWater)} g water`),
    iceG > 0 && `${iceG} g ice`,
    tempC !== null && `${round(tempC, 0)} °C`,
    grind.trim() && `grind ${grind.trim()}`,
  ].filter((part): part is string => Boolean(part))
}

/**
 * Whether the screen is short: Safari with its toolbars showing on most
 * iPhones, or an older, smaller phone. There the pour graph gives up some of
 * its height so the buttons under it stay above the tab bar. Measured from
 * the viewport, so it follows the toolbars as they come and go.
 */
function useShortScreen(): boolean {
  const query = '(max-height: 740px)'
  const [short, setShort] = useState(() => typeof window !== 'undefined' && matchMedia(query).matches)
  useEffect(() => {
    const list = matchMedia(query)
    const change = () => setShort(list.matches)
    change()
    list.addEventListener('change', change)
    return () => list.removeEventListener('change', change)
  }, [])
  return short
}

function useJustBecame(value: boolean, ms: number): boolean {
  const [fresh, setFresh] = useState(false)
  const previous = useRef(value)

  useEffect(() => {
    const rose = value && !previous.current
    previous.current = value
    if (!rose) return
    setFresh(true)
    const timer = window.setTimeout(() => setFresh(false), ms)
    return () => window.clearTimeout(timer)
  }, [value, ms])

  return fresh
}

/**
 * True for `ms` after the moment given, and false again once it has passed;
 * for a word said beside the thing it is about and then put away.
 */
function useRecently(at: number | null, ms: number): boolean {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (at === null) return
    setNow(Date.now())
    const left = at + ms - Date.now()
    if (left <= 0) return
    const timer = window.setTimeout(() => setNow(Date.now()), left)
    return () => window.clearTimeout(timer)
  }, [at, ms])
  return at !== null && now < at + ms
}

/* -------------------------------------------------------------------------- */

function TimerFace({
  elapsedMs,
  targetS,
  overTarget,
  started,
  running,
  leadIn = null,
  leadInTotal = 0,
  poised = false,
  children,
}: {
  elapsedMs: number
  targetS: number | null
  overTarget: boolean
  started: boolean
  running: boolean
  /** Seconds left before the clock starts, or null when not counting in. */
  leadIn?: number | null
  /** The whole delay the lead-in is counting down, for the track to fill against. */
  leadInTotal?: number
  /** Waiting on the scale for the first pour: ready, not yet running. */
  poised?: boolean
  children: React.ReactNode
}) {
  const waking = useJustBecame(started, 460)
  const { fill, counting } = trackFill(elapsedMs, targetS, leadIn, leadInTotal)

  return (
    // Closer to the top once the clock runs: the method pills above have
    // folded away, and the room is wanted below, for the plan and the buttons.
    <section className={`text-center transition-[margin] duration-(--duration-base) ${started ? 'mt-1' : 'mt-7'}`}>
      <div
        // One colour class, never two. This used to add `text-faint` on top of
        // `text-ink` for the idle clock, and which of two colour utilities wins
        // is decided by the order Tailwind writes its stylesheet in, not the
        // order of the class list — so ink won, the idle "0.0" was as loud as
        // a running clock, and the wake on Start had nothing to wake from.
        //
        // The colour change is slow on purpose: 440ms rather than the default
        // 150. Crossing the target is the moment the brew changes meaning, it
        // already fires a tone, and an amber that arrives rather than snaps is
        // the eye's version of the same cue.
        className={`tnum font-display leading-none tracking-tight transition-colors duration-(--duration-slow) ${
          overTarget
            ? 'text-overrun'
            : leadIn !== null || poised
              ? 'text-accent'
              : started
                ? 'text-ink'
                : 'text-faint'
        } ${waking ? 'timer-wake' : ''}`}
        style={{ fontSize: 'clamp(3.75rem, 22vw, 5.5rem)' }}
      >
        {leadIn !== null ? leadIn : formatElapsed(elapsedMs)}
      </div>

      <TimerTrack
        fill={fill}
        shown={targetS !== null || counting}
        lit={running || started || counting}
        overTarget={overTarget}
        waking={waking}
      />

      <div className="mt-4 min-h-[3rem]">{children}</div>
    </section>
  )
}

/**
 * How full the track is, for either face.
 *
 * The lead-in is time passing too, and the track was the one thing on the
 * screen not saying so — a flat rule sitting under a numeral counting down
 * to nothing. Filling it makes the countdown read on the same instrument
 * the brew itself uses, at what is otherwise the deadest moment on the
 * screen. It fills rather than drains because the thing being waited for
 * is ahead: the bar arriving at full is the kettle being needed.
 */
function trackFill(
  elapsedMs: number,
  targetS: number | null,
  leadIn: number | null,
  leadInTotal: number,
): { fill: number; counting: boolean } {
  const progress = targetS === null ? 0 : Math.min(1, elapsedMs / 1000 / Math.max(1, targetS))
  const counting = leadIn !== null && leadInTotal > 0
  return { fill: counting ? 1 - leadIn / leadInTotal : progress, counting }
}

/**
 * The face with a scale connected: the weight, then the clock and the flow.
 *
 * Without a scale a brew is run against the clock, and the clock is the one
 * big numeral. With one, the number being chased during a pour is the
 * weight — "pour to 144 g" is the instruction, and the clock only says when
 * the next pour is due — and the flow is how that weight is arriving. The
 * first version of the scale put both in a card under the clock, the weight
 * at the size of a stage name and the flow at the size of a caption: two of
 * the three readings somebody pours by, a quarter of the size of the third.
 *
 * So the weight takes the numeral the clock has, and the clock and the flow
 * stand under it as a pair, each in its own half so neither moves when the
 * other gains a digit. Every one of them is in the display face and can be
 * read from where the kettle is.
 *
 * The flow is only live while the clock runs. Before the brew nothing is
 * flowing, and a rate flickering between 0.0 and 0.1 while beans are weighed
 * is noise; it stays in its place as a faint 0.0, the way the idle clock
 * does, so the face does not change shape when Start is pressed.
 *
 * Tare stays within reach above the weight, where it is wanted before the
 * brew and out of the way during it.
 */
function ScaleFace({
  grams,
  flow,
  battery,
  error,
  onTare,
  cupTaredAt = null,
  elapsedMs,
  targetS,
  overTarget,
  started,
  running,
  leadIn = null,
  leadInTotal = 0,
  poised = false,
  children,
}: {
  /** What the scale reads. Null until its first reading arrives. */
  grams: number | null
  flow: number | null
  battery: number | null
  error: string | null
  onTare: () => void
  /** When the scale last tared itself for the bean cup. */
  cupTaredAt?: number | null
  elapsedMs: number
  targetS: number | null
  overTarget: boolean
  started: boolean
  running: boolean
  leadIn?: number | null
  leadInTotal?: number
  poised?: boolean
  children: React.ReactNode
}) {
  const waking = useJustBecame(started, 460)
  const { fill, counting } = trackFill(elapsedMs, targetS, leadIn, leadInTotal)
  const weight = (grams ?? 0).toFixed(1)
  const cupTared = useRecently(cupTaredAt, 2500)
  const flowing = running && flow !== null

  return (
    // Named for the checks and for a screen reader alike: this is the region
    // the scale speaks in.
    <section aria-label="Scale" className="mt-4 text-center">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          {/* Connected, said the way everything says it: a green dot that
              breathes. This face only exists while the link is up, so the
              dot is never anything but green; what it adds is that the link
              is live right now, which a label cannot say. It is Tailwind's
              own `animate-ping`, the status dot from its documentation,
              slowed to a rate that does not compete with the numerals; the
              two stale packages that do the same would each have brought an
              icon set or a styling runtime along for one circle. Under
              Reduce Motion the ring runs once and is gone, leaving the dot. */}
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-75 [animation-duration:2.4s]" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-good" />
          </span>
          <span className="label">
            Scale<span className="sr-only"> connected</span>
          </span>
          {battery !== null && (
            <span className={`tnum text-micro ${battery <= 15 ? 'text-overrun' : 'text-faint'}`}>
              {battery}%
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {/* Nobody touched the phone, so the zero needs a reason beside the
              button that would have been touched. The tare's own beep says
              it happened; this says why. Polite, so a screen reader hears it
              without being cut off. */}
          <span role="status" aria-live="polite" className="text-caption text-muted">
            {cupTared && <span className="rise inline-block">Cup tared</span>}
          </span>
          <button
            type="button"
            onClick={onTare}
            className="press min-h-11 shrink-0 rounded-sm border border-hairline bg-surface px-4 text-small font-semibold text-ink shadow-xs"
          >
            Tare
          </button>
        </div>
      </div>

      <div
        className={`tnum mt-2 font-display leading-none tracking-tight ${grams === null ? 'text-faint' : 'text-ink'}`}
        // The clock's own size, eased down for a weight in four figures (a
        // brewer on the scale before the tare), which would not fit at it.
        style={{
          fontSize: weight.length > 5 ? 'clamp(3.25rem, 18vw, 4.5rem)' : 'clamp(3.75rem, 22vw, 5.5rem)',
        }}
      >
        {weight}
        <span className="text-title text-muted"> g</span>
      </div>

      <div className={`mt-5 grid grid-cols-2 items-baseline ${waking ? 'timer-wake' : ''}`}>
        <div
          // The same colours, and the same slow change between them, as the
          // clock wears when it has the face to itself.
          className={`tnum font-display text-hero leading-none tracking-tight transition-colors duration-(--duration-slow) ${
            overTarget
              ? 'text-overrun'
              : leadIn !== null || poised
                ? 'text-accent'
                : started
                  ? 'text-ink'
                  : 'text-faint'
          }`}
        >
          {leadIn !== null ? leadIn : formatElapsed(elapsedMs)}
        </div>
        <div
          className={`tnum font-display text-hero leading-none tracking-tight transition-colors duration-(--duration-slow) ${
            flowing ? 'text-ink' : 'text-faint'
          }`}
        >
          {(flowing ? flow : 0).toFixed(1)}
          <span className={`text-lead ${flowing ? 'text-muted' : ''}`}> g/s</span>
        </div>
      </div>

      <TimerTrack
        fill={fill}
        shown={targetS !== null || counting}
        lit={running || started || counting}
        overTarget={overTarget}
        waking={waking}
      />

      <div className="mt-4 min-h-[3rem]">{children}</div>
      {error && <p className="mt-1.5 text-center text-caption text-muted">{error}</p>}
    </section>
  )
}

/**
 * The face while the espresso machine pulls a shot.
 *
 * The scale's face and the clock's are built to be read from the kettle,
 * every figure at the size of a headline, and a shot has more figures than
 * a pour-over: the weight, the clock, the flow, the pump's pressure, the
 * water through. At those sizes they filled the screen and pushed the live
 * graph under Stop, where it could barely be seen. A shot is watched, not
 * poured by hand, and the graph is the best picture of it, so this face is
 * smaller: the weight against the yield the shot is stopping at, and the
 * rest in a row of four under it. The ratio and recipe lines the other
 * faces carry are left out; the yield is in the weight's line and marked on
 * the graph's side. Without a scale the clock takes the weight's place.
 *
 * Every figure keeps its own quarter, so none moves when another gains a
 * digit.
 */
function MachineShotFace({
  byWeight,
  stopAtMl,
  grams,
  flowG,
  yieldG,
  elapsedMs,
  bar,
  flowMl,
  volumeMl,
  running,
  overTarget,
}: {
  /** Finca is stopping the shot at the yield; otherwise the program's volume, or Stop, ends it. */
  byWeight: boolean
  /** The water the program stops at, when that is what ends the shot. */
  stopAtMl: number | null
  /** The scale's reading; null with no scale. */
  grams: number | null
  flowG: number | null
  yieldG: number
  elapsedMs: number
  bar: number
  flowMl: number
  volumeMl: number
  running: boolean
  overTarget: boolean
}) {
  const weighed = grams !== null
  const clockTone = overTarget ? 'text-overrun' : 'text-ink'
  return (
    <section aria-label="Shot in progress" className="mt-2 text-center">
      <div
        className={`tnum font-display leading-none tracking-tight transition-colors duration-(--duration-slow) ${
          weighed ? 'text-ink' : clockTone
        }`}
        style={{ fontSize: 'clamp(3rem, 15vw, 4rem)' }}
      >
        {weighed ? grams.toFixed(1) : formatElapsed(elapsedMs)}
        <span className="ml-2 text-lead tracking-normal text-muted">
          {weighed ? (byWeight ? `of ${round(yieldG, 1)} g` : 'g') : 's'}
        </span>
      </div>
      <div role="group" aria-label="Shot" className={`mt-3 grid gap-1 ${weighed ? 'grid-cols-4' : 'grid-cols-3'}`}>
        {weighed && <ShotFigure label="Time" value={formatElapsed(elapsedMs)} tone={clockTone} />}
        <ShotFigure
          label="Flow"
          value={(weighed ? (running ? (flowG ?? 0) : 0) : flowMl).toFixed(1)}
          unit={weighed ? 'g/s' : 'ml/s'}
        />
        <ShotFigure label="Pressure" value={bar.toFixed(1)} unit="bar" />
        <ShotFigure
          label="Water"
          value={volumeMl.toFixed(0)}
          unit={stopAtMl !== null ? `of ${stopAtMl} ml` : 'ml'}
        />
      </div>
    </section>
  )
}

function ShotFigure({ label, value, unit, tone = 'text-ink' }: { label: string; value: string; unit?: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-caption text-muted">{label}</div>
      <div className={`tnum mt-0.5 font-display text-title leading-none ${tone}`}>
        {value}
        {unit && <span className="text-caption text-muted"> {unit}</span>}
      </div>
    </div>
  )
}

/**
 * A hairline that fills to the target, then holds. With no target there is
 * nothing to fill toward, so only the rule is drawn. Drawn the same under
 * either face.
 */
function TimerTrack({
  fill,
  shown,
  lit,
  overTarget,
  waking,
}: {
  /** 0 to 1. */
  fill: number
  /** Whether there is anything to fill toward. */
  shown: boolean
  /** Full strength once something is counting; dimmed while idle. */
  lit: boolean
  overTarget: boolean
  waking: boolean
}) {
  return (
    <div
      className={`mx-auto mt-5 h-2 w-full max-w-[260px] overflow-hidden rounded-full bg-hairline ${
        waking ? 'track-draw' : ''
      }`}
    >
      {shown && (
        <div
          // Slid, not sized. The fill moves on every tick of the clock, ten
          // times a second for minutes at a time, and animating `width` made
          // the browser lay the page out again on each of them. A transform
          // is composited: the page is laid out once and the bar is just
          // redrawn. Slid rather than scaled, because a scaled pill squashes
          // its own rounded end into a sliver at the start of a brew; a
          // full-width bar sliding out from behind the track's clipped left
          // edge keeps its round leading end the whole way. The colour gets
          // the same slow change as the numeral above when the target is
          // crossed.
          className="h-full w-full rounded-full"
          style={{
            transform: `translateX(${(fill - 1) * 100}%)`,
            opacity: lit ? 1 : 0.4,
            backgroundColor: overTarget ? 'var(--overrun)' : 'var(--accent)',
            transition: `transform 150ms linear, background-color var(--duration-slow) var(--ease-in-out)`,
          }}
        />
      )}
    </div>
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
  swirlNote = null,
}: {
  ratio: number
  totalWater: number
  yieldMode: 'weight' | 'water'
  overTarget: boolean
  elapsedS: number
  targetS: number | null
  overrunLabel: string
  swirlNote?: SwirlNoteValue | null
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      {/*
        Labelled, because "1:16" set in the display face directly beneath a
        running clock reads as a time — it is the only figure on this screen
        that is not one. The label is the cheapest way to say so, and it is
        how every other value in the app is introduced anyway.
      */}
      <div className="flex flex-col items-center gap-1">
        <span className="label">Ratio</span>
        <div className="tnum font-display text-screen leading-none tracking-tight">
          1:{round(ratio, 1)}
        </div>
      </div>
      {swirlNote ? (
        <div className="text-sm text-muted">
          <SwirlNote note={swirlNote} />
        </div>
      ) : overTarget && targetS !== null ? (
        <div className="tnum text-sm text-overrun">
          {formatDelta(elapsedS - targetS)} {overrunLabel}
        </div>
      ) : (
        <div className="tnum text-sm text-muted">
          <Ticker value={totalWater} decimals={yieldMode === 'weight' ? 1 : 0} /> g{' '}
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
  swirlNote = null,
}: {
  stage: Stage | null
  nextStage: Stage | null
  elapsedS: number
  totalWater: number
  started: boolean
  overTarget: boolean
  targetS: number | null
  overrunLabel: string
  swirlNote?: SwirlNoteValue | null
}) {
  if (!started) {
    return (
      <div className="tnum text-sm text-muted">
        <Ticker value={totalWater} /> g water
        {targetS !== null && ` · ${formatClock(targetS)} target`}
      </div>
    )
  }

  const water = stage ? stageWaterG(stage, totalWater) : null
  // Only stages whose duration is itself the instruction get a countdown, and
  // only toward a stage that has a time to count toward.
  const countdownTo = stage?.countdown && !overTarget && nextStage?.atS !== null ? nextStage : null
  const countdown = countdownTo
    ? `${countdownTo.label} in ${Math.max(0, Math.ceil((countdownTo.atS ?? 0) - elapsedS))}s`
    : null

  return (
    /*
      Keyed on the stage, so the group is replaced — and therefore animated —
      exactly when the stage changes, and never when the countdown inside it
      ticks. `overTarget` is in the key on purpose: crossing the target is the
      other moment on this screen that already fires a cue, and it reads as
      part of the same system if it arrives the same way rather than getting
      an effect of its own.
    */
    <div
      key={`${stage?.id ?? 'ready'}:${overTarget}`}
      className="stage-in flex flex-col items-center gap-1.5"
    >
      <div className="font-display text-title leading-none tracking-tight">
        {stage?.label ?? 'Ready'}
        {water !== null && <span className="tnum text-muted"> · {water} g</span>}
      </div>
      {swirlNote ? (
        /*
          What the scale has to say about the swirl, in the place of what the
          hands were told to do, for the few seconds it says it: the step has
          either just been done or is being asked for again. Ahead of the
          overrun on purpose. The final swirl is often done with the clock
          already past the target, and "seen" is over in five seconds where
          the overrun has the rest of the brew. The countdown stays beside
          it, since a swirl in the bloom is done against it.
        */
        <div className="tnum max-w-xs text-balance text-center text-sm text-muted">
          <SwirlNote note={swirlNote} />
          {countdown && ` · ${countdown}`}
        </div>
      ) : overTarget && targetS !== null ? (
        <div className="tnum text-sm text-overrun">
          {formatDelta(elapsedS - targetS)} {overrunLabel}
        </div>
      ) : stage?.how ? (
        /*
          What the hands do, from a suggested recipe, in the place the target
          would be: the target is still on the clock face, and the step is
          the thing to act on now. It shares the line with the bloom's
          countdown rather than taking a line of its own, so a running brew
          still fits on one screen; at a phone's width the two can wrap, and
          balanced they wrap as two even lines.
        */
        <div className="tnum max-w-xs text-balance text-center text-sm text-muted">
          <span className="text-ink">{stage.how}</span>
          {countdown && ` · ${countdown}`}
        </div>
      ) : countdown ? (
        <div className="tnum text-sm text-muted">{countdown}</div>
      ) : targetS !== null ? (
        <div className="tnum text-sm text-muted">{formatClock(targetS)} target</div>
      ) : (
        <div className="tnum text-sm text-muted">Pour to the weights below</div>
      )}
    </div>
  )
}

/** How long "seen" stands under the stage after the scale recognises a swirl. */
const SWIRL_SEEN_FOR_S = 5

type SwirlNoteValue = { say: 'seen'; which: SwirlKind } | { say: 'nudge' }

/**
 * The swirl, as the scale has it: seen, with a tick, or asked for. A status,
 * so a screen reader says it when it appears; the cue that comes with each
 * (lib/cue.ts) is for everybody else, whose eyes are on the bed.
 */
function SwirlNote({ note }: { note: SwirlNoteValue }) {
  return (
    <span key={note.say} role="status" className="stage-in inline-flex items-center gap-1 align-bottom">
      {note.say === 'seen' ? (
        <>
          <IconCheck className="h-3.5 w-3.5 shrink-0 text-good" strokeWidth={2.4} />
          <span className="text-ink">{note.which === 'bloom' ? 'Bloom swirl' : 'Final swirl'}</span>
        </>
      ) : (
        <span className="font-medium text-accent">Give it a swirl</span>
      )}
    </span>
  )
}

/* -------------------------------------------------------------------------- */

function Controls({
  timer,
  leadIn,
  waitingForPour,
  startingShot = false,
  machineShot = false,
  onStopShot,
  onStart,
  onStopWaiting,
  onFinish,
  onOverview,
  work = false,
}: {
  /** Work mode: nothing is logged, so Stop only stops and Done clears the clock. */
  work?: boolean
  /** Opens the overview of the plan; absent when there is no plan to go over. */
  onOverview?: () => void
  timer: ReturnType<typeof useBrewSession>['timer']
  leadIn: { remaining: number | null; cancel: () => void }
  /** Start was pressed with a scale connected; the first pour starts the clock. */
  waitingForPour: boolean
  /** Start asked the espresso machine for a shot and the pump has not run yet. */
  startingShot?: boolean
  /** The brew on the clock is a shot the machine is pulling: there is no pausing a pump. */
  machineShot?: boolean
  /** Stops the machine's shot. */
  onStopShot?: () => void
  onStart: () => void
  /** Stops waiting for the pour — and starts the clock by hand, if asked to. */
  onStopWaiting: (startNow: boolean) => void
  onFinish: () => void
}) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const waking = useJustBecame(timer.started, 400)

  if (leadIn.remaining !== null) {
    return (
      <div className="mt-7">
        <Button full onClick={leadIn.cancel} className="py-3.5">
          Cancel
        </Button>
      </div>
    )
  }

  // Two ways out of waiting, because there are two reasons to want one: it
  // was pressed by mistake, or the scale is not going to see this pour (a
  // brewer that is not on it, or a scale that dropped the tare).
  if (waitingForPour && !timer.started) {
    return (
      <div className="mt-7 grid grid-cols-2 gap-3">
        <Button onClick={() => onStopWaiting(false)} className="py-3.5">
          Cancel
        </Button>
        <Button variant="primary" onClick={() => onStopWaiting(true)} className="py-3.5">
          Start now
        </Button>
      </div>
    )
  }

  if (!timer.started) {
    return (
      <div className="mt-6">
        <Button variant="primary" full onClick={onStart} disabled={startingShot} className="py-3.5">
          {startingShot ? 'Starting the shot…' : 'Start'}
        </Button>
        {/* Under Start, because it is for the moment before it; see the
            tile for why it is a tile. In Work mode it is on the coffee's
            card instead, so it is not here twice. */}
        {onOverview && !work && <OverviewTile onOpen={onOverview} />}
      </div>
    )
  }

  // A machine's shot has one way to end it, and no pausing: the pump either
  // runs or it does not, and the machine ending the shot by itself opens the
  // log the same way this does.
  if (timer.running && machineShot) {
    return (
      <div className={`mt-5 ${waking ? 'controls-in' : ''}`}>
        <Button
          variant="primary"
          full
          className="py-3.5"
          onClick={() => {
            onStopShot?.()
            timer.pause()
            if (!work) onFinish()
          }}
        >
          Stop
        </Button>
      </div>
    )
  }

  if (timer.running) {
    return (
      <div className={`mt-5 grid grid-cols-2 gap-3 ${waking ? 'controls-in' : ''}`}>
        <Button onClick={() => timer.pause()} className="py-3.5">
          Pause
        </Button>
        <Button
          variant="primary"
          className="py-3.5"
          onClick={() => {
            // Freeze the clock, then go straight into the log sheet. Closing
            // the sheet leaves the brew paused, so nothing is lost either way.
            timer.pause()
            if (!work) onFinish()
          }}
        >
          Stop
        </Button>
      </div>
    )
  }

  // Paused. Asking to discard swaps one block of buttons for another, and the
  // two are different heights — so they trade places on the same duration and
  // curve rather than one vanishing and the other appearing in its place.
  return (
    <div className="mt-5">
      {/* One row, the shape of Pause and Stop it replaces: the way back in,
          and the way out to the log. Finish and log used to stand full width
          above Resume and Discard, and that extra row put Resume under the
          tab bar in Safari with its toolbars showing. Discard is the quiet
          link under them, since it is the one nobody should hit by reaching. */}
      <Collapse open={!confirmingDiscard} animateOnMount={false}>
        {/* In Work mode Done already throws the brew away, so Discard would be a second Done. */}
        <div className="grid grid-cols-2 gap-3">
          <Button onClick={timer.resume} className="py-3.5">
            Resume
          </Button>
          <Button variant="primary" onClick={work ? timer.reset : onFinish} className="py-3.5">
            {work ? 'Done' : 'Finish and log'}
          </Button>
        </div>
        {!work && (
        <button
          type="button"
          onClick={() => setConfirmingDiscard(true)}
          className="press mx-auto mt-1 flex min-h-11 items-center px-3 text-caption font-medium text-muted"
        >
          Discard
        </button>
        )}
      </Collapse>

      <Collapse open={confirmingDiscard} animateOnMount={false}>
        <div className="rounded-sm border border-danger/35 p-3.5">
          <p className="text-sm leading-relaxed text-muted">
            Discard this brew? The timer and everything set up for it are lost.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Button onClick={() => setConfirmingDiscard(false)}>Keep brewing</Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmingDiscard(false)
                timer.reset()
              }}
            >
              Discard
            </Button>
          </div>
        </div>
      </Collapse>
    </div>
  )
}

/* -------------------------------------------------------------------------- */

function Recipe({
  work,
  doseG,
  ratio,
  tempC,
  grind,
  totalWater,
  iced,
  icePct,
  iceG,
  brewWater,
  staged,
  def,
  lastGrind,
  grinder,
  locked,
  scaleGrams,
  onPatch,
}: {
  /**
   * Work mode, where whether a brew is iced is the recipe's to say (the Iced
   * recipe is, the others are not) and the switch and its panel are not
   * shown, so nobody turns ice on under a hot recipe on a busy bar.
   */
  work: boolean
  doseG: number
  ratio: number
  tempC: number | null
  grind: string
  /** The whole recipe, ice included. */
  totalWater: number
  iced: boolean
  icePct: number
  iceG: number
  /** What actually goes through the grounds. */
  brewWater: number
  /** Whether there is a stage plan, and so a water bar to send them back to. */
  staged: boolean
  def: (typeof METHOD_LIST)[number]
  /** Grind from the most recent brew of this method, offered as a reminder. */
  lastGrind: LastGrind | null
  /** The grinder this brew is on, which decides the grind field's keyboard. */
  grinder: Grinder | null
  locked: boolean
  /** The scale's reading, when one is connected, to take the dose from. */
  scaleGrams: number | null
  onPatch: (patch: {
    doseG?: number
    ratio?: number
    tempC?: number | null
    grind?: string
    iced?: boolean
    icePct?: number
  }) => void
}) {
  const waterLabel = def.yieldMode === 'weight' ? 'Target yield' : 'Total water'
  const icePanel = useRef<HTMLDivElement>(null)
  const [dialIn, setDialIn] = useState(false)
  const grindId = useId()

  if (locked) {
    return (
      <section className="mt-8 rounded-lg bg-surface px-5 shadow-sm">
        <div>
          <Row label="Dose" value={`${round(doseG, 1)} g`} />
          <Row label="Ratio" value={`1:${round(ratio, 1)}`} />
          <Row
            label={waterLabel}
            value={`${totalWater.toFixed(def.yieldMode === 'weight' ? 1 : 0)} g`}
          />
          {iced && (
            <>
              <Row label={`Ice · ${round(icePct, 0)}%`} value={`${iceG} g`} />
              <Row label="Brew water" value={`${brewWater} g`} className="text-accent" />
            </>
          )}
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
    <section className="mt-8 space-y-4 rounded-lg bg-surface p-5 shadow-sm">
      <div className="grid grid-cols-2 gap-3">
        {/* The beans are weighed on the same scale the brew is, so the dose
            can be read off it rather than typed: one tap, opposite the label,
            in the same quiet accent as Dial-in. Only for a reading that could
            be a dose — nothing on the plate, or a cup lifted off after a
            tare, is not one. */}
        <Field
          label="Dose"
          trailing={
            scaleGrams !== null && scaleGrams >= 1 && scaleGrams <= 200 ? (
              <button
                type="button"
                onClick={() => onPatch({ doseG: round(scaleGrams, 1) })}
                className="press -mx-2 -my-3 px-2 py-3 font-medium text-accent"
              >
                Use {round(scaleGrams, 1)} g
              </button>
            ) : undefined
          }
        >
          <Stepper
            value={doseG}
            onChange={(doseG) => onPatch({ doseG })}
            step={def.doseStep}
            min={1}
            max={200}
            suffix="g"
          />
        </Field>
        <Field label="Ratio" trailing={<><Ticker value={totalWater} /> g</>}>
          <Stepper
            value={ratio}
            onChange={(ratio) => onPatch({ ratio })}
            step={def.ratioStep}
            min={1}
            max={30}
            prefix="1:"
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
        {/* Written out rather than wearing `Field`, and the id is the reason.
            `Field` associates its label with its control by wrapping it, and a
            <button> nested inside a <label> comes out of Chromium with an
            empty accessible name — present in the tree, announced as an
            unlabelled button, and unreachable by role and name. Tapping it was
            fine; hearing it was not. So the association is made explicitly and
            the button sits outside the label, beside it. */}
        <div className="min-w-0">
          <span className="mb-1.5 flex items-baseline justify-between gap-2">
            <label className="label" htmlFor={grindId}>
              Grind
            </label>
            <button
              type="button"
              onClick={() => setDialIn(true)}
              className="press -mx-2 -my-3 px-2 py-3 text-micro font-medium text-accent"
            >
              Dial-in
            </button>
          </span>
          <GrindInput
            id={grindId}
            grinder={grinder}
            value={grind}
            // Just the setting. The advice has its own note above the timer
            // now, and appending it here only truncated mid-phrase in a
            // half-width field.
            placeholder={lastGrind ? lastGrind.setting : def.grindHint}
            onValue={(grind) => onPatch({ grind })}
          />
        </div>
      </div>

      {/* Reference only here. Nothing has been tasted yet, so there is no
          question worth asking — the version that asks lives on the save
          screen, where there is a cup to answer about. */}
      <DialInReference open={dialIn} method={def.id} onClose={() => setDialIn(false)} />

      {def.supportsIce && !work && (
        <div className="border-t border-hairline pt-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label>Iced</Label>
              {/* Only while it is off. Once ice is on, the blue warning below
                  says the same thing and says it about numbers that have
                  already moved; keeping both leaves the switch explaining
                  itself twice, the quieter copy first. */}
              <Collapse open={!iced} animateOnMount={false}>
                <p className="mt-1 text-caption leading-relaxed text-muted">
                  Ice waits in the vessel and comes out of the water you pour.
                </p>
              </Collapse>
            </div>
            <Switch
              checked={iced}
              label="Brew onto ice"
              onChange={(next) => {
                onPatch({ iced: next })
                // The ice section is the last thing on the screen, so opening
                // it lands below the fold. Following it down is a consequence
                // of this press and of nothing else — coming back to the tab
                // with ice already on has to leave the page where it was.
                if (next) revealAfterOpening(icePanel)
              }}
            />
          </div>

          <Collapse open={iced} animateOnMount={false}>
            <div ref={icePanel} className="mt-4">
              {/* A warning rather than a footnote, and in the colour of the
                  thing it is warning about. Switching ice on silently
                  re-weighs every pour in the plan — the percentages hold, the
                  grams do not — and a figure that changed while the user was
                  looking somewhere else is the one they will trust without
                  checking. */}
              <div className="mb-4 rounded-sm bg-water-soft px-4 py-3 text-caption leading-relaxed text-water">
                <span className="font-medium">
                  {staged ? 'Check the water bar again.' : 'Check the water figures again.'}
                </span>{' '}
                {staged ? (
                  `The bloom and pours are now weighed against the ${brewWater} g you pour, not the ${totalWater} g recipe.`
                ) : (
                  <>
                    Water weight <span className="font-semibold">excluding</span> ice is{' '}
                    {brewWater} g, and not {totalWater} g.
                  </>
                )}
              </div>

              <Field label="Ice share of the water">
                <Stepper
                  value={icePct}
                  onChange={(icePct) => onPatch({ icePct: Math.round(icePct) })}
                  step={5}
                  min={MIN_ICE_PCT}
                  max={MAX_ICE_PCT}
                  decimals={0}
                  suffix="%"
                />
              </Field>

              {/* What the percentage actually means on the scale.
                  Two side-by-side panels put a wrapping label above one
                  figure and a single line above the other, so the numbers
                  never lined up. Stacked rows align them by construction and
                  give each label the full width it needs. */}
              <div className="mt-3 overflow-hidden rounded-sm bg-raised">
                <div className="flex items-baseline justify-between gap-3 bg-water-soft px-4 py-3">
                  <span className="label text-water">Ice in the vessel</span>
                  <span className="tnum shrink-0 text-lead text-water">{iceG} g</span>
                </div>
                <div className="flex items-baseline justify-between gap-3 bg-accent-soft px-4 py-3">
                  <span className="label text-accent">Water to pour</span>
                  <span className="tnum shrink-0 text-lead text-accent">{brewWater} g</span>
                </div>
              </div>
            </div>
          </Collapse>
        </div>
      )}
    </section>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * The optional pause between pressing Start and the clock running, so the
 * kettle can be in hand before the count begins.
 *
 * Counts down on wall-clock time for the same reason the timer does — a
 * backgrounded tab throttles intervals — and can be cancelled by pressing
 * again while it runs.
 */
function useLeadIn(delayS: number, onElapsed: () => void) {
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  const onElapsedRef = useRef(onElapsed)
  onElapsedRef.current = onElapsed

  useEffect(() => {
    if (endsAt === null) return
    let frame = 0
    const tick = () => {
      const left = endsAt - Date.now()
      if (left <= 0) {
        setEndsAt(null)
        setRemaining(null)
        onElapsedRef.current()
        return
      }
      const seconds = Math.ceil(left / 1000)
      setRemaining((prev) => {
        if (prev !== seconds) cueCount()
        return seconds
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [endsAt])

  const begin = () => {
    if (delayS <= 0) {
      onElapsedRef.current()
      return
    }
    setRemaining(delayS)
    setEndsAt(Date.now() + delayS * 1000)
  }

  const cancel = () => {
    setEndsAt(null)
    setRemaining(null)
  }

  return { remaining, begin, cancel }
}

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
