import { nativeApp } from './native'

/**
 * Where this page is running: the iOS app, Finca added to the Home Screen, or
 * a plain browser tab.
 *
 * It matters most at the moment of signing up. On an iPhone the Home Screen
 * app and Safari keep separate storage, and every emailed link opens in
 * Safari, so the confirmation link signs the new account in where the person
 * is not: in a Safari tab, while the app they signed up in is still on the
 * sign-in screen. Nothing a page does can open the Home Screen app for them
 * (iOS has no link for it), so the most the app can do is know where they
 * began and say "go back there" — which is what this is for, and why sign-up
 * records it (auth.tsx).
 *
 * The iOS app counts first: its web view reports neither standalone signal.
 */
export type AppKind = 'ios-app' | 'home-screen' | 'browser'

export function appKind(): AppKind {
  if (typeof window === 'undefined') return 'browser'
  if (nativeApp()) return 'ios-app'
  if (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  ) {
    return 'home-screen'
  }
  return 'browser'
}

/** Whether this is a phone or tablet, rather than a computer. */
export function onPhone(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  // iPadOS reports itself as a Mac, and is only separable by touch points.
  const iPadAsMac = /macintosh/i.test(ua) && navigator.maxTouchPoints > 1
  return /iphone|ipod|ipad|android/i.test(ua) || iPadAsMac
}
