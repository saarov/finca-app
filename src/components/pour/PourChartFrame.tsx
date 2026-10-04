import { Suspense, lazy } from 'react'
import type { PourChartProps } from './PourChart'

/**
 * The pour chart, fetched the first time something wants to draw one.
 *
 * The chart is the only thing in the app built on a charting library (visx),
 * and nothing on the first paint needs it: a graph only appears once a timed
 * brew is running, or when a brew that a scale watched is opened in History.
 * So it lives in a chunk of its own, the way the suggester's sheet and the
 * orb do, and the Brew tab asks for it as soon as there is a plan it could
 * draw (`prefetchPourChart`), which is well before Start.
 *
 * Until it arrives the frame holds the graph's height, so nothing under it
 * moves when it does.
 */
const loadChart = () => import('./PourChart')
const PourChart = lazy(() => loadChart().then((mod) => ({ default: mod.PourChart })))

/** Starts fetching the chart, for a screen that may need it shortly. */
export function prefetchPourChart(): void {
  void loadChart()
}

export function PourChartFrame(props: PourChartProps) {
  return (
    <Suspense fallback={<div aria-hidden="true" style={{ height: props.height }} />}>
      <PourChart {...props} />
    </Suspense>
  )
}
