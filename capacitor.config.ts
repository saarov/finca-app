import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The iOS app: Finca in a native shell, for the one thing Safari cannot do —
 * talk to a Bluetooth scale. Everything else is the web app, unchanged.
 *
 * It loads the live site rather than a copy of the build bundled inside it.
 * That is what keeps it on the same footing as the PWA: `npm run deploy`
 * reaches the app exactly as it reaches the home-screen icon, through the
 * service worker and `lib/appUpdate.ts`, with no rebuild in Xcode. Xcode is
 * needed only for native changes and for the weekly re-signing a free Apple
 * developer account asks for.
 *
 * Two modes, chosen by `scripts/ios.mjs`:
 *
 * - Production: https://fincacafe.casa, with navigation limited to the
 *   app-bound domains in Info.plist. WKWebView only runs service workers for
 *   an app that declares those, so without them the app could not open
 *   offline — and the read cache and the write queue both assume it can.
 * - Development (`FINCA_IOS_DEV` set): the Vite server on the Mac's LAN
 *   address, so a change can be tried on the phone before it ships. App-bound
 *   domains are off, because they would also stop Capacitor's bridge — and so
 *   the Bluetooth plugin — from reaching a page outside them.
 */
const dev = process.env.FINCA_IOS_DEV

const config: CapacitorConfig = {
  appId: 'casa.fincacafe.app',
  appName: 'Finca',
  // Required, and never shown: see native/www/index.html.
  webDir: 'native/www',
  backgroundColor: '#f7f4ef',
  server: dev
    ? { url: dev, cleartext: true }
    : { url: 'https://fincacafe.casa', errorPath: 'offline.html' },
  ios: {
    // The web app already pads itself with env(safe-area-inset-*), as it does
    // as a home-screen app; letting iOS inset the web view too would pad twice.
    contentInset: 'never',
    limitsNavigationsToAppBoundDomains: !dev,
  },
  plugins: {
    BluetoothLe: {
      displayStrings: {
        scanning: 'Looking for your scale…',
        cancel: 'Cancel',
        availableDevices: 'Scales nearby',
        noDeviceFound: 'No scale found. Is it switched on?',
      },
    },
  },
}

export default config
