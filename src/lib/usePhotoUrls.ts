import { useEffect, useMemo, useState } from 'react'
import { cachedPhotoUrls, signedPhotoUrls } from './storage'

export interface PhotoUrls {
  /** Path → signed URL, for every path that has one yet. */
  urls: Map<string, string>
  /**
   * Whether signing has finished for the current set of paths.
   *
   * Until it has, a path with no URL is a photo *on its way*, not a coffee
   * without one — and the difference is the whole point. A caller that
   * treated "no URL yet" as "no photo" drew the generated cover for every
   * photographed bag and then swapped it out a moment later, which is exactly
   * the flash this flag exists to prevent. Once settled, a path still missing
   * from `urls` genuinely could not be signed, and a fallback is honest.
   */
  settled: boolean
}

/**
 * Signs a set of storage paths in one round trip and re-signs when they change.
 *
 * The first render is answered from the URLs already cached on the phone, so
 * a screen that has shown these photos before shows them again on its very
 * first frame; the network pass then fills in whatever the cache lacked.
 */
export function usePhotoUrls(paths: (string | null | undefined)[]): PhotoUrls {
  const key = paths.filter(Boolean).join('|')
  // Keyed by the set it answers, so a result for an older set (the search
  // box narrowing the grid, say) is never mistaken for one for this set.
  const [resolved, setResolved] = useState<{ key: string; urls: Map<string, string> } | null>(null)

  const known = useMemo(() => cachedPhotoUrls(key ? key.split('|') : []), [key])

  useEffect(() => {
    if (!key) return
    let active = true
    signedPhotoUrls(key.split('|')).then((urls) => {
      if (active) setResolved({ key, urls })
    })
    return () => {
      active = false
    }
  }, [key])

  if (!key) return { urls: known, settled: true }
  if (resolved?.key === key) return { urls: resolved.urls, settled: true }
  return { urls: known, settled: false }
}
