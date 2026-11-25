import { asWeightCurve, type WeightCurve } from '../scale/curve'
import type { BrewWithBag } from '../types'

/**
 * Finding the shot to compare a shot with: the one pulled before it, of the
 * same coffee when there is one, since that is the comparison dialling in
 * makes, and otherwise the shot before it of anything. Only shots the
 * espresso machine recorded count, because a comparison without the other
 * shot's pressure is half a comparison. `before` is a time, so a shot being
 * pulled now (on the Brew tab) is compared with the last one there is.
 */
export function previousShot(
  brews: readonly BrewWithBag[],
  of: { id?: string; before?: string | null; coffeeId?: string | null },
): { brew: BrewWithBag; curve: WeightCurve } | null {
  const before = of.before ?? null
  const coffeeId = of.coffeeId ?? null
  const shots = brews
    .filter((b) => b.method === 'espresso' && b.id !== of.id && (before === null || b.brewed_at < before))
    .map((b) => ({ brew: b, curve: asWeightCurve(b.weight_curve) }))
    .filter((s): s is { brew: BrewWithBag; curve: WeightCurve } => Boolean(s.curve?.bar))
    .sort((a, b) => (a.brew.brewed_at < b.brew.brewed_at ? 1 : -1))
  return (coffeeId ? shots.find((s) => s.brew.bag?.coffee?.id === coffeeId) : undefined) ?? shots[0] ?? null
}
