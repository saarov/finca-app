/**
 * Writes each coffee's "About this coffee" text (scripts/work/about.mjs) into
 * `work_coffees.about_en` and `about_he`.
 *
 *   node scripts/work-about.mjs           what it would write, nothing sent
 *   node scripts/work-about.mjs --send    writes it
 *
 * Only those two columns, matched on the shop's product id: nothing the
 * owner has changed since (hidden, reordered, out of stock) is touched, and a
 * coffee on the bar with no text here is left as it is. Production, like
 * work-seed.mjs, so --send is for when the owner has said so, and after the
 * columns exist (the "About" lines of the Work block in schema.sql).
 *
 * Writes with the service-role key from .e2e.local; the table only lets an
 * admin write from the app.
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ABOUT } from './work/about.mjs'
import { serviceHeaders } from './service-headers.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const send = process.argv.includes('--send')
const fail = (message) => {
  console.error(message)
  process.exit(1)
}

const read = async (f) => readFile(ROOT + f, 'utf8').catch(() => '')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const URL_ = val(await read('.env.local'), 'VITE_SUPABASE_URL')
const SERVICE = val(await read('.e2e.local'), 'SUPABASE_SERVICE_ROLE')
if (!URL_ || !SERVICE) fail('Missing a key: need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE.')
const headers = { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' }

const r = await fetch(`${URL_}/rest/v1/work_coffees?select=id,shop_id,name,about_en`, { headers })
const body = await r.json()
if (!r.ok) {
  if (/about_en/.test(body?.message ?? '')) fail('No about_en column yet. Apply the "About" lines of the Work block first.')
  fail(`The database refused (${r.status}): ${body?.message}`)
}

let written = 0
for (const coffee of body) {
  const about = ABOUT[coffee.shop_id]
  if (!about) {
    console.log(`  skip   ${coffee.name} (no text for it)`)
    continue
  }
  console.log(`  ${coffee.about_en ? 'update' : 'write '} ${coffee.name}: ${about.en.length} + ${about.he.length} characters`)
  if (!send) continue
  const w = await fetch(`${URL_}/rest/v1/work_coffees?id=eq.${coffee.id}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ about_en: about.en, about_he: about.he }),
  })
  if (!w.ok) fail(`Refused for ${coffee.name} (${w.status}): ${await w.text()}`)
  written++
}
console.log(send ? `Wrote ${written}.` : 'Dry run: nothing sent. Add --send to write.')
