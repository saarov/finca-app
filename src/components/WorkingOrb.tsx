import { Suspense, lazy, useMemo } from 'react'

/**
 * The orb that says Claude is working: particles on tilted orbits, from
 * thinking-orbs (libraries.dev/orbs, MIT). It stands where a spinner would,
 * at the twenty-pixel size the library tunes for sitting beside a line of
 * text, in the recipe suggester and the label reader.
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
  // Read once per appearance. The orb is on screen for the few seconds a
  // request takes, and nobody changes the theme in the middle of one.
  const accent = useMemo(
    () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || undefined,
    [],
  )
  return (
    <Suspense fallback={<span aria-hidden="true" className="block h-5 w-5 shrink-0" />}>
      <ThinkingOrb state="working" size={20} color={accent} aria-hidden="true" className="block shrink-0" />
    </Suspense>
  )
}
