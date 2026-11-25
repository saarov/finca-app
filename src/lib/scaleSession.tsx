import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { interruptedTimer, useBrewSession } from './brewSession'
import { nativeApp } from './native'
import { cueStart, cueStop, cueSwirl, cueTare, primeAudio } from './cue'
import { elapsedMsOf, type TimerState } from './useTimer'
import { CurveRecorder, type WeightCurve } from './scale/curve'
import { PUT_BACK_MS, StopWatcher } from './scale/autoStop'
import { CupWatcher } from './scale/cupWatch'
import { asSwirls } from './scale/curve'
import { SwirlWatcher, swirlKind, swirlWindows, type Swirl, type SwirlKind, type SwirlWindows } from './scale/swirl'
import { iceSplit, stageWaterG, targetWaterG } from './methods'
import type { ScaleReading } from './scale/reading'
import type { ScaleDevice, ScaleLink } from './scale/link'
import type { ScaleModel } from './scale/models'

/**
 * The scale, for the whole app.
 *
 * Lives above the router, inside the brew session, for the same reason the
 * session does: walking over to the Beans tab mid-pour must not drop the
 * connection, and the curve of a brew has to keep recording whichever tab is
 * showing. It needs the session's timer — the curve is drawn against brew
 * time, and the first pour can start the clock — which is why it sits inside
 * that provider rather than beside it.
 *
 * The Bluetooth code itself (`scale/link.ts`, and the Capacitor plugin it
 * brings) is imported on first use. Most people opening the Brew tab have no
 * scale, and none of them should download one.
 */

export type ScaleStatus =
  /** No Bluetooth to be had here — Safari, Firefox, the LAN dev address. */
  | 'unavailable'
  | 'off'
  | 'connecting'
  | 'on'

interface ScaleValue {
  status: ScaleStatus
  /** The scale connected now, or the one remembered from last time. */
  device: ScaleDevice | null
  /** The live reading, to a tenth of a gram. Null while not connected. */
  grams: number | null
  /** Grams a second over the last second or so, while a brew is running. */
  flow: number | null
  battery: number | null
  /** What went wrong the last time something was asked of it, in words. */
  error: string | null
  /** Connects: to the remembered scale in the app, through the picker otherwise. */
  connect: () => void
  /** Always the picker, for the model named — a first scale, or a different one. */
  choose: (model: ScaleModel) => void
  /** Disconnects and stays disconnected until asked again. */
  disconnect: () => void
  /** Disconnects and forgets the scale, so nothing reconnects to it. */
  forget: () => void
  tare: () => Promise<boolean>
  /** Whether Start should wait for the first pour rather than count in. */
  autoStart: boolean
  setAutoStart: (on: boolean) => void
  /**
   * Whether a pour-over stops itself when the dripper is lifted off the
   * server (scale/autoStop.ts).
   */
  autoStop: boolean
  setAutoStop: (on: boolean) => void
  /**
   * The brew the scale stopped, while it is still the one on the tab: when,
   * and the weight it had settled at before the dripper came off, which is
   * what went through (the live reading, after, is the server without it).
   */
  autoStopped: { at: number; plateauG: number } | null
  /**
   * The bean cup (scale/cupWatch.ts): what it weighs, once it has been
   * weighed in Settings, and whether the scale tares itself when it goes on.
   */
  cup: BeanCup | null
  /** Remembers the cup at this weight, tared for from now on; null forgets it. */
  setCup: (grams: number | null) => void
  setCupTare: (on: boolean) => void
  /** When the scale last tared for the cup by itself, for the Brew tab to say so. */
  cupTaredAt: number | null
  /** Takes the scale's stop back, the time since counted as brewing. */
  keepBrewing: () => void
  /** Armed: tared, and waiting for water to start the clock. */
  waiting: boolean
  arm: () => void
  disarm: () => void
  /**
   * The swirls of this brew that are over (scale/swirl.ts), in brew time, for
   * the graph to mark. Pour-over only, and only the bloom's and the final one.
   */
  swirls: readonly Swirl[]
  /**
   * The swirl the scale has most lately recognised, from the moment it is
   * sure, which is while the brewer is still moving: which one, and when in
   * seconds of brew time. What the Brew tab says "seen" from.
   */
  swirlSeen: { kind: SwirlKind; s: number } | null
  /** The brew's weight curve so far. The save sheet keeps it with the brew. */
  curve: () => WeightCurve | null
  /** Steps recorded so far, for drawing live. Changes identity as it grows. */
  liveSteps: readonly (number | null)[]
  /**
   * Every weight reading as it arrives, for whatever needs them faster than a
   * render: the espresso machine's stop-by-weight (lib/machineSession.tsx).
   * Returns the way to stop listening.
   */
  listen: (listener: (at: number, grams: number) => void) => () => void
}

const DEVICE_KEY = 'scale:device'
const AUTO_START_KEY = 'scale:autoStart'
const AUTO_STOP_KEY = 'scale:autoStop'
const CURVE_KEY = 'scale:curve'
const CUP_KEY = 'scale:cup'

/**
 * The cup the beans are weighed in. On this phone, like the scale it is
 * weighed on: it is about the kitchen, not the account.
 */
export interface BeanCup {
  grams: number
  /** Whether the scale tares itself when the cup goes on. */
  tare: boolean
}

/**
 * What counts as the first pour: this much on the scale, twice running.
 *
 * A gram, because a kettle's first splash is several and a fingertip resting
 * on the edge of the platform is less. Twice, because one reading over the
 * line is as likely to be the counter being knocked as water. The clock is
 * then back-dated to the first of the two, so waiting to be sure costs the
 * brew nothing.
 */
const POUR_THRESHOLD_G = 1
const POUR_CONFIRMATIONS = 2
/** Within this of zero, a tare has taken. */
const ZEROED_G = 0.5
/**
 * How long after a tare is sent a zero reading still counts as the tare
 * taking, and earns the cue. The Dot reports ten times a second and zeroes
 * within a few of them; past this, a zero is somebody lifting the brewer off,
 * not the tare, and stays quiet.
 */
const TARE_CONFIRM_MS = 3000
/** The window flow is measured over. */
const FLOW_WINDOW_MS = 1200
/**
 * This long after a swirl's last turn the reading is still coming to rest,
 * and what looks like flow is the brewer settling.
 */
const SWIRL_REST_MS = 600

/**
 * Whether there is any Bluetooth to reach for. The iOS app always has it;
 * a browser has it when it has Web Bluetooth, which in practice means Chrome
 * on Android or a desktop, over HTTPS or on localhost.
 */
function bluetoothHere(): boolean {
  return nativeApp() || (typeof navigator !== 'undefined' && 'bluetooth' in navigator)
}

const loadLink = () => import('./scale/link')

/**
 * On the way out: the weight curve of the brew that was running. Which scale
 * this phone pairs with stays; that is about the phone, not the person.
 */
export function forgetScaleCurve(): void {
  writeJSON(CURVE_KEY, null)
}

function readJSON<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode, or full. The live connection does not depend on it.
  }
}

/** The curve in storage, tied to the run it belongs to by its start time. */
interface PersistedCurve {
  startedAt: number
  g: (number | null)[]
  swirls?: Swirl[]
}

const ScaleContext = createContext<ScaleValue | null>(null)

export function ScaleSessionProvider({ children }: { children: ReactNode }) {
  const { timer, setup } = useBrewSession()
  const available = useMemo(bluetoothHere, [])

  const [status, setStatus] = useState<ScaleStatus>(available ? 'off' : 'unavailable')
  const [device, setDevice] = useState<ScaleDevice | null>(() => readJSON<ScaleDevice>(DEVICE_KEY))
  const [grams, setGrams] = useState<number | null>(null)
  const [flow, setFlow] = useState<number | null>(null)
  const [battery, setBattery] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [liveSteps, setLiveSteps] = useState<readonly (number | null)[]>([])
  const [autoStart, setAutoStartState] = useState<boolean>(
    () => readJSON<boolean>(AUTO_START_KEY) ?? true,
  )
  const [autoStop, setAutoStopState] = useState<boolean>(() => readJSON<boolean>(AUTO_STOP_KEY) ?? true)
  const [autoStopped, setAutoStopped] = useState<{ at: number; plateauG: number } | null>(null)
  const [swirls, setSwirls] = useState<readonly Swirl[]>([])
  const [swirlSeen, setSwirlSeen] = useState<{ kind: SwirlKind; s: number } | null>(null)
  const [cup, setCupState] = useState<BeanCup | null>(() => {
    const kept = readJSON<BeanCup>(CUP_KEY)
    return kept && typeof kept.grams === 'number' ? kept : null
  })
  const [cupTaredAt, setCupTaredAt] = useState<number | null>(null)

  const link = useRef<ScaleLink | null>(null)
  // Set when somebody disconnects on purpose, so coming back to the app does
  // not reconnect behind their back. Cleared by the next connect.
  const stayOff = useRef(false)
  const busy = useRef(false)

  // The timer as of the last render, for the reading handler, which runs
  // outside React and must not close over a stale one.
  const timerState = useRef<TimerState>(timer.state)
  timerState.current = timer.state
  const startTimer = useRef(timer.start)
  startTimer.current = timer.start
  const pauseTimer = useRef(timer.pause)
  pauseTimer.current = timer.pause
  const unpauseTimer = useRef(timer.unpause)
  unpauseTimer.current = timer.unpause

  // What the stop detector needs from the brew, as of the last render: only a
  // pour-over is watched, and against the water its pours add up to (the ice
  // is not poured, so it is not on the scale until it is).
  const stopFor = useRef<number | null>(null)
  stopFor.current =
    autoStop && setup.method === 'pourover'
      ? iceSplit(targetWaterG(setup.doseG, setup.ratio), setup.iced, setup.icePct).brewWaterG
      : null
  const watcher = useRef(new StopWatcher())
  // After a stop, until PUT_BACK_MS: the level that means the dripper is
  // back on, which takes the stop back.
  const putBack = useRef<{ untilAt: number; aboveG: number; stoppedAt: number } | null>(null)

  // What the swirl detector needs from the brew: a pour-over again, and the
  // weights between which each of the two swirls happens. Read off the plan
  // when there is one (the bloom's is before the second pour is half in),
  // off the brew water when there is not. Unlike the stop there is no switch:
  // seeing a swirl stops nothing and changes nothing but the line it was on.
  const pourover = setup.method === 'pourover'
  const brewWaterG = iceSplit(targetWaterG(setup.doseG, setup.ratio), setup.iced, setup.icePct).brewWaterG
  const swirlFor = useRef<SwirlWindows | null>(null)
  swirlFor.current = useMemo(() => {
    if (!pourover || brewWaterG <= 0) return null
    const levels = setup.useStages
      ? setup.stages.map((stage) => stageWaterG(stage, brewWaterG)).filter((g): g is number => g !== null)
      : []
    return swirlWindows(levels, brewWaterG)
  }, [pourover, brewWaterG, setup.useStages, setup.stages])
  const swirlWatcher = useRef(new SwirlWatcher())

  // The cup's weight while the scale should tare for it, as of the last
  // render; null with no cup, or the switch off.
  const cupFor = useRef<number | null>(null)
  cupFor.current = cup?.tare ? cup.grams : null
  const cupWatcher = useRef(new CupWatcher())
  // The tare, as of the last render, for the reading handler to send.
  const tareRef = useRef<() => Promise<boolean>>(async () => false)
  // The swirl under way, once it has been recognised, so that the kind it was
  // given then is the kind it is filed under when it ends.
  const swirlNow = useRef<SwirlKind | null>(null)

  const recorder = useRef(new CurveRecorder())
  const listeners = useRef(new Set<(at: number, grams: number) => void>())
  const recordingFor = useRef<number | null>(null)
  const lastPersist = useRef(0)
  const lastLiveUpdate = useRef(0)
  const recent = useRef<{ at: number; grams: number }[]>([])

  // 'taring' → 'zeroing' (tare sent, waiting to read zero) → 'ready' (any
  // pour now starts the clock). A ref, because readings arrive faster than
  // React should hear about them.
  const arming = useRef<{ phase: 'taring' | 'zeroing' | 'ready'; firstAt: number | null; count: number } | null>(null)

  // A tare that has been sent and not yet seen to take, as the moment past
  // which it no longer counts (TARE_CONFIRM_MS).
  const tareUntil = useRef<number | null>(null)

  /* ---------------------------------------------------------------------- */
  /* The curve follows the timer                                             */
  /* ---------------------------------------------------------------------- */

  // A brew restored after a reload gets its curve back, as long as the curve
  // in storage is from the same run. Anything else in there is a previous
  // brew's and is dropped.
  //
  // The run is read from the stored session, not from the timer. This used
  // to compare against the live timer, and never matched: the session puts
  // an interrupted timer back in an effect of its own, which runs after this
  // one, so on the first mount the timer is still idle and every reload
  // threw the curve away. `awaitingTimer` covers the same moment for the
  // effect below, which would otherwise see that idle timer as a reset.
  const awaitingTimer = useRef(false)
  useEffect(() => {
    const kept = readJSON<PersistedCurve>(CURVE_KEY)
    const interrupted = interruptedTimer()
    if (kept && interrupted && kept.startedAt === interrupted.startedAt) {
      recorder.current.load(kept.g, asSwirls(kept.swirls))
      recordingFor.current = kept.startedAt
      awaitingTimer.current = true
      setLiveSteps(recorder.current.steps.slice())
      setSwirls(recorder.current.swirls)
    } else if (kept) {
      writeJSON(CURVE_KEY, null)
    }
  }, [])

  const startedAt = timer.state.status === 'idle' ? null : timer.state.startedAt
  useEffect(() => {
    if (startedAt === null && awaitingTimer.current) return
    awaitingTimer.current = false
    // Reset or discarded: the curve goes with it. A different start time
    // means a new run, and the old curve is not part of it.
    if (startedAt === null || (recordingFor.current !== null && recordingFor.current !== startedAt)) {
      recorder.current.reset()
      recordingFor.current = null
      setLiveSteps([])
      setFlow(null)
      writeJSON(CURVE_KEY, null)
      watcher.current.reset()
      putBack.current = null
      setAutoStopped(null)
      swirlWatcher.current.reset()
      swirlNow.current = null
      setSwirls([])
      setSwirlSeen(null)
    }
    if (startedAt !== null) recordingFor.current = startedAt
  }, [startedAt])

  /* ---------------------------------------------------------------------- */
  /* Readings                                                                */
  /* ---------------------------------------------------------------------- */

  // The curve and its swirls into storage, tied to the run they belong to.
  const persistCurve = useCallback((runStartedAt: number) => {
    const marked = recorder.current.swirls
    writeJSON(CURVE_KEY, {
      startedAt: runStartedAt,
      g: recorder.current.steps.slice(),
      ...(marked.length > 0 ? { swirls: marked.slice() } : {}),
    } satisfies PersistedCurve)
  }, [])

  const onReading = useCallback((reading: ScaleReading) => {
    if (reading.kind === 'battery') {
      setBattery(reading.percent)
      return
    }

    const now = Date.now()
    const g = reading.grams
    // Same tenth, same state: React skips the render, so a scale sitting
    // still costs nothing however often it reports.
    setGrams(g)
    for (const listener of listeners.current) listener(now, g)

    if (tareUntil.current !== null) {
      if (now > tareUntil.current) {
        tareUntil.current = null
      } else if (Math.abs(g) < ZEROED_G) {
        tareUntil.current = null
        cueTare()
      }
    }

    const arm = arming.current
    if (arm?.phase === 'zeroing' && Math.abs(g) < ZEROED_G) {
      arm.phase = 'ready'
    } else if (arm?.phase === 'ready') {
      if (g >= POUR_THRESHOLD_G) {
        arm.firstAt ??= now
        arm.count += 1
        if (arm.count >= POUR_CONFIRMATIONS) {
          const at = arm.firstAt
          arming.current = null
          setWaiting(false)
          startTimer.current(at)
          cueStart()
          // The timer state ref is not updated until the next render, and
          // this reading belongs to the brew; record it against the new run.
          timerState.current = { status: 'running', startedAt: at, pausedTotal: 0 }
          recordingFor.current = at
        }
      } else {
        arm.firstAt = null
        arm.count = 0
      }
    }

    const state = timerState.current

    // The bean cup, only while nothing else has a claim on the scale: no
    // brew on the clock, and Start not waiting for the water (it tares by
    // itself). Anything else and the watching starts over when it is free.
    const cupG = cupFor.current
    if (cupG !== null && state.status === 'idle' && !arming.current) {
      if (cupWatcher.current.feed(now, g, cupG)) {
        void tareRef.current().then((ok) => {
          if (ok) setCupTaredAt(Date.now())
        })
      }
    } else {
      cupWatcher.current.reset()
    }

    // Stopped by the scale a moment ago, and the reading is back up where it
    // was: the dripper is back on, so it was a long swirl, not the end.
    const back = putBack.current
    if (back && state.status === 'paused') {
      if (now > back.untilAt) putBack.current = null
      else if (g >= back.aboveG) {
        putBack.current = null
        // Off the scale for long enough to be taken for the end, and back:
        // that was the final swirl, done in the hand. The stop's own cue has
        // sounded and the brew carrying on says the rest, so it is noted and
        // marked without a second sound. The time off the scale counts as
        // brewing once the stop is taken back, so the swirl runs from the
        // stop to now on that clock.
        if (swirlFor.current) {
          const from = back.stoppedAt - state.startedAt - state.pausedTotal
          const to = now - state.startedAt - state.pausedTotal
          recorder.current.swirl(from, to, 'final')
          setSwirls(recorder.current.swirls)
          setSwirlSeen({ kind: 'final', s: to / 1000 })
          persistCurve(state.startedAt)
        }
        keepBrewingRef.current()
        return
      }
    }

    if (state.status !== 'running') return

    recorder.current.record(elapsedMsOf(state, now), g)

    const water = stopFor.current
    if (water !== null) {
      const verdict = watcher.current.feed(now, g, water)
      if (verdict.kind === 'stop') {
        pauseTimer.current(verdict.at)
        // The few seconds of making sure are the dripper off, not the brew.
        recorder.current.trimTo(elapsedMsOf(state, verdict.at))
        setLiveSteps(recorder.current.steps.slice())
        setSwirls(recorder.current.swirls)
        persistCurve(state.startedAt)
        setFlow(null)
        timerState.current = { ...state, status: 'paused', pausedAt: verdict.at }
        putBack.current = {
          untilAt: now + PUT_BACK_MS,
          aboveG: verdict.plateauG - verdict.dropG / 2,
          stoppedAt: verdict.at,
        }
        setAutoStopped({ at: verdict.at, plateauG: Math.round(verdict.plateauG * 10) / 10 })
        cueStop()
        return
      }
    }

    // A swirl, if this is a pour-over and it is one of the two looked for.
    // Recognised while it is still going, which is when the phone says so;
    // over a second and a half after the last of it, which is when the line
    // it left on the curve is drawn straight and the graph gets its mark.
    let swirling = false
    const windows = swirlFor.current
    if (windows) {
      const seen = swirlWatcher.current.feed(now, g)
      if (seen.kind === 'swirling') {
        if (seen.fresh) {
          swirlNow.current = swirlKind(seen.levelG, windows)
          if (swirlNow.current) {
            setSwirlSeen({ kind: swirlNow.current, s: elapsedMsOf(state, now) / 1000 })
            cueSwirl()
          }
        }
        swirling = swirlNow.current !== null && now - seen.lastTurnAt <= SWIRL_REST_MS
      } else if (seen.kind === 'swirl') {
        const kind = seen.told ? swirlNow.current : swirlKind(seen.levelG, windows)
        swirlNow.current = null
        if (kind) {
          recorder.current.swirl(elapsedMsOf(state, seen.startAt), elapsedMsOf(state, seen.endAt), kind)
          setSwirls(recorder.current.swirls)
          setLiveSteps(recorder.current.steps.slice())
          persistCurve(state.startedAt)
          if (!seen.told) {
            // A lift is only known for a swirl once the brewer is back.
            setSwirlSeen({ kind, s: elapsedMsOf(state, now) / 1000 })
            cueSwirl()
          }
          // The readings the flow was being worked out from are the swirl's.
          recent.current = []
        }
      }
    }

    // Flow over a short trailing window, from the readings themselves rather
    // than from whatever the scale's own extra bytes might mean. Not through
    // a swirl: the weight being thrown about is not water arriving, and the
    // figure beside the clock would flick to ten grams a second and back.
    const trail = recent.current
    trail.push({ at: now, grams: g })
    while (trail.length > 0 && now - trail[0].at > FLOW_WINDOW_MS) trail.shift()
    const oldest = trail[0]
    const span = (now - oldest.at) / 1000
    if (swirling) {
      setFlow(0)
    } else if (span >= 0.6) {
      const rate = (g - oldest.grams) / span
      setFlow(Math.max(0, Math.round(rate * 10) / 10))
    }

    // The drawn line a few times a second, not at the scale's rate; storage
    // every couple of seconds, so a reload loses at most that much.
    if (now - lastLiveUpdate.current > 250) {
      lastLiveUpdate.current = now
      setLiveSteps(recorder.current.steps.slice())
    }
    if (now - lastPersist.current > 2000) {
      lastPersist.current = now
      persistCurve(state.startedAt)
    }
  }, [persistCurve])

  /* ---------------------------------------------------------------------- */
  /* Connecting                                                              */
  /* ---------------------------------------------------------------------- */

  const dropped = useCallback(() => {
    link.current = null
    arming.current = null
    setWaiting(false)
    cupWatcher.current.reset()
    setStatus('off')
    setGrams(null)
    setFlow(null)
    setBattery(null)
    setError('The scale disconnected.')
  }, [])

  const open = useCallback(
    async (mode: 'remembered' | ScaleModel, quiet = false) => {
      if (busy.current || link.current) return
      busy.current = true
      stayOff.current = false
      setError(null)
      try {
        // Nothing slow may come before the chooser on the web: Chrome only
        // opens it inside the tap that asked. The module is usually loaded by
        // the time the finger lifts (see `prefetch`).
        const mod = await loadLink()
        // Said before the picker, not after it. For most scales the picker is
        // on screen at once and covers this, but a scale that goes by several
        // names is listened for first in the app (`requestByName`), and those
        // seconds would otherwise pass with a button that seems not to have
        // been pressed.
        setStatus('connecting')
        const target = mode === 'remembered' ? device : await mod.chooseScale(mode)
        if (!target) {
          setStatus('off')
          return
        }
        const opened = await mod.openScale(target, { onReading, onDrop: dropped }, {
          remembered: mode === 'remembered',
        })
        link.current = opened
        setDevice(target)
        writeJSON(DEVICE_KEY, target)
        setStatus('on')
      } catch (e: unknown) {
        setStatus('off')
        const mod = await loadLink().catch(() => null)
        if (mod && e instanceof mod.ScaleCancelled) return
        console.warn('scale:', e)
        if (quiet) return
        setError(
          mod && e instanceof mod.UnknownScale
            ? 'That scale isn’t one Finca can read yet. It knows the Timemore Black Mirror Dot and the Acaia Lunar and Pearl.'
            : 'Couldn’t reach the scale. Check it’s on and close by, then try again.',
        )
      } finally {
        busy.current = false
      }
    },
    [device, onReading, dropped],
  )

  const connect = useCallback(() => {
    // Only the app can find a scale again by its id; a browser has to be
    // shown the chooser each time.
    // A scale remembered from before there was a second model is a Dot.
    void open(nativeApp() && device ? 'remembered' : (device?.model ?? 'dot'))
  }, [open, device])

  const choose = useCallback((model: ScaleModel) => void open(model), [open])

  const disconnect = useCallback(() => {
    stayOff.current = true
    const current = link.current
    link.current = null
    arming.current = null
    setWaiting(false)
    cupWatcher.current.reset()
    setStatus(available ? 'off' : 'unavailable')
    setGrams(null)
    setFlow(null)
    setBattery(null)
    setError(null)
    void current?.close()
  }, [available])

  const forget = useCallback(() => {
    disconnect()
    setDevice(null)
    writeJSON(DEVICE_KEY, null)
  }, [disconnect])

  // In the app, the scale from last time reconnects on its own: at launch,
  // and whenever the app comes back to the front without it. Quietly — a
  // scale left in a cupboard is not an error worth a sentence every launch.
  useEffect(() => {
    if (!nativeApp() || !device) return
    const attempt = () => {
      if (!document.hidden && !link.current && !stayOff.current) void open('remembered', true)
    }
    attempt()
    document.addEventListener('visibilitychange', attempt)
    return () => document.removeEventListener('visibilitychange', attempt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.id])

  /* ---------------------------------------------------------------------- */
  /* Taring and the first pour                                               */
  /* ---------------------------------------------------------------------- */

  const tare = useCallback(async () => {
    const current = link.current
    if (!current) return false
    // Still inside the tap, so iOS lets the confirming beep sound when the
    // zero arrives a moment later. Start primes it too; the Tare button is
    // the other way in.
    primeAudio()
    // Before the send, not after: the zero can arrive before the promise
    // settles, and the cup watcher must take it for the tare.
    cupWatcher.current.tared(Date.now())
    try {
      await current.tare()
      tareUntil.current = Date.now() + TARE_CONFIRM_MS
      return true
    } catch (e: unknown) {
      console.warn('scale tare:', e)
      setError('The scale didn’t take the tare. Try once more.')
      return false
    }
  }, [])

  tareRef.current = tare

  const arm = useCallback(() => {
    if (!link.current) return
    arming.current = { phase: 'taring', firstAt: null, count: 0 }
    setWaiting(true)
    void tare().then((ok) => {
      if (!arming.current) return
      if (ok) {
        arming.current.phase = 'zeroing'
      } else {
        arming.current = null
        setWaiting(false)
      }
    })
  }, [tare])

  const disarm = useCallback(() => {
    arming.current = null
    setWaiting(false)
  }, [])

  const setAutoStart = useCallback((on: boolean) => {
    writeJSON(AUTO_START_KEY, on)
    setAutoStartState(on)
  }, [])

  const setAutoStop = useCallback((on: boolean) => {
    writeJSON(AUTO_STOP_KEY, on)
    setAutoStopState(on)
  }, [])

  const setCup = useCallback((grams: number | null) => {
    const next = grams === null ? null : { grams: Math.round(grams * 10) / 10, tare: true }
    writeJSON(CUP_KEY, next)
    setCupState(next)
    cupWatcher.current.reset()
  }, [])

  const setCupTare = useCallback((on: boolean) => {
    setCupState((current) => {
      if (!current) return current
      const next = { ...current, tare: on }
      writeJSON(CUP_KEY, next)
      return next
    })
    cupWatcher.current.reset()
  }, [])

  // Taken back: by the dripper going back on, or by "Keep brewing". The brew
  // carries on as if never stopped, and is watched again from scratch, so the
  // dripper coming off for real later still stops it.
  const keepBrewing = useCallback(() => {
    putBack.current = null
    watcher.current.reset()
    setAutoStopped(null)
    unpauseTimer.current()
  }, [])
  const keepBrewingRef = useRef(keepBrewing)
  keepBrewingRef.current = keepBrewing

  // Resumed by hand after the scale stopped it: that was somebody's own
  // answer, so the stop is no longer the scale's to report or take back.
  const running = timer.state.status === 'running'
  useEffect(() => {
    if (!running) return
    putBack.current = null
    setAutoStopped(null)
  }, [running])

  const curve = useCallback(() => recorder.current.curve(), [])
  const listen = useCallback((listener: (at: number, grams: number) => void) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])

  const value = useMemo<ScaleValue>(
    () => ({
      status,
      device,
      grams,
      flow,
      battery,
      error,
      connect,
      choose,
      disconnect,
      forget,
      tare,
      autoStart,
      setAutoStart,
      autoStop,
      setAutoStop,
      autoStopped,
      cup,
      setCup,
      setCupTare,
      cupTaredAt,
      keepBrewing,
      waiting,
      arm,
      disarm,
      swirls,
      swirlSeen,
      curve,
      liveSteps,
      listen,
    }),
    [status, device, grams, flow, battery, error, connect, choose, disconnect, forget, tare, autoStart, setAutoStart, autoStop, setAutoStop, autoStopped, cup, setCup, setCupTare, cupTaredAt, keepBrewing, waiting, arm, disarm, swirls, swirlSeen, curve, liveSteps, listen],
  )

  return <ScaleContext.Provider value={value}>{children}</ScaleContext.Provider>
}

export function useScale(): ScaleValue {
  const value = useContext(ScaleContext)
  if (!value) throw new Error('useScale must be used inside ScaleSessionProvider')
  return value
}

/**
 * Starts fetching the Bluetooth module, for a control to call on pointerdown.
 * By the time the tap completes it is usually here, which matters on the web:
 * the chooser has to open while the tap still counts as the reason for it.
 */
export function prefetchScale(): void {
  void loadLink()
}
