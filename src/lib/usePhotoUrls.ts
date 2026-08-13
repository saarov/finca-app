import { useEffect, useState } from 'react'
import { signedPhotoUrls } from './storage'

/** Signs a set of storage paths in one round trip and re-signs when they change. */
export function usePhotoUrls(paths: (string | null | undefined)[]): Map<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map())
  const key = paths.filter(Boolean).join('|')

  useEffect(() => {
    let active = true
    const wanted = key ? key.split('|') : []
    if (wanted.length === 0) {
      setUrls(new Map())
      return
    }
    signedPhotoUrls(wanted).then((result) => {
      if (active) setUrls(result)
    })
    return () => {
      active = false
    }
  }, [key])

  return urls
}
