import { useEffect, useState } from 'react'
import { getProfile, saveProfile } from './db'
import type { GrindFormat } from './types'

/**
 * Whether grind settings are numbers on the grinder's scale or words.
 *
 * One answer for the whole app, set in Settings and kept on the profile so it
 * follows the account to another phone. It decides two things: which keypad
 * the grind fields raise, and whether the dial-in chart is drawn at all — a
 * chart of settings written as words would be a chart of whichever digit
 * happened to be in them.
 *
 * Numbers until the profile says otherwise. That is the column's default
 * too, so a profile that has never been saved and one saved before this
 * existed both read the same way.
 *
 * Held at module level and shared, so flipping it in Settings is already true
 * on the Brew tab when you get back there, without a second read.
 */
let current: GrindFormat = 'numbers'
const listeners = new Set<(format: GrindFormat) => void>()

function publish(format: GrindFormat) {
  current = format
  for (const listen of listeners) listen(format)
}

export function useGrindFormat() {
  const [format, setFormat] = useState<GrindFormat>(current)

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

  const set = async (next: GrindFormat) => {
    const previous = current
    publish(next)
    try {
      await saveProfile({ grind_format: next })
    } catch (e) {
      publish(previous)
      throw e
    }
  }

  return { format, setFormat: set }
}

/**
 * What a numbers-only grind field lets through: digits and one decimal point.
 * A comma becomes a point, because half the world's keypads offer a comma.
 */
export function cleanGrindNumber(text: string): string {
  const unified = text.replace(',', '.').replace(/[^\d.]/g, '')
  const [whole, ...rest] = unified.split('.')
  return rest.length > 0 ? `${whole}.${rest.join('')}` : whole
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
