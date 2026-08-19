import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

/**
 * The version shown in Settings comes from package.json, so `npm run release`
 * is the only place it is ever typed.
 *
 * The commit is stamped alongside it because this is a PWA: a phone can be
 * running a service worker built weeks ago, and "v1.0" alone would not say
 * so. Vercel hands the sha over as an env var; locally git knows it. Neither
 * is required — a checkout without git history still builds.
 */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

function commit(): string {
  // `npm run deploy` computes this before uploading, because Vercel's build
  // container gets the source without any git history to read.
  const fromDeploy = process.env.FINCA_BUILD
  if (fromDeploy) return fromDeploy
  try {
    return execSync('node scripts/build-id.mjs', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  } catch {
    return 'dev'
  }
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(commit()),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      /*
       * A new worker installs and then waits. src/lib/appUpdate.ts decides
       * when it takes over, which is the only way to keep a reload out of the
       * middle of a brew — `autoUpdate` claims the page the moment it
       * installs, swapping the precache under whatever is running.
       */
      registerType: 'prompt',
      // Registration moves there too: the snippet the plugin injects registers
      // the worker on load and then never asks it anything again.
      injectRegister: null,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Finca',
        short_name: 'Finca',
        description: 'A personal coffee brewing assistant and journal.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f7f4ef',
        theme_color: '#f7f4ef',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Data lives in Supabase and must never be served stale from the cache.
        navigateFallbackDenylist: [/^\/auth\/v1/, /^\/rest\/v1/],
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: true,
  },
})
