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
import { useBrewSession } from './brewSession'
import { useScale } from './scaleSession'
import { hasNative } from './native'
import { cueStart, cueStop } from './cue'
import { elapsedMsOf, type TimerState } from './useTimer'
import { targetWaterG } from './methods'
import { CURVE_STEP_S, type MachineTrace } from './scale/curve'
import { DEFAULT_LAG_S, WeightStopper, learnLag } from './machine/byWeight'
import {
  normaliseHost,
  programOf,
  type MachineInfo,
  type MachineReading,
  type Program,
  type ProgramDoses,
} from './machine/you'
import type { MachineDevice, MachineLink } from './machine/link'

/**
 * The espresso machine, for the whole app: a Sanremo YOU on the local
 * network, reached through the iOS app's own plugin.
 *
 * Above the router, inside the scale session, for the reasons the scale is
 * there: a shot keeps being recorded whichever tab is showing, and stopping
 * one by weight needs the scale's readings as they arrive. It is only ever
 * anything in the iOS app. A browser cannot reach a machine that speaks
 * plain http on the local network from an HTTPS page (see
 * `ios/App/App/MachinePlugin.swift`), so everywhere else this provider is
 * inert and Settings says why.
 *
 * What it does with the machine:
 *
 * - **Keeps the socket open while it matters**: in the app, in front, with a
 *   machine remembered, and with espresso on the Brew tab or a shot on the
 *   clock. The module serves one socket at a time, so holding it any longer
 *   would keep Sanremo's own page, or another app, off the machine for
 *   nothing. Hidden, it is closed, the way the notices socket is.
 * - **The clock follows the pump.** When the machine reports a program
 *   running and the Brew tab is idle (or waiting for the scale to see a pour,
 *   or Start was just pressed here), the timer starts, dated to that message.
 *   When the program ends, the timer stops at that message and the Brew tab
 *   opens the log, as it does for the scale's own stop. A shot pulled from
 *   the machine's buttons is followed exactly as one started here.
 * - **Starts the shot** from the Brew tab's Start, with the scale tared
 *   first; and stops it, from Stop or by weight (`machine/byWeight.ts`).
 * - **Records the shot**: pressure and the machine's flow, at the scale
 *   curve's step and from the same start, laid into the saved curve
 *   (`withMachine` in `scale/curve.ts`). Not kept across a reload: a shot is
 *   half a minute, and reloading in the middle of one costs its pressure line
 *   and nothing else.
 *
 * The connection itself (`machine/link.ts`) is imported on first use, like
 * the scale's.
 */

export type MachineStatus =
  /** Not the iOS app, or an app from before the plugin. */
  | 'unavailable'
  /** No machine remembered. */
  | 'none'
  /** Remembered, and not being talked to right now (not on the espresso tab, or hidden). */
  | 'idle'
  | 'connecting'
  | 'on'
  /** The socket went quiet: somebody else's app has the machine. */
  | 'taken'
  /** Could not be reached; trying again by itself. */
  | 'away'

interface MachineValue {
  status: MachineStatus
  device: MachineDevice | null
  /** The last message off the socket; null while not connected. */
  reading: MachineReading | null
  /** The slower figures (group temperature, the tank), while the card is watching. */
  info: MachineInfo | null
  /**
   * Each P program's water volume as set on the machine, from the socket's
   * messages when they carry them, else asked for with the slower figures.
   */
  doses: ProgramDoses | null
  /** What went wrong, in words. */
  error: string | null
  /** Asks the address whether it is a YOU, and remembers it if so. Answers with what went wrong, or null. */
  connect: (typed: string) => Promise<string | null>
  forget: () => void
  /** The program Start runs. */
  program: Program
  setProgram: (program: Program) => void
  /** Whether a shot is stopped at the recipe's yield when a scale is connected. */
  byWeight: boolean
  setByWeight: (on: boolean) => void
  /** Whether Start would start a shot now, and if not, why not. */
  ready: boolean
  notReady: string | null
  /** Start was pressed and the pump has not been seen running yet. */
  starting: boolean
  /** Tares the scale, if there is one, and starts the program. */
  begin: () => Promise<boolean>
  /** Stops the shot that is running. */
  end: () => void
  /** Whether the brew on the clock is a shot the machine is pulling or pulled. */
  shot: boolean
  /** The machine ended the shot on the clock: when. The Brew tab opens the log on it. */
  shotEnded: { at: number } | null
  power: (on: boolean) => Promise<void>
  /**
   * Sets the machine's brew temperature (the coffee boiler's setpoint), on
   * somebody's say-so: the card offers it when the recipe asks for another
   * temperature, and never does it by itself, because a machine may be shared
   * and its setting is everybody's. Answers whether the machine shows the
   * new setpoint afterwards.
   */
  setBrewTemp: (celsius: number) => Promise<boolean>
  settingTemp: boolean
  /** The card is on screen: poll the slower figures until the returned function is called. */
  watch: () => () => void
  /** The shot's pressure and flow, for the save. */
  trace: () => MachineTrace | null
  /** The shot's pressure so far, a step at a time, for the live chart. Changes identity as it grows. */
  liveBar: readonly (number | null)[]
}

const DEVICE_KEY = 'machine:device'
const PROGRAM_KEY = 'machine:program'
const BY_WEIGHT_KEY = 'machine:byWeight'
const LAG_KEY = 'machine:lag'

/** How long after Start the pump has to be seen running before the start counts as failed. */
const START_TIMEOUT_MS = 6000
/** A clock started this recently by hand is taken to be the same shot as a program starting now. */
const ADOPT_MS = 3000
const INFO_EVERY_MS = 10_000

const loadLink = () => import('./machine/link')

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
    // Private mode, or full. Only the preference is lost.
  }
}

/**
 * Pressure and flow at the curve's step: the latest message in each step,
 * a missed message or two bridged with the one before, as the scale's
 * recorder does.
 */
class TraceRecorder {
  bar: (number | null)[] = []
  mf: (number | null)[] = []
  ph: (number | null)[] = []

  /** Answers whether a new step began, which is when a live drawing needs redrawing. */
  record(elapsedMs: number, bar: number, mf: number, phase: number): boolean {
    const index = Math.floor(elapsedMs / (CURVE_STEP_S * 1000))
    if (index < 0 || index > 2000) return false
    const grew = index >= this.bar.length
    const bridge = this.bar.length > 0 && index - this.bar.length <= 2
    const lastBar = this.bar[this.bar.length - 1] ?? null
    const lastMf = this.mf[this.mf.length - 1] ?? null
    const lastPh = this.ph[this.ph.length - 1] ?? null
    while (this.bar.length < index) {
      this.bar.push(bridge ? lastBar : null)
      this.mf.push(bridge ? lastMf : null)
      this.ph.push(bridge ? lastPh : null)
    }
    this.bar[index] = Math.round(bar * 10) / 10
    this.mf[index] = Math.round(mf * 10) / 10
    this.ph[index] = phase
    return grew
  }

  reset(): void {
    this.bar = []
    this.mf = []
    this.ph = []
  }
}

const MachineContext = createContext<MachineValue | null>(null)

export function MachineSessionProvider({ children }: { children: ReactNode }) {
  const { timer, setup, patchSetup } = useBrewSession()
  const scale = useScale()
  const available = useMemo(() => hasNative('FincaMachine', 'open'), [])

  const [device, setDevice] = useState<MachineDevice | null>(() =>
    available ? readJSON<MachineDevice>(DEVICE_KEY) : null,
  )
  const [status, setStatus] = useState<MachineStatus>(
    !available ? 'unavailable' : readJSON<MachineDevice>(DEVICE_KEY) ? 'idle' : 'none',
  )
  const [reading, setReading] = useState<MachineReading | null>(null)
  const [info, setInfo] = useState<MachineInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The program is the brew's (BrewSetup.program), so a recipe or a
  // repeated brew brings its own; until one has been chosen for this setup,
  // the one this phone chose last.
  const [lastProgram, setLastProgram] = useState<Program>(() => readJSON<Program>(PROGRAM_KEY) ?? 'p1')
  const program: Program = setup.method === 'espresso' && setup.program ? setup.program : lastProgram
  const [byWeight, setByWeightState] = useState<boolean>(() => readJSON<boolean>(BY_WEIGHT_KEY) ?? true)
  const [starting, setStarting] = useState(false)
  const [shotEnded, setShotEnded] = useState<{ at: number } | null>(null)
  const [shotRun, setShotRun] = useState<number | null>(null)
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden)
  const [watchers, setWatchers] = useState(0)
  const [settingTemp, setSettingTemp] = useState(false)
  const [liveBar, setLiveBar] = useState<readonly (number | null)[]>([])
  const [askedDoses, setAskedDoses] = useState<ProgramDoses | null>(null)

  const link = useRef<MachineLink | null>(null)
  const lastGroup = useRef(0)
  const lastReading = useRef<MachineReading | null>(null)
  const startTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startingRef = useRef(false)
  // The run on the clock that is a machine shot: its timer start, and the
  // program the machine ran.
  const run = useRef<{ startedAt: number; program: Program } | null>(null)
  const trace = useRef(new TraceRecorder())
  const stopper = useRef(new WeightStopper())
  const lags = useRef<Partial<Record<Program, number>>>(readJSON(LAG_KEY) ?? {})

  // The brew and the scale as of the last render, for handlers that run
  // outside React.
  const timerState = useRef<TimerState>(timer.state)
  timerState.current = timer.state
  const startTimer = useRef(timer.start)
  startTimer.current = timer.start
  const pauseTimer = useRef(timer.pause)
  pauseTimer.current = timer.pause
  const espresso = setup.method === 'espresso'
  const espressoRef = useRef(espresso)
  espressoRef.current = espresso
  const yieldG = useRef(0)
  yieldG.current = espresso ? targetWaterG(setup.doseG, setup.ratio) : 0
  const scaleRef = useRef(scale)
  scaleRef.current = scale
  const byWeightRef = useRef(byWeight)
  byWeightRef.current = byWeight

  const settleStarting = useCallback(() => {
    startingRef.current = false
    setStarting(false)
    if (startTimeout.current !== null) clearTimeout(startTimeout.current)
    startTimeout.current = null
  }, [])

  /* ---------------------------------------------------------------------- */
  /* The shot, from the machine's messages                                   */
  /* ---------------------------------------------------------------------- */

  const shotBegan = useCallback(
    (reading: MachineReading, shotProgram: Program) => {
      settleStarting()
      if (!espressoRef.current) return
      const state = timerState.current
      let startedAt: number
      if (state.status === 'idle') {
        const sc = scaleRef.current
        if (sc.waiting) sc.disarm()
        startedAt = reading.at
        startTimer.current(startedAt)
        timerState.current = { status: 'running', startedAt, pausedTotal: 0 }
        cueStart()
      } else if (state.status === 'running' && reading.at - state.startedAt <= ADOPT_MS) {
        startedAt = state.startedAt
      } else {
        // A brew already on the clock that is not this shot: leave it alone.
        return
      }
      run.current = { startedAt, program: shotProgram }
      setShotRun(startedAt)
      setShotEnded(null)
      trace.current.reset()
      setLiveBar([])
      const sc = scaleRef.current
      if (byWeightRef.current && sc.status === 'on' && yieldG.current > 0) {
        stopper.current.begin(reading.at, yieldG.current, lags.current[shotProgram] ?? DEFAULT_LAG_S)
      } else {
        stopper.current.reset()
      }
    },
    [settleStarting],
  )

  const shotFinished = useCallback((reading: MachineReading) => {
    const mine = run.current
    const state = timerState.current
    if (!mine || state.status !== 'running' || state.startedAt !== mine.startedAt) return
    pauseTimer.current(reading.at)
    timerState.current = { ...state, status: 'paused', pausedAt: reading.at }
    setShotEnded({ at: reading.at })
    cueStop()
  }, [])

  const onReading = useCallback(
    (next: MachineReading) => {
      const before = programOf(lastGroup.current)
      lastGroup.current = next.group
      lastReading.current = next
      setReading(next)
      if (next.program && !before) shotBegan(next, next.program)
      else if (!next.program && before) shotFinished(next)

      const mine = run.current
      const state = timerState.current
      if (next.program && mine && state.status === 'running' && state.startedAt === mine.startedAt) {
        if (trace.current.record(elapsedMsOf(state, next.at), next.bar, next.flowMl, next.phase)) {
          setLiveBar(trace.current.bar.slice())
        }
      }
    },
    [shotBegan, shotFinished],
  )

  // The run ends with the brew: reset, discarded, saved, or a new one begun.
  const startedAt = timer.state.status === 'idle' ? null : timer.state.startedAt
  useEffect(() => {
    if (run.current && run.current.startedAt === startedAt) return
    run.current = null
    setShotRun(null)
    setShotEnded(null)
    trace.current.reset()
    setLiveBar([])
    stopper.current.reset()
  }, [startedAt])

  // Resumed by hand after the machine stopped the shot: not the machine's to report any more.
  const running = timer.state.status === 'running'
  useEffect(() => {
    if (running) setShotEnded(null)
  }, [running])

  /* ---------------------------------------------------------------------- */
  /* Stop by weight, from the scale's readings                               */
  /* ---------------------------------------------------------------------- */

  const listen = scale.listen
  useEffect(
    () =>
      listen((at, grams) => {
        const mine = run.current
        if (!mine) return
        const s = stopper.current
        if (!s.stoppedAt) {
          const current = lastReading.current
          if (!current?.program) return
          const verdict = s.feed(at, grams)
          if (verdict.kind === 'stop') void link.current?.stop(current.program, current.group)
          return
        }
        const measured = s.settle(at, grams)
        if (measured !== null) {
          const program = mine.program
          lags.current = { ...lags.current, [program]: learnLag(lags.current[program] ?? DEFAULT_LAG_S, measured) }
          writeJSON(LAG_KEY, lags.current)
        }
      }),
    [listen],
  )

  /* ---------------------------------------------------------------------- */
  /* The connection                                                          */
  /* ---------------------------------------------------------------------- */

  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const wanted = available && device !== null && visible && (espresso || shotRun !== null)
  const host = device?.host ?? null
  useEffect(() => {
    if (!wanted || !host) {
      if (available) setStatus(host ? 'idle' : 'none')
      return
    }
    let cancelled = false
    let opened: MachineLink | null = null
    setStatus('connecting')
    void loadLink().then(async ({ MachineLink }) => {
      if (cancelled) return
      opened = new MachineLink(host, {
        onReading,
        onState: (state, reason) => {
          if (state === 'open') {
            setStatus('on')
            setError(null)
            return
          }
          lastGroup.current = 0
          lastReading.current = null
          setReading(null)
          setStatus(state === 'taken' ? 'taken' : 'away')
          setError(reason ?? null)
        },
      })
      link.current = opened
      await opened.open()
    })
    return () => {
      cancelled = true
      if (link.current === opened) link.current = null
      void opened?.close()
      lastGroup.current = 0
      lastReading.current = null
      setReading(null)
    }
  }, [wanted, host, available, onReading])

  // The slower figures, while the card is on screen and the socket is up.
  useEffect(() => {
    if (status !== 'on' || watchers === 0) return
    let stopped = false
    const poll = () => {
      void link.current
        ?.info()
        .then((next) => {
          if (!stopped && next) setInfo(next)
        })
        .catch(() => undefined)
        // One request at a time is the module's rule, and the plugin queues
        // them; the doses go after the figures, not beside them.
        .then(() => link.current?.doses())
        .then((next) => {
          if (!stopped && next) setAskedDoses(next)
        })
        .catch(() => undefined)
    }
    poll()
    const every = setInterval(poll, INFO_EVERY_MS)
    return () => {
      stopped = true
      clearInterval(every)
    }
  }, [status, watchers])

  /* ---------------------------------------------------------------------- */
  /* Asking things of it                                                     */
  /* ---------------------------------------------------------------------- */

  const connect = useCallback(async (typed: string): Promise<string | null> => {
    const address = normaliseHost(typed)
    if (!address) return 'That isn’t an address on the local network. It looks like 192.168.1.40.'
    const { probe, describeFailure, NotAMachine } = await loadLink()
    try {
      const found = await probe(address)
      writeJSON(DEVICE_KEY, found)
      setDevice(found)
      setError(null)
      return null
    } catch (failure) {
      return failure instanceof NotAMachine ? failure.message : describeFailure(failure)
    }
  }, [])

  const forget = useCallback(() => {
    writeJSON(DEVICE_KEY, null)
    setDevice(null)
    setInfo(null)
    setError(null)
  }, [])

  const setProgram = useCallback(
    (next: Program) => {
      writeJSON(PROGRAM_KEY, next)
      setLastProgram(next)
      patchSetup({ program: next })
    },
    [patchSetup],
  )

  const setByWeight = useCallback((on: boolean) => {
    writeJSON(BY_WEIGHT_KEY, on)
    setByWeightState(on)
  }, [])

  const begin = useCallback(async (): Promise<boolean> => {
    const current = link.current
    if (!current || startingRef.current) return false
    startingRef.current = true
    setStarting(true)
    setError(null)
    const sc = scaleRef.current
    if (sc.waiting) sc.disarm()
    if (sc.status === 'on') await sc.tare()
    try {
      await current.start(program)
    } catch (failure) {
      settleStarting()
      const { describeFailure } = await loadLink()
      setError(describeFailure(failure))
      return false
    }
    startTimeout.current = setTimeout(() => {
      if (!startingRef.current) return
      settleStarting()
      setError('The machine didn’t start the shot. Check it is on and ready, then try again.')
    }, START_TIMEOUT_MS)
    return true
  }, [program, settleStarting])

  const end = useCallback(() => {
    const current = lastReading.current
    if (current?.program) void link.current?.stop(current.program, current.group)
  }, [])

  const power = useCallback(async (on: boolean) => {
    const current = link.current
    if (!current) return
    try {
      await current.power(on)
      setInfo(await current.info())
    } catch (failure) {
      const { describeFailure } = await loadLink()
      setError(describeFailure(failure))
    }
  }, [])

  const setBrewTemp = useCallback(async (celsius: number): Promise<boolean> => {
    const current = link.current
    if (!current) return false
    setSettingTemp(true)
    setError(null)
    try {
      await current.setBrewTemp(celsius)
      // The answer is not the confirmation (see `brewTempForm`): the
      // setpoint is read back until it shows, for a couple of seconds.
      const wanted = Math.round(celsius * 10) / 10
      for (let attempt = 0; attempt < 4; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 500))
        const next = await current.info()
        if (next) setInfo(next)
        if (next?.boilerSetC === wanted) return true
      }
      setError('The machine didn’t take the new temperature. Try again, or set it on the machine.')
      return false
    } catch (failure) {
      const { describeFailure } = await loadLink()
      setError(describeFailure(failure))
      return false
    } finally {
      setSettingTemp(false)
    }
  }, [])

  const watch = useCallback(() => {
    setWatchers((n) => n + 1)
    return () => setWatchers((n) => n - 1)
  }, [])

  const traceOf = useCallback((): MachineTrace | null => {
    const mine = run.current
    if (!mine) return null
    return {
      bar: trace.current.bar.slice(),
      mf: trace.current.mf.slice(),
      ph: trace.current.ph.slice(),
      prog: mine.program,
    }
  }, [])

  // Why Start would not start a shot, in the card's words. The socket's
  // message is the truth for power and alarms; the tank is only in the
  // slower figures.
  const notReady =
    status === 'unavailable' || status === 'none' || status === 'idle'
      ? null
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'taken'
          ? 'Another app is connected to the machine.'
          : status === 'away'
            ? (error ?? 'Can’t reach the machine.')
            : !reading
              ? 'Connecting…'
              : reading.power === 'off'
                ? 'The machine is off.'
                : reading.power === 'sleep'
                  ? 'The machine is asleep.'
                  : reading.power === 'eco'
                    ? 'The machine is in eco mode.'
                    : reading.alarms.length > 0
                      ? reading.alarms[0]
                      : info?.tankOk === false
                        ? 'The tank is empty.'
                        : reading.group !== 0
                          ? 'A shot is running.'
                          : null
  const ready = status === 'on' && reading !== null && notReady === null

  const value = useMemo<MachineValue>(
    () => ({
      status,
      device,
      reading,
      info,
      doses: reading?.doses ?? askedDoses,
      error,
      connect,
      forget,
      program,
      setProgram,
      byWeight,
      setByWeight,
      ready,
      notReady,
      starting,
      begin,
      end,
      shot: shotRun !== null,
      shotEnded,
      power,
      setBrewTemp,
      settingTemp,
      watch,
      trace: traceOf,
      liveBar,
    }),
    [liveBar, askedDoses, status, device, reading, info, error, connect, forget, program, setProgram, byWeight, setByWeight, ready, notReady, starting, begin, end, shotRun, shotEnded, power, setBrewTemp, settingTemp, watch, traceOf],
  )

  return <MachineContext.Provider value={value}>{children}</MachineContext.Provider>
}

export function useMachine(): MachineValue {
  const value = useContext(MachineContext)
  if (!value) throw new Error('useMachine must be used inside MachineSessionProvider')
  return value
}
