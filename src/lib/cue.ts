import { callNative, hasNative } from './native'

/**
 * Stage cues: a tone and a tap on the wrist, or rather the hand holding the
 * phone. The tone is synthesised with WebAudio rather than shipped as an
 * audio file — one less asset, and it works offline with no cache warm-up.
 *
 * The tap is two different things on the two platforms. Android's browsers
 * have `navigator.vibrate`, which runs the motor for a number of
 * milliseconds. iOS has never implemented it, in Safari or in a web view, so
 * on an iPhone the cues used to be sound only; the iOS app now has the
 * Taptic Engine through `ios/App/App/HapticsPlugin.swift`, and each cue names
 * the haptic it wants there alongside the vibration it wants elsewhere. The
 * system's haptics are crisper than any motor pattern, so the two are matched
 * by meaning rather than by duration: a stage is a firm tap, the target is
 * the system's warning pattern, which is what it is.
 */

let ctx: AudioContext | null = null

function context(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  return ctx
}

/**
 * iOS only allows audio after a user gesture. Call this from the Start button
 * so later, un-gestured stage cues are allowed to sound.
 */
export function primeAudio(): void {
  const c = context()
  if (c && c.state === 'suspended') void c.resume()
}

function tone(frequency: number, durationS: number, gainPeak = 0.09): void {
  const c = context()
  if (!c || c.state !== 'running') return
  const now = c.currentTime
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'sine'
  osc.frequency.value = frequency
  // A soft envelope; a raw gate would click.
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationS)
  osc.connect(gain).connect(c.destination)
  osc.start(now)
  osc.stop(now + durationS + 0.02)
}

/** A stage boundary has been crossed. */
export function cueStage(): void {
  tone(660, 0.18)
  haptic({ impact: 'medium' }, 18)
}

/** One second of the count-in going by: the same tone, a lighter tap. */
export function cueCount(): void {
  tone(660, 0.18)
  haptic({ impact: 'light' }, 12)
}

/**
 * The scale has seen the first pour and started the clock. The kettle is in
 * one hand and the eyes are on the bed, so this is the one moment the clock
 * starts without anybody touching the phone — worth saying out loud that it
 * did.
 */
export function cueStart(): void {
  tone(660, 0.18)
  haptic({ impact: 'heavy' }, 30)
}

/**
 * The scale has read zero after a tare. The Dot cannot make a sound of its
 * own — Timemore's protocol has no command for one, and the scale has no
 * speaker to speak of — so the phone is the beep a kitchen scale would give.
 * Higher and shorter than the stage tone so the two are not mistaken for each
 * other, and a crisp tap rather than a firm one: it confirms, it does not
 * announce. Played on the zero reading rather than on the button, so it means
 * the tare took, not that the button was pressed.
 */
export function cueTare(): void {
  tone(1320, 0.08, 0.07)
  haptic({ impact: 'rigid' }, 10)
}

/**
 * The scale has seen the dripper come off and stopped the clock. The other
 * end of `cueStart`, and for the same reason: nobody touched the phone, so
 * it should say it did something. Two falling notes, the start's tone and a
 * fifth under it, so it reads as an ending; the success tap, since a stop is
 * the brew done and not a warning.
 */
export function cueStop(): void {
  tone(660, 0.14)
  window.setTimeout(() => tone(440, 0.24), 160)
  haptic({ notification: 'success' }, [30, 60, 30])
}

/**
 * The scale has seen a swirl. Said while the brewer is still in the hand, so
 * it is the quietest thing here: two short high ticks, softer than the tare's
 * beep, and the soft tap. It answers "did it notice?", it does not ask for
 * anything.
 */
export function cueSwirl(): void {
  tone(990, 0.07, 0.05)
  window.setTimeout(() => tone(1320, 0.09, 0.05), 90)
  haptic({ impact: 'soft' }, 12)
}

/**
 * The step said to swirl and the scale has seen none. A nudge, not an alarm:
 * one low soft note and a light tap, well under a stage cue, so a swirl
 * skipped on purpose costs a glance and nothing more.
 */
export function cueNudge(): void {
  tone(520, 0.14, 0.05)
  haptic({ impact: 'light' }, 12)
}

/** The target time has just been reached; the counter is now running over. */
export function cueTarget(): void {
  tone(880, 0.16)
  window.setTimeout(() => tone(880, 0.22), 190)
  haptic({ notification: 'warning' }, [20, 70, 20])
}

type Haptic =
  | { impact: 'light' | 'medium' | 'heavy' | 'soft' | 'rigid' }
  | { notification: 'success' | 'warning' | 'error' }

function haptic(native: Haptic, fallback: number | number[]): void {
  const [method, options] =
    'impact' in native ? ['impact', { style: native.impact }] : ['notification', { type: native.notification }]
  if (hasNative('FincaHaptics', method)) {
    void callNative('FincaHaptics', method, options).catch(() => {})
    return
  }
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate(fallback)
    } catch {
      // Android throws if the page is not visible. Harmless.
    }
  }
}
