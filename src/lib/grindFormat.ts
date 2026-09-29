import { useEffect, useState } from 'react'
import { getProfile } from './db'
import type { GrindFormat, Grinder } from './types'

/**
 * Which keyboard a grind field brings up: the number pad, or the ordinary one.
 *
 * This used to be a setting — Numbers or Words, one answer for the whole app,
 * chosen in Settings. With more than one grinder there was no right answer to
 * it (a Niche is numbered, a grinder set by feel is not), and it was a
 * setting about a fact the app now knows: each grinder's lookup says how it
 * is adjusted. So the keyboard follows the grinder the brew is on:
 *
 * - a grinder whose lookup found how it is adjusted — clicks, a numbered
 *   dial, turns of one, stepless marks — gets the number pad;
 *   so does one not looked up yet, because nearly every grinder is numbered;
 * - a grinder the lookup could find nothing about gets the ordinary keyboard;
 * - with no grinder at all, the old setting still decides, read from the
 *   profile, so nobody without a grinder finds their keyboard changed. It is
 *   no longer shown anywhere; adding a grinder is how it changes.
 *
 * Only the keyboard. What is typed is kept as typed — the number pad's field
 * used to strip everything but digits and one point, which turned a
 * Chestnut's "1.6.1" into "1.61" — apart from a comma becoming a point, since
 * half the world's number pads offer a comma.
 */
let fallback: GrindFormat = 'numbers'
const listeners = new Set<(format: GrindFormat) => void>()

function publish(format: GrindFormat) {
  fallback = format
  for (const listen of listeners) listen(format)
}

/** The profile's old Numbers/Words choice, for someone with no grinder. */
function useFallbackFormat(): GrindFormat {
  const [format, setFormat] = useState<GrindFormat>(fallback)

  useEffect(() => {
    listeners.add(setFormat)
    // Re-read on every mount rather than once per session: the read is
    // cached, and a sign-in as somebody else must not inherit the last
    // person's answer.
    getProfile()
      .then((profile) => publish(profile?.grind_format ?? 'numbers'))
      .catch(() => {})
    return () => {
      listeners.delete(setFormat)
    }
  }, [])

  return format
}

export type GrindKeypad = 'decimal' | 'text'

/** The keyboard for a grind on this grinder, or on none. See above. */
export function keypadFor(grinder: Grinder | null, noGrinder: GrindFormat): GrindKeypad {
  if (!grinder) return noGrinder === 'words' ? 'text' : 'decimal'
  return grinder.scale && !grinder.scale.found ? 'text' : 'decimal'
}

/** `keypadFor`, with the no-grinder fallback read from the profile. */
export function useGrindKeypad(grinder: Grinder | null): GrindKeypad {
  return keypadFor(grinder, useFallbackFormat())
}

/**
 * Whether any of these grinders — or, with none, the old setting — writes
 * grinds as numbers. For the dial-in chart, which has nothing to draw for
 * someone who writes words and should not ask them for a number.
 */
export function useWritesNumbers(grinders: Grinder[]): boolean {
  const noGrinder = useFallbackFormat()
  if (grinders.length === 0) return noGrinder !== 'words'
  return grinders.some((grinder) => keypadFor(grinder, noGrinder) === 'decimal')
}

/** A typed grind as it is kept: as typed, but with a point for a comma on the number pad. */
export function tidyGrind(text: string, keypad: GrindKeypad): string {
  return keypad === 'decimal' ? text.replace(/,/g, '.') : text
}

/**
 * The number in a grind setting, when the setting is a number.
 *
 * `24`, `2.4` and `25 clicks` all count — a number, then at most one word for
 * its unit, which is how settings were written before there was a numbers
 * mode. `2 turns + 5` does not: its first digit is not the setting, and a
 * chart that guessed would be drawing something nobody chose.
 */
export function grindNumber(setting: string | null | undefined): number | null {
  const match = setting?.trim().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*[a-z]*\.?$/i)
  return match ? Number(match[1]) : null
}
