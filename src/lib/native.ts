/**
 * The iOS app's native side, as the page sees it.
 *
 * In the app, Capacitor injects `window.Capacitor` before the page runs: a
 * list of the native plugins it has (`PluginHeaders`) and a way to call them
 * (`nativePromise`). Finca's own plugins — haptics and the Live Activity, in
 * `ios/App/App/` — are called through it directly rather than through
 * `@capacitor/core`'s `registerPlugin`, which does the same thing in about
 * 8 KB (3.5 KB gzipped) that the main bundle would then carry for every phone,
 * nearly all of them not the app. Small, but two plugins and five methods
 * do not need it. The Bluetooth plugin still uses the library, in its own
 * lazily loaded chunk, because it needs the Web Bluetooth fallback that comes
 * with it.
 *
 * Every call asks first whether the plugin and the method are there, and does
 * nothing when they are not. That covers a browser, and it covers the app
 * being older than the page: the app loads the live site, so a deploy reaches
 * it before the matching native code does — an app installed before the
 * plugins existed just goes without until it is next run from Xcode.
 */

interface PluginHeader {
  name: string
  methods: { name: string }[]
}

interface Bridge {
  isNativePlatform?: () => boolean
  PluginHeaders?: PluginHeader[]
  nativePromise?: (plugin: string, method: string, options?: unknown) => Promise<unknown>
}

function bridge(): Bridge | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { Capacitor?: Bridge }).Capacitor ?? null
}

/** Whether this is the iOS app rather than a browser. */
export function nativeApp(): boolean {
  return Boolean(bridge()?.isNativePlatform?.())
}

/** Whether the app has this plugin method — see the note at the top. */
export function hasNative(plugin: string, method: string): boolean {
  const cap = bridge()
  if (!cap?.nativePromise || !cap.isNativePlatform?.()) return false
  return Boolean(cap.PluginHeaders?.find((p) => p.name === plugin)?.methods.some((m) => m.name === method))
}

/**
 * Calls a native plugin method, or resolves to undefined without one. Rejects
 * only when the native side was there and refused.
 */
export async function callNative<T = unknown>(
  plugin: string,
  method: string,
  options?: Record<string, unknown>,
): Promise<T | undefined> {
  if (!hasNative(plugin, method)) return undefined
  return (await bridge()!.nativePromise!(plugin, method, options ?? {})) as T
}
