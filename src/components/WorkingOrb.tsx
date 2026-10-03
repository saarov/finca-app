import { Suspense, lazy, useMemo } from 'react'

/**
 * The orb that says Claude is working: a dotted globe whose bands scramble
 * in quarter turns and click back into place — the library's `solving`
 * state, from thinking-orbs (libraries.dev/orbs, MIT). Chosen over
 * `working`, the particles on tilted orbits the round asked for first, which
 * on the cream ground read as loose specks; this one is a sphere at a glance,
 * and a recipe being worked out is what it looks like. It stands where a
 * spinner would: in a pill with the recipe suggester's status line, at the
 * edge of the label reader's card, and in its "Read the label" button. Round
 * 42 first had it bare at 20px, which was too easy to miss, then at 64px,
 * which looked dropped onto the page, and then over the bag photo, which
 * covered what was being read; at 32px, in something, it is none of those.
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

export function WorkingOrb() {
  // `--accent` as the canvas needs it, a colour string rather than a
  // variable. Read once per appearance: the orb is on screen for the few
  // seconds a request takes, and nobody changes the theme in the middle of one.
  const accent = useMemo(
    () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || undefined,
    [],
  )
  return (
    <Suspense fallback={<span aria-hidden="true" className="block h-8 w-8 shrink-0" />}>
      <ThinkingOrb
        state="solving"
        // 32 sits between the library's two tuned sizes, 20 and 64, and is
        // interpolated from them. Inside a pill or a chip it is the size that
        // reads as a globe without swelling what holds it.
        size={32}
        color={accent}
        // Denser and a little bolder than the library's tuning, so the globe
        // holds together at this size instead of reading as loose specks.
        dots={1.6}
        dotSize={1.4}
        aria-hidden="true"
        className="block shrink-0"
      />
    </Suspense>
  )
}
