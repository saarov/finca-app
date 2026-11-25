import { useMemo } from 'react'
import { PourChartFrame } from './pour/PourChartFrame'
import { listBrews } from '../lib/db'
import { useAsync } from '../lib/useAsync'
import { previousShot } from '../lib/machine/shots'
import type { BrewSetup } from '../lib/brewSession'

/** Tall, since it is the middle of the screen while the shot pulls. */
const SHOT_GRAPH_H = 184

/**
 * The shot as it pulls, on the Brew tab: the weight in the cup (copper, when
 * a scale is connected) and the machine's pressure (blue), against the clock,
 * with the last shot pulled drawn dashed under both — of the same coffee when
 * the tab knows which coffee this is, which it does for a suggested recipe of
 * one on the shelf, and otherwise the last shot of any.
 *
 * It stands between the shot's figures and Stop (`MachineShotFace` in
 * Brew.tsx keeps the figures small to leave it the room).
 *
 * The same drawing as the saved shot in History (`pour/PourChart`), so the
 * graph pulled against is the graph found afterwards. Its right-hand mark is
 * the recipe's yield, the weight the shot is being stopped at. The span is
 * the target time, or the last shot's length, or the clock, whichever is
 * furthest, so the line grows into a frame that does not rescale under it
 * until the shot runs long.
 */
export function ShotGraph({
  setup,
  elapsedS,
  yieldG,
  markYield = true,
  targetS,
  grams,
  pressure,
  over,
}: {
  setup: BrewSetup
  elapsedS: number
  yieldG: number
  /** Whether the yield is what the shot is stopping at, and so marked on the side. */
  markYield?: boolean
  targetS: number | null
  /** The scale's steps, or none without a scale. */
  grams: readonly (number | null)[]
  pressure: readonly (number | null)[]
  over: boolean
}) {
  const { data: brews } = useAsync(() => listBrews(), [])
  const ghost = useMemo(() => {
    if (!brews) return null
    return previousShot(brews, { coffeeId: setup.coffeeId })?.curve ?? null
  }, [brews, setup.coffeeId])

  const ghostSpanS = ghost ? (ghost.g.length - 1) * ghost.stepS : 0
  const spanS = Math.max(targetS ?? 0, ghostSpanS, elapsedS + 2, 10)
  const topG = Math.max(
    markYield ? yieldG : 0,
    ...grams.map((g) => g ?? 0),
    ...(ghost?.g ?? []).map((g) => g ?? 0),
    1,
  )

  return (
    <div className="mt-5">
      <PourChartFrame
        label={`The shot so far, against the last one: ${(grams.filter((g) => g !== null).at(-1) ?? 0).toFixed(1)} grams of ${yieldG}`}
        height={SHOT_GRAPH_H}
        steps={[]}
        topG={topG}
        spanS={spanS}
        playheadS={elapsedS}
        over={over}
        poured={grams}
        pressure={pressure}
        backdrop="ground"
        endMarkG={markYield ? yieldG : null}
        ghost={ghost ? { g: ghost.g, bar: ghost.bar } : null}
      />
    </div>
  )
}
