import { useCallback, useEffect, useState } from 'react'
import {
  upsertBagIgnoringDuplicate,
  upsertBrewIgnoringDuplicate,
  upsertCoffeeIgnoringDuplicate,
} from './db'
import { uploadBagPhotoBlob, uploadBrewPhotoBlob } from './storage'
import {
  adoptUnowned,
  countPending,
  isNetworkError,
  listPending,
  removePending,
  updatePending,
  type PendingBrew,
} from './queue'
import { cacheOwner } from './readCache'

/**
 * Replays queued brews.
 *
 * Runs on start, whenever the browser says it is back online, and on demand.
 * Each step records its result back into the queued record before moving on,
 * so a run interrupted halfway does not repeat the work it already did — an
 * uploaded photo is not uploaded twice, and a written row is not written
 * twice.
 */
async function syncOne(item: PendingBrew, owner: string): Promise<void> {
  let record = item

  const coffee = record.coffee
  if (coffee) {
    if (record.coffeePhoto && record.uploadedCoffeePhotoPath === undefined) {
      const path = await uploadBagPhotoBlob(record.coffeePhoto, owner)
      record = { ...record, uploadedCoffeePhotoPath: path }
      await updatePending(record)
    }
    await upsertCoffeeIgnoringDuplicate(
      { ...coffee, photo_path: record.uploadedCoffeePhotoPath ?? coffee.photo_path ?? null },
      owner,
    )
  }

  // The bag comes after the coffee it points at.
  if (record.bag) await upsertBagIgnoringDuplicate(record.bag, owner)

  if (record.brewPhoto && record.uploadedBrewPhotoPath === undefined) {
    const path = await uploadBrewPhotoBlob(record.brewPhoto, owner)
    record = { ...record, uploadedBrewPhotoPath: path }
    await updatePending(record)
  }

  await upsertBrewIgnoringDuplicate(
    { ...record.brew, photo_path: record.uploadedBrewPhotoPath ?? record.brew.photo_path ?? null },
    owner,
  )

  await removePending(record.id)
}

export interface SyncResult {
  synced: number
  remaining: number
}

/**
 * Sends what the signed-in account has waiting, and only that.
 *
 * A record is replayed for the account that queued it or not at all. Someone
 * else's stay exactly where they are, uncounted and untouched, until their
 * owner signs in on this phone again.
 *
 * Who is signed in can change while this runs (a sign-out, a session that
 * ends), so the loop asks again before each record and after each failure.
 * The second matters as much as the first: a request already on its way when
 * the account changes is refused by the database, and a refusal is otherwise
 * taken to mean the row is bad and the record dropped. That one is not bad,
 * only early for its owner's next sign-in, so it stays.
 */
async function flush(): Promise<SyncResult> {
  const owner = cacheOwner()
  if (!owner) return { synced: 0, remaining: 0 }

  await adoptUnowned(owner)
  const pending = await listPending(owner)
  let synced = 0

  for (const item of pending) {
    if (cacheOwner() !== owner) break
    try {
      await syncOne(item, owner)
      synced += 1
    } catch (error) {
      // Still offline: stop and keep the rest for the next attempt.
      if (isNetworkError(error)) break
      if (cacheOwner() !== owner) break
      // Rejected on its merits — replaying will never help, and holding it
      // forever would be worse than dropping it with a note in the console.
      console.warn('Dropping a queued brew the server refused:', error)
      await removePending(item.id)
    }
  }

  return { synced, remaining: await countPending(owner) }
}

/**
 * One run at a time. Coming back online and coming back into view arrive
 * together more often than not, and sign-out now asks as well; two runs over
 * the same record would each upload its photo.
 */
let flushing: Promise<SyncResult> | null = null

export function flushQueue(): Promise<SyncResult> {
  flushing ??= flush().finally(() => {
    flushing = null
  })
  return flushing
}

/** Pending count, kept current, with a manual retry. */
export function usePendingSync() {
  const [pending, setPending] = useState(0)
  const [syncing, setSyncing] = useState(false)

  const refresh = useCallback(async () => {
    setPending(await countPending(cacheOwner()))
  }, [])

  const sync = useCallback(async () => {
    setSyncing(true)
    try {
      const { remaining } = await flushQueue()
      setPending(remaining)
    } finally {
      setSyncing(false)
    }
  }, [])

  useEffect(() => {
    void sync()
    const onOnline = () => void sync()
    const onVisible = () => {
      if (!document.hidden) void sync()
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [sync])

  return { pending, syncing, sync, refresh }
}
