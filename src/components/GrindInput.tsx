import type { InputHTMLAttributes } from 'react'
import { TextInput } from './ui'
import { cleanGrindNumber, useGrindFormat } from '../lib/grindFormat'

/**
 * The grind field, in whichever form Settings asked for.
 *
 * In numbers mode it raises the decimal keypad and lets through only a
 * number, so what gets saved is a point on the grinder's scale and nothing
 * else. A setting saved before there was a numbers mode ("25 clicks") is
 * shown as it was written and only tidied once it is edited — rewriting
 * somebody's old entry just because the field was drawn would be the app
 * quietly editing their history.
 *
 * The methods' word hints ("Medium-fine") make no sense over a number pad, so
 * a placeholder with no digit in it is swapped for an example of one.
 */
export function GrindInput({
  value,
  onValue,
  placeholder = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onValue: (value: string) => void
}) {
  const { format } = useGrindFormat()
  const numbers = format === 'numbers'

  return (
    <TextInput
      {...props}
      value={value}
      inputMode={numbers ? 'decimal' : 'text'}
      placeholder={numbers && !/\d/.test(placeholder) ? 'e.g. 22' : placeholder}
      onChange={(e) => onValue(numbers ? cleanGrindNumber(e.target.value) : e.target.value)}
    />
  )
}
