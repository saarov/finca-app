/**
 * A note left for the next brew of the same method.
 *
 * Deliberately three options rather than free text: the whole value is that
 * it can be shown back as an instruction next time, and "a bit finer maybe"
 * cannot be.
 */

export const GRIND_ADVICE = [
  { id: 'finer', label: 'Grind finer', short: 'go finer' },
  { id: 'perfect', label: 'Spot on', short: 'was spot on' },
  { id: 'coarser', label: 'Grind coarser', short: 'go coarser' },
] as const

export type GrindAdvice = (typeof GRIND_ADVICE)[number]['id']

export function adviceShort(advice: string | null | undefined): string | null {
  return GRIND_ADVICE.find((option) => option.id === advice)?.short ?? null
}

export function adviceLabel(advice: string | null | undefined): string | null {
  return GRIND_ADVICE.find((option) => option.id === advice)?.label ?? null
}
