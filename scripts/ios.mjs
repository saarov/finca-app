#!/usr/bin/env node
/**
 * Gets the iOS app ready to run from Xcode, in one of two modes.
 *
 *   npm run ios       production: the app loads https://fincacafe.casa
 *   npm run ios:dev   development: the app loads the Vite server on this Mac
 *
 * Either way it ends by opening the project in Xcode, where ▶ (Run) puts the
 * app on the phone plugged in or paired over Wi-Fi.
 *
 * Why a script rather than `cap sync`: the two modes differ in one place
 * Capacitor's config cannot reach. Production declares app-bound domains in
 * Info.plist — WKWebView only runs a service worker for an app that does,
 * and without one the app cannot open offline. But declaring them also stops
 * Capacitor's bridge, and with it the Bluetooth plugin, from reaching any
 * page outside them, which the Mac's LAN address is. So development takes
 * the key out and production puts it back.
 *
 * That leaves Info.plist modified in git while the app is in development
 * mode. Both build-id.mjs and release.mjs ignore that one file, because
 * neither mode reaches the web build; `npm run ios` puts it back.
 *
 * Re-signing: an app installed with a free Apple ID stops opening seven days
 * after it was installed. Running it from Xcode again (`npm run ios`, ▶)
 * re-signs it for another seven; nothing on the phone is lost.
 */
import { execSync, spawnSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLIST = path.join(ROOT, 'ios/App/App/Info.plist')
const BOUND_DOMAINS = ['fincacafe.casa', 'your-project-ref.supabase.co']

const dev = process.argv.includes('--dev')
const open = process.argv.includes('--open')

function lanAddress() {
  // The interface a phone on the same Wi-Fi can reach: IPv4, not loopback.
  // en0 first, because on a Mac that is the Wi-Fi.
  const all = networkInterfaces()
  const order = ['en0', ...Object.keys(all).filter((name) => name !== 'en0')]
  for (const name of order) {
    for (const net of all[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address
    }
  }
  return null
}

const env = { ...process.env }
if (dev) {
  const ip = lanAddress()
  if (!ip) {
    console.error('No LAN address found. Is this Mac on Wi-Fi?')
    process.exit(1)
  }
  env.FINCA_IOS_DEV = `http://${ip}:5173`
} else {
  delete env.FINCA_IOS_DEV
}

const sync = spawnSync('npx', ['cap', 'sync', 'ios'], { cwd: ROOT, env, stdio: 'inherit' })
if (sync.status !== 0) process.exit(sync.status ?? 1)

const plutil = (args) => execSync(`plutil ${args} "${PLIST}"`, { stdio: ['ignore', 'pipe', 'pipe'] })
try {
  plutil('-remove WKAppBoundDomains')
} catch {
  // Already absent.
}
if (!dev) plutil(`-insert WKAppBoundDomains -json '${JSON.stringify(BOUND_DOMAINS)}'`)

console.log(
  dev
    ? `\nThe app will load ${env.FINCA_IOS_DEV} — keep \`npm run dev\` running.\n` +
        'Run `npm run ios` before shipping, to point it back at fincacafe.casa.'
    : '\nThe app will load https://fincacafe.casa.',
)

if (open) {
  const hasXcode = spawnSync('xcodebuild', ['-version'], { stdio: 'ignore' }).status === 0
  if (!hasXcode) {
    console.log(
      '\nXcode is not installed (only the Command Line Tools are). Install it from the App Store,\n' +
        'then: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer',
    )
    process.exit(0)
  }
  spawnSync('npx', ['cap', 'open', 'ios'], { cwd: ROOT, stdio: 'inherit' })
}
