import type { InputHTMLAttributes } from 'react'
import { TextInput } from './ui'
import { tidyGrind, useGrindKeypad } from '../lib/grindFormat'
import type { Grinder } from '../lib/types'

/**
 * The grind field, with the keyboard for the grinder the brew is on — see
 * `keypadFor` in lib/grindFormat.ts for which that is.
 *
 * What is typed is kept as typed. A setting saved before any of this
 * ("25 clicks") is shown as it was written, and nothing is rewritten just
 * because the field was drawn — that would be the app quietly editing
 * somebody's history.
 *
 * The methods' word hints ("Medium-fine") make no sense over a number pad, so
 * there a placeholder with no digit in it becomes an example of a setting —
 * this grinder's own, when its lookup found one ("1.2.0" on a Chestnut).
 */
export function GrindInput({
  value,
  onValue,
  grinder,
  placeholder = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onValue: (value: string) => void
  /** The grinder this grind is on, or null with none set up. */
  grinder: Grinder | null
}) {
  const keypad = useGrindKeypad(grinder)
  const numbers = keypad === 'decimal'
  const example = grinder?.scale?.found ? grinder.scale.example : null

  return (
    <TextInput
      {...props}
      value={value}
      inputMode={keypad}
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      placeholder={numbers && !/\d/.test(placeholder) ? `e.g. ${example ?? '22'}` : placeholder}
      onChange={(e) => onValue(tidyGrind(e.target.value, keypad))}
    />
  )
}
