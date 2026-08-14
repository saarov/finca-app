import { useCallback, useEffect, useState } from 'react'
import { upsertBagIgnoringDuplicate, upsertBrewIgnoringDuplicate } from './db'
import { uploadBagPhotoBlob, uploadBrewPhotoBlob } from './storage'
import {
  countPending,
  isNetworkError,
  listPending,
  removePending,
  updatePending,
  type PendingBrew,
} from './queue'

/**
 * Replays queued brews.
 *
 * Runs on start, whenever the browser says it is back online, and on demand.
 * Each step records its result back into the queued record before moving on,
 * so a run interrupted halfway does not repeat the work it already did — an
 * uploaded photo is not uploaded twice, and a written row is not written
 * twice.
 */
async function syncOne(item: PendingBrew): Promise<void> {
  let record = item

  const bag = record.bag
  if (bag) {
    if (record.bagPhoto && record.uploadedBagPhotoPath === undefined) {
      const path = await uploadBagPhotoBlob(record.bagPhoto)
      record = { ...record, uploadedBagPhotoPath: path }
      await updatePending(record)
    }
    await upsertBagIgnoringDuplicate({
      ...bag,
      photo_path: record.uploadedBagPhotoPath ?? bag.photo_path ?? null,
    })
  }

  if (record.brewPhoto && record.uploadedBrewPhotoPath === undefined) {
    const path = await uploadBrewPhotoBlob(record.brewPhoto)
    record = { ...record, uploadedBrewPhotoPath: path }
    await updatePending(record)
  }

  await upsertBrewIgnoringDuplicate({
    ...record.brew,
    photo_path: record.uploadedBrewPhotoPath ?? record.brew.photo_path ?? null,
  })

  await removePending(record.id)
}

export interface SyncResult {
  synced: number
  remaining: number
}

export async function flushQueue(): Promise<SyncResult> {
  const pending = await listPending()
  let synced = 0

  for (const item of pending) {
    try {
      await syncOne(item)
      synced += 1
    } catch (error) {
      // Still offline: stop and keep the rest for the next attempt.
      if (isNetworkError(error)) break
      // Rejected on its merits — replaying will never help, and holding it
      // forever would be worse than dropping it with a note in the console.
      console.warn('Dropping a queued brew the server refused:', error)
      await removePending(item.id)
    }
  }

  return { synced, remaining: await countPending() }
}

/** Pending count, kept current, with a manual retry. */
export function usePendingSync() {
  const [pending, setPending] = useState(0)
  const [syncing, setSyncing] = useState(false)

  const refresh = useCallback(async () => {
    setPending(await countPending())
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
