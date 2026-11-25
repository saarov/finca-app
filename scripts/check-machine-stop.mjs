/**
 * Stopping an espresso shot at a weight (src/lib/machine/byWeight.ts), fed
 * scripted shots. No browser and no machine: the stopper alone.
 *
 * What it checks: the stop is sent early by the flow over the lag, so a shot
 * running at 2 g/s with a one-second lag stops at about 34 g of a 36 g
 * target; never in the first five seconds, never on a stale reading, never
 * with nothing flowing, and only once; the drip after the stop teaches the
 * lag, part of the way at a time and within its bounds; a cup taken off
 * before it settles teaches nothing.
 *
 * What it cannot say is how long the real machine takes to stop, which is
 * the whole of the lag. That needs real shots.
 *
 *     node scripts/check-machine-stop.mjs
 */
import {
  DEFAULT_LAG_S,
  LAG_MAX_S,
  LAG_MIN_S,
  WeightStopper,
  clampLag,
  learnLag,
  measuredLag,
} from '../src/lib/machine/byWeight.ts'

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}
const near = (a, b, within) => Math.abs(a - b) <= within

/**
 * A shot: nothing for `dripAfterS` seconds (pre-infusion, the first drops),
 * then `rate` g/s, sampled ten times a second, fed until the stopper says
 * stop or the shot runs out. Answers with the verdict and the stopper.
 */
function pull({ target = 36, lag = DEFAULT_LAG_S, rate = 2, dripAfterS = 6, untilS = 60, stale = 0, jitter = 0 }) {
  const stopper = new WeightStopper()
  const t0 = 1_000_000
  stopper.begin(t0, target, lag)
  let verdict = { kind: 'wait' }
  let grams = 0
  for (let ms = 0; ms <= untilS * 1000; ms += 100) {
    const s = ms / 1000
    grams = s < dripAfterS ? 0 : (s - dripAfterS) * rate
    const g = grams + (jitter ? Math.sin(ms) * jitter : 0)
    verdict = stopper.feed(t0 + ms, g, t0 + ms + stale)
    if (verdict.kind === 'stop') return { verdict, stopper, at: s, t0 }
  }
  return { verdict, stopper, at: null, t0, grams }
}

console.log('When it stops')
{
  const { verdict, at } = pull({})
  check(verdict.kind === 'stop', 'a 2 g/s shot to 36 g is stopped')
  check(near(verdict.grams, 34, 0.3), `at about 34 g, a second early (${verdict.grams?.toFixed(1)} g)`)
  check(near(verdict.flow, 2, 0.1), `with the flow read as about 2 g/s (${verdict.flow?.toFixed(2)})`)
  check(near(at, 23, 0.2), `23 s in (${at})`)
}
{
  const { verdict } = pull({ lag: 2 })
  check(near(verdict.grams, 32, 0.3), `a two-second lag stops at about 32 g (${verdict.grams?.toFixed(1)} g)`)
}
{
  const { verdict } = pull({ rate: 1 })
  check(near(verdict.grams, 35, 0.3), `a slow shot at 1 g/s stops later, at about 35 g (${verdict.grams?.toFixed(1)} g)`)
}
{
  const { verdict } = pull({ jitter: 0.15 })
  check(verdict.kind === 'stop' && near(verdict.grams, 34, 0.6), `a scale jittering by 0.15 g still stops near 34 g (${verdict.grams?.toFixed(1)} g)`)
}

console.log('When it does not')
{
  // Already over the target before five seconds (the cup put on late, a
  // knock): nothing until five seconds, and then only if it is flowing.
  const stopper = new WeightStopper()
  stopper.begin(0, 36, 1)
  let early = false
  for (let ms = 0; ms < 5000; ms += 100) if (stopper.feed(ms, 40 + ms / 1000).kind === 'stop') early = true
  check(!early, 'never in the first five seconds, whatever the scale says')
}
{
  const { verdict } = pull({ stale: 1500 })
  check(verdict.kind === 'wait', 'never on a reading more than a second old')
}
{
  // Over the target, and flat: a reading with no flow is not a shot arriving.
  const stopper = new WeightStopper()
  stopper.begin(0, 36, 1)
  let said = false
  for (let ms = 0; ms < 20_000; ms += 100) if (stopper.feed(ms, 50).kind === 'stop') said = true
  check(!said, 'never with nothing flowing, even over the target')
}
{
  const { stopper, t0 } = pull({})
  check(stopper.feed(t0 + 30_000, 40).kind === 'wait', 'only once a shot')
}
{
  const stopper = new WeightStopper()
  stopper.begin(0, 0, 1)
  check(stopper.feed(10_000, 5).kind === 'wait', 'never with no target')
}

console.log('Learning the lag')
{
  // Stopped at 34 g and 2 g/s; the cup settles at 37 g: three grams came
  // after, which at 2 g/s is a lag of 1.5 s.
  const { stopper, t0, at } = pull({})
  const stoppedMs = at * 1000
  let measured = null
  for (let ms = stoppedMs + 100; ms <= stoppedMs + 8000 && measured === null; ms += 100) {
    const after = ms - stoppedMs
    const g = 34 + Math.min(3, (after / 1500) * 3)
    measured = stopper.settle(t0 + ms, g)
  }
  check(measured !== null && near(measured, 1.5, 0.05), `three grams after a 2 g/s stop measures 1.5 s (${measured})`)
  const next = learnLag(1, measured)
  check(near(next, 1.2, 0.01), `and the next shot's lag moves part of the way: 1.0 → ${next.toFixed(2)}`)
  check(stopper.settle(t0 + stoppedMs + 9000, 37) === null, 'measured once')
}
{
  const { stopper, t0, at } = pull({})
  const stoppedMs = at * 1000
  let measured = 'unset'
  for (let ms = stoppedMs + 100; ms <= stoppedMs + 2000; ms += 100) {
    const r = stopper.settle(t0 + ms, ms < stoppedMs + 800 ? 35 : 3)
    if (r !== null) measured = r
  }
  check(measured === 'unset', 'a cup taken off before it settles teaches nothing')
}
{
  // Never settles (somebody keeps nudging the cup): what it reads at six seconds.
  const { stopper, t0, at } = pull({})
  const stoppedMs = at * 1000
  let measured = null
  for (let ms = stoppedMs + 100; ms <= stoppedMs + 7000 && measured === null; ms += 100) {
    measured = stopper.settle(t0 + ms, 35 + ((ms / 100) % 2) * 0.8)
  }
  check(measured !== null, `a cup that never holds still is read at six seconds (${measured?.toFixed(2)})`)
}
check(clampLag(10) === LAG_MAX_S && clampLag(0) === LAG_MIN_S && clampLag(NaN) === DEFAULT_LAG_S, 'the lag stays within 0.3–3 s')
check(measuredLag(34, 30, 2) === LAG_MIN_S, 'a cup reading less after the stop measures the least lag, not a negative one')
check(measuredLag(34, 36, 0) === DEFAULT_LAG_S, 'no flow at the stop measures nothing new')

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
