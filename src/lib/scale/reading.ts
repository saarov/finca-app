/**
 * What any scale tells Finca, whatever its protocol: a weight, now and then a
 * battery level. Each model's file (`dot.ts`, `acaia.ts`) turns its own bytes
 * into these, and nothing above `link.ts` knows which model it is reading.
 */
export type ScaleReading =
  | { kind: 'weight'; grams: number }
  | { kind: 'battery'; percent: number }
