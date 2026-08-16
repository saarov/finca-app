import { useEffect, useState } from 'react'

/**
 * True only the first time a given list finishes loading in this session.
 *
 * Entrance choreography earns its keep once. Re-running it every time a tab
 * is revisited turns a flourish into a stutter the user has to sit through to
 * read their own data, so each list animates on its first arrival and renders
 * flat from then on. The record is module-level rather than state because it
 * has to outlive the component — switching tabs unmounts the route.
 *
 * Deliberately not persisted: a fresh launch is a reasonable place to see the
 * app introduce itself again.
 */
const painted = new Set<string>()

export function useFirstPaint(key: string, ready: boolean): boolean {
  // Captured at mount, before `ready` can flip, so a list that arrives later
  // still counts as this mount's first paint.
  const [isFirst] = useState(() => !painted.has(key))

  useEffect(() => {
    if (ready && isFirst) painted.add(key)
  }, [ready, isFirst, key])

  return isFirst && ready
}
