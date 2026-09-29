import { useEffect, useState } from 'react'
import { createGrinder, getProfile, listGrinders } from './db'
import { METHOD_LIST } from './methods'
import type { Grinder } from './types'
import type { MethodId } from './methods'

/**
 * Someone's grinders, and which one a brew is on.
 *
 * Most people with two grinders split them by method — one for espresso, one
 * for everything else — so each grinder lists the methods it is for and the
 * Brew tab picks it without asking. Choosing another for a single brew is an
 * override on the session (`BrewSetup.grinderId`), not a change to the
 * grinder: tomorrow's espresso is back on the espresso grinder.
 *
 * Held at module level and shared, like the grind format, so a grinder added
 * in Settings is already on the Brew tab when you get back there. Each mount
 * still re-reads, because the read is cheap (cached) and signing in as
 * somebody else must not inherit the last person's grinders.
 */
let current: Grinder[] | null = null
/** Whether `current` came from a read that answered, rather than a failure. */
let known = false

/** True once the grinders have actually been read this session. */
export function grindersKnown(): boolean {
  return known
}
const listeners = new Set<(grinders: Grinder[] | null) => void>()

export function publishGrinders(grinders: Grinder[] | null) {
  current = grinders
  if (grinders === null) known = false
  for (const listen of listeners) listen(grinders)
}

/** Every grinder, retired ones included; null until the first read answers. */
export function useGrinders(): Grinder[] | null {
  const [grinders, setGrinders] = useState(current)

  useEffect(() => {
    listeners.add(setGrinders)
    listGrinders()
      .then(adoptProfileGrinder)
      .then((fresh) => {
        known = true
        publishGrinders(fresh)
      })
      .catch(() => {
        // Offline with nothing kept: carry on with whatever was known, or
        // with none — so what waits on the list (the grind note) still
        // comes, just not per grinder. A brew saved meanwhile records no
        // grinder. `known` stays false, so "none" is not mistaken for
        // "has none" by anything that would nag about it.
        if (current === null) publishGrinders([])
      })
    return () => {
      listeners.delete(setGrinders)
    }
  }, [])

  return grinders
}

/**
 * A grinder named on the profile but not yet a row becomes one.
 *
 * The schema copied every profile's grinder across when grinders became
 * rows, but a phone still on the version before can set one the old way
 * afterwards, into the profile. With no grinders at all — none retired
 * either, so this is not somebody who removed theirs — that name is taken
 * as their grinder, for every method, the same as the copy did.
 */
async function adoptProfileGrinder(grinders: Grinder[]): Promise<Grinder[]> {
  if (grinders.length > 0) return grinders
  // The Brew tab and its save sheet read grinders at the same moment; one
  // adoption between them, or the grinder is created twice.
  adopting ??= (async () => {
    const name = (await getProfile().catch(() => null))?.default_grinder?.trim()
    if (!name) return grinders
    await createGrinder({ name, methods: METHOD_LIST.map((m) => m.id) })
    return listGrinders()
  })().finally(() => {
    adopting = null
  })
  return adopting
}
let adopting: Promise<Grinder[]> | null = null

/** The grinders still in use, oldest first. */
export function activeGrinders(grinders: Grinder[] | null): Grinder[] {
  return (grinders ?? []).filter((grinder) => !grinder.retired_at)
}

/**
 * The grinder a brew of this method is on.
 *
 * The one chosen for this brew, if it is still in use; otherwise the one that
 * lists the method; otherwise the first that lists no methods (a grinder for
 * "everything else"); otherwise the first there is. Null only with none at
 * all. Never "none of them" when there are grinders: a method nobody assigned
 * still gets ground on something, and a guess the Brew tab shows and lets you
 * change is better than a brew that silently records nothing.
 */
export function grinderFor(
  method: MethodId,
  grinders: Grinder[] | null,
  chosen: string | null | undefined,
): Grinder | null {
  const active = activeGrinders(grinders)
  return (
    (chosen && active.find((grinder) => grinder.id === chosen)) ||
    active.find((grinder) => grinder.methods.includes(method)) ||
    active.find((grinder) => grinder.methods.length === 0) ||
    active[0] ||
    null
  )
}
