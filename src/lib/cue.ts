/**
 * Stage cues. Synthesised with WebAudio rather than shipped as an audio file —
 * one less asset, and it works offline with no cache warm-up.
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
  vibrate(18)
}

/** The target time has just been reached; the counter is now running over. */
export function cueTarget(): void {
  tone(880, 0.16)
  window.setTimeout(() => tone(880, 0.22), 190)
  vibrate([20, 70, 20])
}

function vibrate(pattern: number | number[]): void {
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate(pattern)
    } catch {
      // Android throws if the page is not visible. Harmless.
    }
  }
}
