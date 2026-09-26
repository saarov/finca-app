/**
 * The last answer the server gave, kept so the app has something to show when
 * it cannot ask again.
 *
 * Only reads live here, and only ever as a fallback: a request that reaches
 * Supabase always wins, and what it returns replaces what is kept. So this
 * cannot serve a stale brew to someone with a connection — it can only stop
 * an empty screen from being the whole experience of opening the app on the
 * underground.
 *
 * Its own database rather than the queue's, so bumping one cannot break the
 * other. The queue holds work that has not happened yet and losing it would
 * lose a brew; this holds a copy of what the server already knows, and can be
 * thrown away at any time without costing anything.
 */

const DB_NAME = 'finca-reads'
const DB_VERSION = 1
const STORE = 'reads'

/**
 * Whose answers these are.
 *
 * Kept as a key prefix rather than as a database per person, so signing in as
 * someone else cannot show their shelf even for the moment before the network
 * answers. Nothing is kept at all while signed out.
 */
let owner: string | null = null

export function setCacheOwner(userId: string | null): void {
  owner = userId
}

/** For the in-memory bridges that must be scoped the same way (Brew tab). */
export function cacheOwner(): string | null {
  return owner
}

function scoped(key: string): string | null {
  return owner ? `${owner}:${key}` : null
}

interface Entry {
  key: string
  /** Wrapped, so a cached `null` is distinguishable from nothing cached. */
  value: unknown
  savedAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' })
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

/** Keeps one answer. Failures are swallowed: a cache that cannot write is not an error. */
export async function remember(key: string, value: unknown): Promise<void> {
  const scopedKey = scoped(key)
  if (!scopedKey) return
  try {
    const entry: Entry = { key: scopedKey, value, savedAt: Date.now() }
    await withStore('readwrite', (store) => store.put(entry))
  } catch {
    // No quota, or private mode. The app works, it just will not work offline.
  }
}

/** The kept answer, or null if there is none. `{ value }` so a cached null survives. */
export async function recall(key: string): Promise<{ value: unknown } | null> {
  const scopedKey = scoped(key)
  if (!scopedKey) return null
  try {
    const entry = await withStore<Entry | undefined>('readonly', (store) => store.get(scopedKey))
    return entry ? { value: entry.value } : null
  } catch {
    return null
  }
}

/** Everything, on the way out. One person's shelf is not the next one's. */
export async function forgetAll(): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.clear())
  } catch {
    // Nothing to be done, and nothing that should stop a sign-out.
  }
}
