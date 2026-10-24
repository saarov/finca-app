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
import { cueStart, cueStop, cueTare, primeAudio } from './cue'
import { elapsedMsOf, type TimerState } from './useTimer'
import { CurveRecorder, type WeightCurve } from './scale/curve'
import { PUT_BACK_MS, StopWatcher } from './scale/autoStop'
import { iceSplit, targetWaterG } from './methods'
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
  /** Takes the scale's stop back, the time since counted as brewing. */
  keepBrewing: () => void
  /** Armed: tared, and waiting for water to start the clock. */
  waiting: boolean
  arm: () => void
  disarm: () => void
  /** The brew's weight curve so far. The save sheet keeps it with the brew. */
  curve: () => WeightCurve | null
  /** Steps recorded so far, for drawing live. Changes identity as it grows. */
  liveSteps: readonly (number | null)[]
}

const DEVICE_KEY = 'scale:device'
const AUTO_START_KEY = 'scale:autoStart'
const AUTO_STOP_KEY = 'scale:autoStop'
const CURVE_KEY = 'scale:curve'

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
  const putBack = useRef<{ untilAt: number; aboveG: number } | null>(null)

  const recorder = useRef(new CurveRecorder())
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
      recorder.current.load(kept.g)
      recordingFor.current = kept.startedAt
      awaitingTimer.current = true
      setLiveSteps(recorder.current.steps.slice())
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
    }
    if (startedAt !== null) recordingFor.current = startedAt
  }, [startedAt])

  /* ---------------------------------------------------------------------- */
  /* Readings                                                                */
  /* ---------------------------------------------------------------------- */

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

    // Stopped by the scale a moment ago, and the reading is back up where it
    // was: the dripper is back on, so it was a long swirl, not the end.
    const back = putBack.current
    if (back && state.status === 'paused') {
      if (now > back.untilAt) putBack.current = null
      else if (g >= back.aboveG) {
        putBack.current = null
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
        const steps = recorder.current.steps.slice()
        setLiveSteps(steps)
        writeJSON(CURVE_KEY, { startedAt: state.startedAt, g: steps } satisfies PersistedCurve)
        setFlow(null)
        timerState.current = { ...state, status: 'paused', pausedAt: verdict.at }
        putBack.current = { untilAt: now + PUT_BACK_MS, aboveG: verdict.plateauG - verdict.dropG / 2 }
        setAutoStopped({ at: verdict.at, plateauG: Math.round(verdict.plateauG * 10) / 10 })
        cueStop()
        return
      }
    }

    // Flow over a short trailing window, from the readings themselves rather
    // than from whatever the scale's own extra bytes might mean.
    const trail = recent.current
    trail.push({ at: now, grams: g })
    while (trail.length > 0 && now - trail[0].at > FLOW_WINDOW_MS) trail.shift()
    const oldest = trail[0]
    const span = (now - oldest.at) / 1000
    if (span >= 0.6) {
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
      writeJSON(CURVE_KEY, { startedAt: state.startedAt, g: recorder.current.steps.slice() } satisfies PersistedCurve)
    }
  }, [])

  /* ---------------------------------------------------------------------- */
  /* Connecting                                                              */
  /* ---------------------------------------------------------------------- */

  const dropped = useCallback(() => {
    link.current = null
    arming.current = null
    setWaiting(false)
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
      keepBrewing,
      waiting,
      arm,
      disarm,
      curve,
      liveSteps,
    }),
    [status, device, grams, flow, battery, error, connect, choose, disconnect, forget, tare, autoStart, setAutoStart, autoStop, setAutoStop, autoStopped, keepBrewing, waiting, arm, disarm, curve, liveSteps],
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
