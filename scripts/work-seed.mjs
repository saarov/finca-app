/**
 * Puts the first Work lineup (scripts/work/lineup.mjs) into the database.
 *
 *   node scripts/work-seed.mjs           what it would write, nothing sent
 *   node scripts/work-seed.mjs --send    writes it
 *   node scripts/work-seed.mjs --cup double [--send]
 *                                        only that cup's recipes, for coffees
 *                                        already on the bar; nothing else is
 *                                        touched (added for the double bloom,
 *                                        after the first fill)
 *   node scripts/work-seed.mjs --only 89702,89695 [--send]
 *                                        only those coffees (Unico's product
 *                                        ids) and their recipes, for coffees
 *                                        added to lineup.mjs after the bar was
 *                                        filled; a new one goes at the end of
 *                                        the row, one already there keeps its
 *                                        place, listing and stock, and no other
 *                                        coffee or recipe is touched
 *
 * Production: the dev server reads the same database, so --send is for when
 * the owner has said so, after the "Work" block of schema.sql is applied.
 * Safe to run again: coffees are matched on the shop's product id and
 * recipes on (coffee, cup), so a second run updates rather than duplicates.
 * A recipe written since from the admin screen for the same cup is replaced,
 * which is why it says which ones it would touch before it touches them.
 *
 * Writes with the service-role key from .e2e.local, like notify.mjs; the
 * tables only let an admin write from the app.
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { COFFEES, CUPS, suggestionFor } from './work/lineup.mjs'
import { serviceHeaders } from './service-headers.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const send = process.argv.includes('--send')
const cupArg = process.argv.includes('--cup') ? process.argv[process.argv.indexOf('--cup') + 1] : null
if (cupArg && !CUPS.includes(cupArg)) {
  console.error(`No such cup: ${cupArg}. One of ${CUPS.join(', ')}.`)
  process.exit(1)
}
// With --cup, only that cup; the coffees are read, not rewritten, so whatever
// the owner has hidden, reordered or marked out of stock since stays so.
const cups = cupArg ? [cupArg] : CUPS
const fail = (message) => {
  console.error(message)
  process.exit(1)
}
// With --only, those coffees alone. Without it every coffee in the file is
// written as the first fill wrote it, listed, in stock and in the file's
// order, which would undo whatever the owner has hidden, reordered or marked
// out of stock from the admin screen since: fine for the first fill, not for
// adding two coffees to a bar in use.
const onlyArg = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null
const only = onlyArg ? new Set(onlyArg.split(',').map(Number)) : null
if (only) {
  const unknown = [...only].filter((id) => !COFFEES.some((c) => c.shop_id === id))
  if (unknown.length) fail(`Not in lineup.mjs: ${unknown.join(', ')}.`)
  if (cupArg) fail('--only and --cup do not go together.')
}
const chosen = only ? COFFEES.filter((c) => only.has(c.shop_id)) : COFFEES

const read = async (f) => readFile(ROOT + f, 'utf8').catch(() => '')
const val = (s, k) => s.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.trim()
const URL_ = val(await read('.env.local'), 'VITE_SUPABASE_URL')
const SERVICE = val(await read('.e2e.local'), 'SUPABASE_SERVICE_ROLE')
if (!URL_ || !SERVICE) fail('Missing a key: need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE.')

const headers = { ...serviceHeaders(SERVICE), 'Content-Type': 'application/json' }

async function db(path, init = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init.headers } })
  const text = await r.text()
  const body = text ? JSON.parse(text) : null
  if (!r.ok) {
    if (r.status === 404 || /PGRST20[25]/.test(body?.code ?? '')) {
      fail('The database has no Work tables yet. Apply the "Work" block of supabase/schema.sql first.')
    }
    fail(`The database refused (${r.status}): ${body?.message ?? text}`)
  }
  return body
}

// What is already on the bar, for --only: a coffee there keeps its place,
// listing and stock, and a new one goes after the last.
const there = only
  ? await fetch(`${URL_}/rest/v1/work_coffees?select=shop_id,position,listed,in_stock`, { headers }).then((r) =>
      r.ok ? r.json() : [],
    )
  : []
const thereById = new Map(there.map((c) => [c.shop_id, c]))
let next = there.reduce((max, c) => Math.max(max, c.position), -1) + 1

const rows = chosen.map((c, i) => {
  const before = thereById.get(c.shop_id)
  return {
    shop_id: c.shop_id,
    name: c.name,
    origin: c.origin,
    process: c.process,
    roast: c.roast,
    flavours: c.flavours,
    link: c.link,
    in_stock: before ? before.in_stock : true,
    listed: before ? before.listed : true,
    position: only ? (before ? before.position : next++) : i,
  }
})

if (!send) {
  for (const [i, c] of chosen.entries()) {
    const placed = only ? (thereById.has(c.shop_id) ? ', already on the bar' : `, new, at position ${rows[i].position}`) : ''
    console.log(`${c.name} (${c.origin}, shop ${c.shop_id}${placed})`)
    for (const cup of cups) {
      const s = suggestionFor(c, cup)
      console.log(`  ${cup.padEnd(9)} ${s.name}: 1:${s.ratio}, ${s.temp_c} °C, EK43 ${s.grind}, ${s.pours.length} pours`)
    }
  }
  // Asked directly, not through db(): before the schema block is applied
  // there is nothing to replace, and a dry run should still say what it would write.
  const answer = await fetch(`${URL_}/rest/v1/work_recipes?select=cup,work_coffees(shop_id)`, { headers })
  const existing = answer.ok ? await answer.json() : []
  if (!answer.ok) console.log('\n(The Work tables are not in the database yet.)')
  const ours = new Set(chosen.map((c) => c.shop_id))
  const replaced = existing.filter((r) => ours.has(r.work_coffees?.shop_id) && cups.includes(r.cup))
  console.log(
    `\n${chosen.length} coffees, ${chosen.length * cups.length} recipes.` +
      (replaced.length ? ` ${replaced.length} recipes already there would be replaced.` : ''),
  )
  console.log('Nothing sent. Run with --send to write them.')
  process.exit(0)
}

const coffees = cupArg
  ? await db('work_coffees?select=id,shop_id')
  : await db('work_coffees?on_conflict=shop_id&select=id,shop_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(rows),
    })
const idOf = new Map(coffees.map((c) => [c.shop_id, c.id]))

const recipes = chosen.filter((c) => idOf.has(c.shop_id)).flatMap((c) =>
  cups.map((cup) => ({ coffee_id: idOf.get(c.shop_id), cup, suggestion: suggestionFor(c, cup) })),
)
await db('work_recipes?on_conflict=coffee_id,cup', {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  body: JSON.stringify(recipes),
})
console.log(`Wrote ${coffees.length} coffees and ${recipes.length} recipes.`)
