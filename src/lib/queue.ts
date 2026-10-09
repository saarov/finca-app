import { randomUUID } from './id'
import { cacheOwner } from './readCache'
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
 *
 * Every record also carries the account it was saved under, and that is the
 * only account it is ever sent to. The queue outlives a sign-out on purpose
 * (the brew is not on the server yet, so this phone is the only place it
 * exists), which means it can be sitting here when somebody else signs in.
 * It used to be replayed for whoever that was: one person's brew, notes and
 * photo written into the next person's journal, and gone from its owner's.
 * Now a record waits for its own account, however many others come and go,
 * and everything that reads the queue asks for one account's part of it.
 */

const DB_NAME = 'brew-journal'
const DB_VERSION = 1
const STORE = 'pending'

export interface PendingBrew {
  /** Also the brew's primary key, which is what makes replay idempotent. */
  id: string
  /**
   * The account that saved it. Missing only on a record queued by a version
   * from before records had owners; see `adoptUnowned`.
   */
  userId?: string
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

/**
 * The owner comes from the same place the read cache takes it: set from the
 * session before anything renders, known without a request, and so still
 * known in the one situation the queue exists for.
 */
export async function enqueue(item: Omit<PendingBrew, 'queuedAt' | 'userId'>): Promise<void> {
  const userId = cacheOwner()
  if (!userId) throw new Error('You are signed out. Sign in and try again.')
  await withStore('readwrite', (store) => store.put({ ...item, userId, queuedAt: Date.now() }))
}

/** One account's queued brews, oldest first. */
export async function listPending(userId: string): Promise<PendingBrew[]> {
  const all = await withStore<PendingBrew[]>('readonly', (store) => store.getAll())
  return all.filter((item) => item.userId === userId).sort((a, b) => a.queuedAt - b.queuedAt)
}

/**
 * How many of the queued brews are this account's.
 *
 * Read in full and counted, rather than `store.count()`, because the store
 * may hold someone else's and "2 brews still to send" about another person's
 * brews is both wrong and none of this one's business. The queue is empty
 * nearly always and a handful of records at its fullest.
 */
export async function countPending(userId: string | null): Promise<number> {
  if (!userId) return 0
  try {
    return (await listPending(userId)).length
  } catch {
    // Private browsing can refuse IndexedDB outright.
    return 0
  }
}

/** Runs `visit` over every queued record in one transaction. */
async function eachPending(visit: (cursor: IDBCursorWithValue) => void): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const request = tx.objectStore(STORE).openCursor()
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        visit(cursor)
        cursor.continue()
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/**
 * Gives the records nobody owns to the account that is signed in.
 *
 * A brew queued by a version from before records had owners says nothing
 * about whose it is. On a phone one person uses, which is nearly every phone
 * this runs on, it is theirs, and the other choice — never sending it — loses
 * a real brew for certain to guard against a mix-up that needs two accounts
 * on one phone and a save that was still waiting when the first signed out.
 * So the first account to open the app after the update takes them, once;
 * from then on every record has an owner and this finds nothing to do.
 */
export async function adoptUnowned(userId: string): Promise<void> {
  await eachPending((cursor) => {
    const record = cursor.value as PendingBrew
    if (!record.userId) cursor.update({ ...record, userId })
  })
}

/**
 * Drops one account's queued brews: for an account that has just been
 * deleted, whose brews have nowhere left to go.
 */
export async function forgetPending(userId: string): Promise<void> {
  try {
    await eachPending((cursor) => {
      if ((cursor.value as PendingBrew).userId === userId) cursor.delete()
    })
  } catch {
    // Nothing to be done, and nothing that should stop an account being closed.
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
