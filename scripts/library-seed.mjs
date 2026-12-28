/**
 * Puts the recipe library (scripts/library/recipes.mjs) into the database.
 *
 *   node scripts/library-seed.mjs           what it would write, nothing sent
 *   node scripts/library-seed.mjs --send    writes it
 *
 * Production: everyone who opens Browse recipes sees these, so --send is for
 * when the owner has said so, after the `library_recipes` block of schema.sql
 * is applied. Safe to run again: recipes are matched on their fixed ids. It
 * does not touch `listed`, so one taken off the list stays off, and it never
 * deletes, so one dropped from the file has to be unlisted by hand.
 *
 *   --champions     only the ones with an award; the rest are not touched
 *
 * Writes with the service-role key from .e2e.local, like work-seed.mjs.
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { libraryRows } from './library/recipes.mjs'
import { serviceHeaders } from './service-headers.mjs'

const rows = libraryRows().filter((r) => !process.argv.includes('--champions') || r.award)
if (!process.argv.includes('--send')) {
  for (const r of rows) {
    const s = r.setup
    console.log(`${r.method.padEnd(12)} ${r.name.padEnd(30)} ${s.doseG} g, 1:${s.ratio}, ${s.tempC} °C, ${s.targetS} s  [${r.flavours.join(', ')}]  ${r.award ?? r.suits}`)
  }
  console.log(`\n${rows.length} recipes. Nothing sent. Run with --send to write them.`)
  process.exit(0)
}

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const read = async (f) => readFile(ROOT + f, 'utf8').catch(() => '')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const url = val(await read('.env.local'), 'VITE_SUPABASE_URL')
const key = val(await read('.e2e.local'), 'SUPABASE_SERVICE_ROLE')
if (!url || !key) {
  console.error('Missing a key: need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE.')
  process.exit(1)
}

const answer = await fetch(`${url}/rest/v1/library_recipes?on_conflict=id`, {
  method: 'POST',
  headers: {
    ...serviceHeaders(key),
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal',
  },
  body: JSON.stringify(rows),
})
if (!answer.ok) {
  console.error(`The database refused (${answer.status}): ${await answer.text()}`)
  process.exit(1)
}
console.log(`Wrote ${rows.length} recipes.`)
