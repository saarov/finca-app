/**
 * The scales Finca can read, by name. On its own, outside `link.ts`, because
 * Settings lists these on first paint and `link.ts` is the lazy chunk that
 * brings the Bluetooth plugin: importing the list from there would put the
 * plugin back in the main bundle for everyone.
 */
export type ScaleModel = 'dot' | 'lunar' | 'pearl'

export const SCALE_MODELS: { id: ScaleModel; label: string }[] = [
  { id: 'dot', label: 'Timemore Black Mirror Dot' },
  { id: 'lunar', label: 'Acaia Lunar' },
  { id: 'pearl', label: 'Acaia Pearl' },
]
