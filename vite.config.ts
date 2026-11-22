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
        // Brews and coffees live in Supabase and must never be served stale
        // from the cache. Photos are the one exception below, and they are an
        // exception because they cannot go stale.
        //
        // /about is a static page of its own (public/about/index.html), the one
        // search engines read. Without it here an installed phone would answer
        // that address with the app shell, which bounces it to the Brew tab.
        // The precached copy still serves it offline; this only stops the
        // fallback from standing in for it.
        navigateFallbackDenylist: [/^\/auth\/v1/, /^\/rest\/v1/, /^\/about(\/|$)/],
        runtimeCaching: [
          {
            /*
             * Bag and brew photos, kept under their path rather than their
             * signature.
             *
             * A signed URL carries an hour-long token, so the same photo
             * arrives under a different URL every time the app is launched —
             * a different cache key, and a fresh download of bytes the phone
             * already had. Storage objects are written once under a random
             * name and never rewritten, so one entry per path is exactly
             * right. A photo the phone has already fetched is then answered
             * from it even under a signature that has since expired.
             */
            urlPattern: ({ url }) => url.pathname.startsWith('/storage/v1/object/sign/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'photos',
              plugins: [
                {
                  cacheKeyWillBeUsed: async ({ request }) => {
                    const url = new URL(request.url)
                    return url.origin + url.pathname
                  },
                },
              ],
              // Only actual photos. An expired URL answers 400, and caching
              // that under the path would break the picture until it aged out.
              cacheableResponse: { statuses: [200] },
              // Enough for a long shelf of coffees without letting a phone
              // hold every bag it has ever seen.
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: true,
    fs: {
      /*
       * The dev server answers for any file under the project root that this
       * list does not name, so local credentials files are refused by name.
       *
       * Setting `deny` replaces Vite's own list rather than adding to it, so
       * the first four entries are its defaults, restated. `*.local` is the
       * one that matters: every credentials file here ends that way (§7,
       * Accounts), and so does the announcement's send log, which is a list
       * of people's addresses. Vite still reads .env.local itself; this is
       * only about what it will hand to a request.
       *
       * A deny list fails open, so a secret under any other name would be
       * served. Keep to `*.local`.
       */
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '*.local', '**/.vercel/**', '**/.claude/**'],
    },
  },
})
