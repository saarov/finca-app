import { randomUUID } from './id'
import type { BagInput, BrewInput, CoffeeInput } from './types'

/**
 * A holding pen for brews that could not reach the server.
 *
 * The point is narrow: you have just spent four minutes making coffee, and a
 * weak signal in the kitchen should not throw that away. A failed save is
 * kept locally and replayed later.
 *
 * IndexedDB rather than localStorage because photos are Blobs, and a
 * base64 photo would eat the 5MB string quota after a handful of brews.
 *
 * Every queued record carries an id generated on the client, and replay
 * inserts with that id and ignores duplicates. So a save that actually
 * reached the server but failed on the way back is replayed harmlessly
 * instead of producing a second copy of the same brew.
 */

const DB_NAME = 'brew-journal'
const DB_VERSION = 1
const STORE = 'pending'

export interface PendingBrew {
  /** Also the brew's primary key, which is what makes replay idempotent. */
  id: string
  brew: BrewInput & { id: string }
  /** A coffee created inline during the same save, queued with its brew. */
  coffee?: CoffeeInput & { id: string }
  /** The bag of that coffee the brew belongs to. */
  bag?: BagInput & { id: string }
  coffeePhoto?: Blob
  brewPhoto?: Blob
  /** Set once the photo has been uploaded, so a retry does not upload twice. */
  uploadedBrewPhotoPath?: string | null
  uploadedCoffeePhotoPath?: string | null
  queuedAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export function newBrewId(): string {
  return randomUUID()
}

export async function enqueue(item: Omit<PendingBrew, 'queuedAt'>): Promise<void> {
  await withStore('readwrite', (store) => store.put({ ...item, queuedAt: Date.now() }))
}

export async function listPending(): Promise<PendingBrew[]> {
  const all = await withStore<PendingBrew[]>('readonly', (store) => store.getAll())
  return all.sort((a, b) => a.queuedAt - b.queuedAt)
}

export async function countPending(): Promise<number> {
  try {
    return await withStore<number>('readonly', (store) => store.count())
  } catch {
    // Private browsing can refuse IndexedDB outright.
    return 0
  }
}

export async function updatePending(item: PendingBrew): Promise<void> {
  await withStore('readwrite', (store) => store.put(item))
}

export async function removePending(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id))
}

/**
 * Whether a failure is worth retrying.
 *
 * Only connectivity problems go in the queue. A rejected row — a bad value, a
 * policy violation — would never succeed however often it were replayed, and
 * queueing it would hide the error behind a spinner forever.
 */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const message = error instanceof Error ? error.message : String(error ?? '')
  return /failed to fetch|networkerror|network request failed|load failed|timeout/i.test(message)
}
