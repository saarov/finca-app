import { Suspense, lazy, useMemo } from 'react'

/**
 * The orb that says Claude is working: a dotted globe whose bands scramble
 * in quarter turns and click back into place — the library's `solving`
 * state, from thinking-orbs (libraries.dev/orbs, MIT). Chosen over
 * `working`, the particles on tilted orbits the round asked for first, which
 * on the cream ground read as loose specks; this one is a sphere at a glance,
 * and a recipe being worked out is what it looks like. It stands where a
 * spinner would:
 * at 64px beside the recipe suggester's status line, and at 32px over the
 * photo the label reader is reading. Round 42 first had it at 20px, the size
 * the library tunes for sitting inside a line of text, and it was too easy to
 * miss — the whole point is that nobody wonders whether anything is happening.
 *
 * Loaded on demand, like `motion` is for the suggester. The label reader is
 * on the coffee form, which is in the main bundle, and an animation nobody
 * sees until they scan a bag has no business in what the app paints first —
 * so the screens that might need it call `prefetchOrb` when they appear, and
 * by the time a photo is picked and sent it is here. Until it is, the space
 * it will take is held empty, so nothing beside it moves when it lands.
 *
 * Copper rather than the library's grey: the accent is what this app uses for
 * "something is happening", and the library keeps its depth shading on a
 * tint. Light or dark it reads from `data-theme` on the document by itself.
 * Reduced motion gets a still frame, which the library also does by itself.
 *
 * Hidden from assistive technology: every place it appears already says what
 * is happening in words, and an image labelled "working" beside them would be
 * read out twice.
 */

const loadOrbs = () => import('thinking-orbs')
const ThinkingOrb = lazy(() => loadOrbs().then((mod) => ({ default: mod.ThinkingOrb })))

/** Starts fetching the orb, for a screen that may need it shortly. */
export function prefetchOrb(): void {
  void loadOrbs()
}

/**
 * `--accent`, as the canvas needs it: a colour string, not a variable. For a
 * dark ground in a light theme it is read off a probe carrying
 * `data-theme="dark"`, which the theme's dark block applies to like any other
 * element, so the colour stays the token rather than a copy of it.
 */
function accentToken(dark: boolean): string | undefined {
  if (!dark || document.documentElement.dataset.theme === 'dark') {
    return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || undefined
  }
  const probe = document.createElement('span')
  probe.dataset.theme = 'dark'
  probe.hidden = true
  document.body.appendChild(probe)
  const value = getComputedStyle(probe).getPropertyValue('--accent').trim()
  probe.remove()
  return value || undefined
}

const BOX = { 20: 'h-5 w-5', 32: 'h-8 w-8', 64: 'h-16 w-16' } as const

export function WorkingOrb({
  size = 20,
  onDark = false,
}: {
  /** The library's two tuned sizes, and 32 between them. */
  size?: 20 | 32 | 64
  /** Over a darkened photo, whatever the app's theme: light dots, not dark. */
  onDark?: boolean
}) {
  // Read once per appearance. The orb is on screen for the few seconds a
  // request takes, and nobody changes the theme in the middle of one.
  const accent = useMemo(() => accentToken(onDark), [onDark])
  return (
    <Suspense fallback={<span aria-hidden="true" className={`block shrink-0 ${BOX[size]}`} />}>
      <ThinkingOrb
        state="solving"
        size={size}
        color={accent}
        theme={onDark ? 'dark' : 'auto'}
        // Denser and a little bolder than the library's tuning, so the globe
        // holds together at 32px over a photo as well as at 64.
        dots={1.6}
        dotSize={1.4}
        aria-hidden="true"
        className="block shrink-0"
      />
    </Suspense>
  )
}

/**
 * The photo being read, darkened, with the orb turning over it. Laid inside
 * a photo tile (which is `relative` and clips), in place of the sheen that
 * used to pass across it: the sheen said "something is happening to this
 * photo" so softly that it read as a reflection.
 *
 * Over a dark scrim the orb takes the dark theme's copper whatever the app's
 * theme is, because that is the copper made to be read on dark.
 */
export function ReadingOverlay({ size = 32 }: { size?: 32 | 64 }) {
  return (
    <span
      aria-hidden="true"
      className="note-in pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45"
    >
      <WorkingOrb size={size} onDark />
    </span>
  )
}
