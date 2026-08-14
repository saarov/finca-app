import { supabase } from './supabase'
import { randomUUID } from './id'

const BUCKET = 'bag-photos'
const MAX_EDGE = 1200
const QUALITY = 0.82
const SIGNED_URL_TTL_S = 60 * 60

/**
 * Signed URLs are valid for an hour; caching them for slightly less avoids a
 * burst of re-signing every time the Beans grid re-mounts.
 */
const urlCache = new Map<string, { url: string; expiresAt: number }>()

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
 */
async function uploadBlob(blob: Blob, subfolder = ''): Promise<string> {
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) throw new Error('You are signed out. Sign in and try again.')

  const path = `${userData.user.id}/${subfolder}${randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message)
  return path
}

export function uploadBagPhotoBlob(blob: Blob): Promise<string> {
  return uploadBlob(blob)
}

export function uploadBrewPhotoBlob(blob: Blob): Promise<string> {
  return uploadBlob(blob, 'brews/')
}

export async function deleteBagPhoto(path: string | null | undefined): Promise<void> {
  if (!path) return
  urlCache.delete(path)
  await supabase.storage.from(BUCKET).remove([path])
}

export async function signedPhotoUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null

  const cached = urlCache.get(path)
  if (cached && cached.expiresAt > Date.now()) return cached.url

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_S)
  if (error || !data) return null

  urlCache.set(path, {
    url: data.signedUrl,
    // Expire the cache entry well before the URL itself does.
    expiresAt: Date.now() + (SIGNED_URL_TTL_S - 300) * 1000,
  })
  return data.signedUrl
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
  if (error || !data) return result

  for (const entry of data) {
    if (!entry.signedUrl || !entry.path) continue
    urlCache.set(entry.path, {
      url: entry.signedUrl,
      expiresAt: Date.now() + (SIGNED_URL_TTL_S - 300) * 1000,
    })
    result.set(entry.path, entry.signedUrl)
  }
  return result
}
