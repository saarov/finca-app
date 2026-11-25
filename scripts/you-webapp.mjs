#!/usr/bin/env node
/**
 * Fetches a Sanremo YOU's own web app off the machine, and lists every
 * command its code sends: the way to find out whether the machine's
 * extraction profiles (pre-infusion, infusion and post-infusion pressures)
 * can be read or written over Wi-Fi, which nothing published says.
 *
 * The Wi-Fi module serves the page Sanremo's app opens in a web view, and
 * AlphaJack's notes on the Cube found that page to be the whole
 * specification: every request the machine understands is in its JavaScript.
 * So this saves the page and everything it loads into
 * `.shots/you-webapp/<address>/` (gitignored, never built, never run: the
 * files are read, as text), then prints each `key=` number and `/api/` path
 * the code mentions, with the line around it, for a person to read.
 *
 * It only reads. GETs of the page and its own files, nothing posted, so the
 * machine is not touched; run it with the Mac on the same Wi-Fi as the
 * machine:
 *
 *     node scripts/you-webapp.mjs 192.168.1.40
 *
 * The module resets connections to paths it does not know and answers one
 * request at a time, so files are fetched one after another, and a failure
 * on one is noted and the rest carry on.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const host = process.argv[2]
if (!host || !/^[\w.-]+(:\d+)?$/.test(host)) {
  console.error('Usage: node scripts/you-webapp.mjs <machine address>, e.g. 192.168.1.40')
  process.exit(1)
}
const root = new URL(`http://${host}/`)
const out = path.join('/path/to/finca/.shots/you-webapp', host.replace(/[^\w.-]/g, '_'))
await mkdir(out, { recursive: true })

const fetched = new Map()
async function get(url) {
  if (fetched.has(url.href)) return fetched.get(url.href)
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    const text = await response.text()
    console.log(`${response.status} ${url.pathname}${response.redirected ? ` (from ${url.pathname} → ${new URL(response.url).pathname})` : ''}`)
    const name = new URL(response.url).pathname.replace(/^\/+/, '') || 'index.html'
    const file = path.join(out, name.replace(/\.\./g, '_'))
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, text)
    const result = { text, url: new URL(response.url) }
    fetched.set(url.href, result)
    return result
  } catch (error) {
    console.log(`  failed ${url.pathname}: ${error.cause?.code ?? error.message}`)
    fetched.set(url.href, null)
    return null
  }
}

const page = await get(root)
if (!page) {
  console.error('\nNothing answered. Is this Mac on the same Wi-Fi as the machine, and is the address right?')
  process.exit(1)
}

// The page's own scripts and stylesheets, and any further pages it links to
// on the machine (the module's app is a handful of files, not a site).
const queue = [page]
const sources = []
while (queue.length > 0) {
  const current = queue.shift()
  sources.push(current)
  const refs = [...current.text.matchAll(/(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi)].map((m) => m[1])
  for (const ref of refs) {
    if (/^(https?:)?\/\//i.test(ref) || ref.startsWith('data:') || ref.startsWith('mailto:')) continue
    const url = new URL(ref, current.url)
    if (url.host !== root.host || fetched.has(url.href)) continue
    if (!/\.(js|html?|css|json)$/i.test(url.pathname)) continue
    const next = await get(url)
    if (next && /\.(js|html?)$/i.test(url.pathname)) queue.push(next)
  }
}

console.log(`\nSaved ${fetched.size} file(s) into ${path.relative(process.cwd(), out)}/\n`)

// Every command the code mentions, with where.
const found = new Map()
for (const source of sources) {
  const lines = source.text.split(/\r?\n/)
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/\bkey["']?\s*[:=]\s*["']?(\d{2,3})\b/g)) note(`key=${m[1]}`, source, i, line)
    for (const m of line.matchAll(/\/api\/[\w/${}.+-]+/g)) note(m[0], source, i, line)
    for (const m of line.matchAll(/\b(?:id|param)["']?\s*[:=]\s*["']?(\d{1,3})\b/g)) {
      if (/key["']?\s*[:=]\s*["']?200/.test(line)) note(`key=200 id=${m[1]}`, source, i, line)
    }
  })
}
function note(what, source, i, line) {
  const where = `${source.url.pathname}:${i + 1}`
  const list = found.get(what) ?? []
  if (list.length < 3) list.push(`${where}  ${line.trim().slice(0, 160)}`)
  found.set(what, list)
}
const order = [...found.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
if (order.length === 0) console.log('No key= numbers or /api/ paths found in the code; read the saved files by hand.')
for (const what of order) {
  console.log(what)
  for (const where of found.get(what)) console.log(`    ${where}`)
}
console.log('\nLook for anything about profiles ("profil", "infus", "phase") in the saved files too:')
for (const source of sources) {
  const hits = source.text.split(/\r?\n/).filter((l) => /profil|infus|phase|paddle/i.test(l)).length
  if (hits > 0) console.log(`    ${source.url.pathname}: ${hits} line(s)`)
}
