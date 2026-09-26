import { useEffect, useRef, useState } from 'react'

/**
 * A comet of light circling a card's edge, at one speed all the way round.
 *
 * The first version was a conic gradient turning behind the card. A conic
 * gradient turns at a constant *angle*, and on a card much wider than it is
 * tall a constant angle is not a constant speed: the head crawled along the
 * long sides and whipped round the short ends. So this draws the comet as a
 * stroke on the card's own outline instead — an SVG rect with the card's
 * radius — and moves it by distance along that outline, which is the same
 * speed everywhere by construction.
 *
 * SVG cannot fade a stroke along its length, so the tail is built from
 * layers: several dashes of decreasing length, all ending at the same head,
 * each fainter the longer it is. Where they overlap, near the head, they add
 * up to the bright end; out along the tail only the longest, faintest one is
 * left. The same comet is drawn twice, once crisp and once blurred into the
 * glow that trails it.
 *
 * The perimeter is measured rather than normalised with `pathLength`, whose
 * support on <rect> is patchier than it should be; the dash lengths are then
 * fractions of it, so the comet is the same share of the edge on any card.
 *
 * `thick` is for while the photo is being read: the stroke gets heavier, not
 * faster, so the change reads as intensity rather than hurry.
 *
 * Decorative (aria-hidden), and pointer-events none so it never takes a tap
 * meant for the card. Under Reduce Motion the global rule stops the lap, and
 * the comet simply sits on the edge.
 */
export function CometBorder({
  thick = false,
  radius = 20,
  lapMs = 4500,
}: {
  thick?: boolean
  /** The card's corner radius in px — `rounded-lg` is 20. */
  radius?: number
  lapMs?: number
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) =>
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const width = thick ? 3.5 : 2
  const r = Math.min(radius, (size?.h ?? 0) / 2)
  // Straight runs plus the four quarter-circles of the corners.
  const perimeter = size ? 2 * (size.w + size.h) - (8 - 2 * Math.PI) * r : 0

  // Length as a share of the edge, and how strongly it is drawn. Longest and
  // faintest first, so the head is painted last and on top.
  const layers = [
    { share: 0.34, opacity: 0.12 },
    { share: 0.2, opacity: 0.2 },
    { share: 0.11, opacity: 0.35 },
    { share: 0.05, opacity: 0.6 },
    { share: 0.015, opacity: 1, head: true },
  ]

  const comet = (key: string) =>
    layers.map((layer) => {
      const length = layer.share * perimeter
      return (
        <rect
          key={`${key}-${layer.share}`}
          x={0}
          y={0}
          width="100%"
          height="100%"
          rx={r}
          fill="none"
          stroke={
            layer.head ? 'color-mix(in oklab, var(--accent) 45%, white)' : 'var(--accent)'
          }
          strokeOpacity={layer.opacity}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={`${length} ${perimeter - length}`}
          className="comet-lap"
          style={
            {
              // A dash starting at -offset ends at -offset + length. Every
              // layer's end — the head — is put at the same place by
              // offsetting each by its own length, then all of them travel
              // one perimeter per lap.
              '--comet-from': `${length}px`,
              '--comet-to': `${length - perimeter}px`,
              animationDuration: `${lapMs}ms`,
              transition: 'stroke-width var(--duration-base) var(--ease-out)',
            } as React.CSSProperties
          }
        />
      )
    })

  return (
    <>
      {/* The glow: the same comet, blurred, behind the crisp one. */}
      <svg
        aria-hidden="true"
        className="comet-in pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        style={{ filter: `blur(${thick ? 6 : 4}px)`, opacity: 0.7 }}
      >
        {size && comet('glow')}
      </svg>
      <svg
        ref={ref}
        aria-hidden="true"
        className="comet-in pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        {size && (
          <>
            {/* The track: the whole edge, faintly, so it is still an edge
                where the comet is not. */}
            <rect
              x={0}
              y={0}
              width="100%"
              height="100%"
              rx={r}
              fill="none"
              stroke="var(--accent)"
              strokeOpacity={0.14}
              strokeWidth={1.5}
            />
            {comet('crisp')}
          </>
        )}
      </svg>
    </>
  )
}
