/**
 * The phone's own voice, for saying the steps of a brew out loud.
 *
 * The browser's speech synthesis rather than recorded clips or a service:
 * it is on the phone already, costs nothing to ship, works with no
 * connection, and can say a weight nobody recorded. What it sounds like is
 * the phone's business, which is the price.
 *
 * Three things about it that are not obvious:
 *
 * - **It has to be let in by a tap.** Safari will not speak until something
 *   has been spoken inside a user gesture, the same rule as audio
 *   (`primeAudio` in cue.ts). Every step is said from a timer, long after
 *   the tap, so Start says an empty utterance to open the door. A brew put
 *   back after a reload has had no tap, and may stay quiet until one.
 * - **The language is named.** Left alone, a phone set to another language
 *   reads these English lines with that language's voice, and "Pour to 45
 *   grams" comes out as nonsense.
 * - **One thing at a time.** A new line cancels whatever was still being
 *   said. The lines are about now, and a step that has been overtaken by
 *   the next one is no longer worth finishing.
 *
 * Whether it should speak at all is the caller's question (`useVoice` in
 * theme.ts); nothing here reads the preference.
 */

function synth(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  if (typeof SpeechSynthesisUtterance === 'undefined') return null
  return window.speechSynthesis
}

/** Whether this browser can speak at all. Where it cannot, nothing offers to. */
export function voiceHere(): boolean {
  return synth() !== null
}

/** From inside a tap: lets later, un-tapped lines be spoken. */
export function primeVoice(): void {
  const s = synth()
  if (!s) return
  try {
    const opener = new SpeechSynthesisUtterance('')
    opener.volume = 0
    s.speak(opener)
  } catch {
    // Nothing to open, then.
  }
}

export function say(text: string): void {
  const s = synth()
  if (!s || !text) return
  try {
    s.cancel()
    const line = new SpeechSynthesisUtterance(text)
    line.lang = 'en-US'
    // A touch under the default pace: it is heard over a kettle.
    line.rate = 0.95
    s.speak(line)
  } catch {
    // A voice that fails is a quiet brew, not a broken one.
  }
}

/** Stops mid-word: the brew was paused or ended, or the voice was muted. */
export function hush(): void {
  try {
    synth()?.cancel()
  } catch {
    // Already quiet.
  }
}
