import { supabase } from './supabase'
import { randomUUID } from './id'

const BUCKET = 'bag-photos'
const MAX_EDGE = 1200
const QUALITY = 0.82
const SIGNED_URL_TTL_S = 60 * 60

interface CachedUrl {
  url: string
  expiresAt: number
}

const CACHE_KEY = 'photo:urls'
/** Enough for a long shelf of coffees, and a bound on what localStorage holds. */
const MAX_CACHED = 200

/**
 * Signed URLs are valid for an hour; caching them for slightly less avoids a
 * burst of re-signing every time the Beans grid re-mounts.
 *
 * The cache outlives the page because it used to die with it: every launch
 * re-signed every photo, and since the signature is part of the URL, the
 * browser treated bytes it already held as something new and downloaded the
 * lot again. Kept across launches, the same URLs come back and nothing moves.
 */
const urlCache = new Map<string, CachedUrl>(restore())

function restore(): [string, CachedUrl][] {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    const parsed = raw ? (JSON.parse(raw) as [string, CachedUrl][]) : []
    return Array.isArray(parsed) ? parsed.filter((e) => e?.[1]?.url) : []
  } catch {
    return []
  }
}

function persist(): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify([...urlCache].slice(-MAX_CACHED)))
  } catch {
    // Private mode, or the quota is full. The in-memory cache still works.
  }
}

/**
 * Re-encodes a camera photo down to a sane size before upload. A modern phone
 * produces 3–5MB JPEGs; at 1200px on the long edge a bag photo is ~150KB and
 * indistinguishable at the sizes this app displays it.
 */
export async function compressImage(file: File): Promise<Blob> {
  // `from-image` is explicit rather than assumed: without it some browsers
  // ignore the EXIF orientation tag and a photo taken in portrait lands on
  // its side once it has been re-encoded through the canvas.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not process that image.')
    ctx.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', QUALITY),
    )
    if (!blob) throw new Error('Could not process that image.')
    return blob
  } finally {
    bitmap.close()
  }
}

/**
 * Uploads to `<user_id>/<subfolder>/<random>.jpg` and returns the stored path.
 *
 * Bags and brews share one bucket. The storage policy matches only the first
 * path segment against the caller's id, so a subfolder is free, and reusing
 * the bucket avoids recreating a policy that already works on a live project.
 */
async function uploadPhoto(file: File, subfolder = ''): Promise<string> {
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) throw new Error('You are signed out. Sign in and try again.')

  const blob = await compressImage(file)
  const path = `${userData.user.id}/${subfolder}${randomUUID()}.jpg`

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message)

  return path
}

export function uploadBagPhoto(file: File): Promise<string> {
  return uploadPhoto(file)
}

export function uploadBrewPhoto(file: File): Promise<string> {
  return uploadPhoto(file, 'brews/')
}

/**
 * Uploads an already-compressed Blob, for photos coming back off the queue.
 * They were compressed before being stored, so re-encoding them would only
 * lose quality.
 *
 * Into the folder of the account the brew was queued under, not of whoever is
 * signed in now: see the upserts in db.ts. The bucket's policy only lets an
 * account write to its own folder, so a session that is not the owner's is
 * refused here too.
 */
async function uploadBlob(blob: Blob, owner: string, subfolder = ''): Promise<string> {
  const path = `${owner}/${subfolder}${randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message)
  return path
}

export function uploadBagPhotoBlob(blob: Blob, owner: string): Promise<string> {
  return uploadBlob(blob, owner)
}

export function uploadBrewPhotoBlob(blob: Blob, owner: string): Promise<string> {
  return uploadBlob(blob, owner, 'brews/')
}

/** On the way out: a signed URL is a bearer token and outlives the session. */
export function forgetPhotoUrls(): void {
  urlCache.clear()
  try {
    localStorage.removeItem(CACHE_KEY)
  } catch {
    // Nothing to be done, and nothing that should stop a sign-out.
  }
}

/**
 * And the photos themselves, which the service worker keeps under their path
 * (vite.config.ts, the `photos` cache) for up to ninety days, where they can
 * be read back with no signature at all. The app never shows the next person
 * a path it was not given, so they could not be reached through it, but on a
 * shared computer they were a click away in the browser's own tools.
 *
 * The cost is one download of each photo the next time the same person signs
 * in, which is what the cache was for; signing out is rare enough to pay it.
 * `caches` is missing outside a secure context, which is how the dev server
 * is opened on a phone, and there is no worker there to have kept anything.
 */
export async function forgetCachedPhotos(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') await caches.delete('photos')
  } catch {
    // Nothing to be done, and nothing that should stop a sign-out.
  }
}

export async function deleteBagPhoto(path: string | null | undefined): Promise<void> {
  if (!path) return
  urlCache.delete(path)
  persist()
  await supabase.storage.from(BUCKET).remove([path])
}

export async function signedPhotoUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null

  const cached = urlCache.get(path)
  if (cached && cached.expiresAt > Date.now()) return cached.url

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_S)
  // Offline, most likely. An expired URL is still worth handing back: the
  // service worker keeps these photos under their path, so one it already
  // holds is served without the signature ever being looked at.
  if (error || !data) return cached?.url ?? null

  urlCache.set(path, {
    url: data.signedUrl,
    // Expire the cache entry well before the URL itself does.
    expiresAt: Date.now() + (SIGNED_URL_TTL_S - 300) * 1000,
  })
  persist()
  return data.signedUrl
}

/**
 * Re-signs one photo after its URL stopped working.
 *
 * A signed URL is a bearer token with an hour on it, and an <img> holding one
 * cannot renew it. The cache entry goes first, or this would hand back the
 * very URL that just failed.
 */
export async function refreshPhotoUrl(path: string): Promise<string | null> {
  urlCache.delete(path)
  return signedPhotoUrl(path)
}

/**
 * The URLs this phone already holds for a set of paths, answered on the spot.
 *
 * `signedPhotoUrls` is async even when every answer is sitting in the cache,
 * and "async" means a render goes by before the answer lands. On the Beans
 * grid that render is the one the eye catches: every photographed bag drew as
 * its generated cover for a beat and then swapped to the photo. Answering
 * from the cache synchronously lets the first render already hold the URL, so
 * coming back to the tab paints the photos straight away.
 *
 * Only unexpired entries. A stale one would usually still be served by the
 * service worker (it keeps photos by path), but the async pass that follows
 * would then replace it with a freshly signed URL, and a new `src` makes the
 * <img> fade out and back in — a flicker of its own. Better that a stale
 * photo waits on the neutral placeholder for the one round trip.
 */
export function cachedPhotoUrls(paths: (string | null | undefined)[]): Map<string, string> {
  const result = new Map<string, string>()
  const now = Date.now()
  for (const path of paths) {
    if (!path) continue
    const cached = urlCache.get(path)
    if (cached && cached.expiresAt > now) result.set(path, cached.url)
  }
  return result
}

/** Signs a batch in one round trip — used by the Beans grid and History feed. */
export async function signedPhotoUrls(
  paths: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  const wanted = new Set<string>()

  for (const path of paths) {
    if (!path) continue
    const cached = urlCache.get(path)
    if (cached && cached.expiresAt > Date.now()) result.set(path, cached.url)
    else wanted.add(path)
  }
  if (wanted.size === 0) return result

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls([...wanted], SIGNED_URL_TTL_S)
  if (error || !data) {
    // See signedPhotoUrl: an expired URL still names a photo the service
    // worker may be holding, which is what keeps pictures on screen when the
    // signal drops with the app already open. Nothing here helps a launch
    // with no connection — the coffees themselves are not cached.
    for (const path of wanted) {
      const stale = urlCache.get(path)
      if (stale) result.set(path, stale.url)
    }
    return result
  }

  for (const entry of data) {
    if (!entry.signedUrl || !entry.path) continue
    urlCache.set(entry.path, {
      url: entry.signedUrl,
      expiresAt: Date.now() + (SIGNED_URL_TTL_S - 300) * 1000,
    })
    result.set(entry.path, entry.signedUrl)
  }
  persist()
  return result
}
