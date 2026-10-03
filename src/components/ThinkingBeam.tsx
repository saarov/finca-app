import { useEffect, useState, type ComponentType, type ReactNode } from 'react'
import type { BorderBeam as BorderBeamType } from 'border-beam'

/**
 * A warm glow breathing round whatever Claude is reading — the bag photo,
 * the coffee from the shelf, the words typed in — for as long as it is
 * reading it. From border-beam (libraries.dev, MIT), round 42.
 *
 * It took over from a copper comet the app drew itself (`border-comet`, gone
 * from theme.css), which was quiet enough to miss — and the point of the
 * moment is that nobody wonders whether anything is happening. The new-bag
 * card also uses it at a lower `strength` to invite a scan, where the comet
 * used to circle.
 *
 * The `pulse-inner` style, which breathes, rather than the library's default
 * beam, which travels. Both were tried side by side on the app's grounds: the
 * travelling one is made for dark interfaces and on the cream one was a faint
 * smudge however far its brightness was pushed, while the breathing one holds
 * up in both themes. Sunset is the one palette of the four that sits with the
 * copper — the others are a rainbow, grey and blue — and its colours are held
 * still (`staticColors`), because left to drift they wander into yellow and
 * green. Reduced motion stills it; the library does that itself.
 *
 * Laid over the card rather than wrapped round it. BorderBeam wraps its
 * children in its own element, so switching it on and off around a text box
 * or a file input would unmount them — losing the caret, the picked file —
 * every time a request started or finished. Here the children stay where they
 * are, and the beam is a sibling on top of them, the size of the card, with
 * pointer events off.
 *
 * Loaded on demand, like the orb: nothing about it is needed until a request
 * goes out, and the screens that might send one call `prefetchBeam` when they
 * appear. If a request starts before it has arrived, the beam simply joins in
 * a moment late.
 */

const loadBeam = () => import('border-beam')
let loaded: typeof BorderBeamType | null = null

/** Starts fetching the beam, for a screen that may need it shortly. */
export function prefetchBeam(): void {
  void loadBeam().then((mod) => (loaded = mod.BorderBeam))
}

export function ThinkingBeam({
  active,
  strength = 1,
  radius,
  className = '',
  children,
}: {
  active: boolean
  /** How strong, 0–1: softer to invite, full while working. */
  strength?: number
  /** The card's corner radius in px, which the beam follows. */
  radius: number
  className?: string
  children: ReactNode
}) {
  const [Beam, setBeam] = useState<ComponentType<Parameters<typeof BorderBeamType>[0]> | null>(
    () => loaded,
  )

  useEffect(() => {
    if (!active || Beam) return
    let cancelled = false
    void loadBeam().then((mod) => {
      loaded = mod.BorderBeam
      if (!cancelled) setBeam(() => mod.BorderBeam)
    })
    return () => {
      cancelled = true
    }
  }, [active, Beam])

  const dark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'

  return (
    <div className={`relative ${className}`}>
      {children}
      {Beam && (
        <Beam
          aria-hidden="true"
          active={active}
          strength={strength}
          size="pulse-inner"
          colorVariant="sunset"
          staticColors
          theme={dark ? 'dark' : 'light'}
          borderRadius={radius}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: radius }}
        >
          <div style={{ width: '100%', height: '100%', borderRadius: radius }} />
        </Beam>
      )}
    </div>
  )
}
