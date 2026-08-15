/**
 * Fills the end-to-end account with enough coffee to photograph.
 *
 *   node scripts/seed.mjs                    add the fixtures if they are missing
 *   node scripts/seed.mjs --reset            delete everything first
 *   node scripts/seed.mjs --account .test.local   seed a different test account
 *
 * Only ever touches the account named by the credentials file, never the real
 * one. Rows carry fixed ids so re-running replaces rather than accumulates.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')

const env = async (file) => {
  const raw = await readFile(path.join(ROOT, file), 'utf8')
  return (key) => raw.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim()
}

// The automated checks write and delete on the .e2e.local account, so manual
// testing wants its own; --account points the same fixtures at another one.
const accountFlag = process.argv.indexOf('--account')
const ACCOUNT_FILE = accountFlag === -1 ? '.e2e.local' : process.argv[accountFlag + 1]

const app = await env('.env.local')
const e2e = await env(ACCOUNT_FILE)
const URL = app('VITE_SUPABASE_URL')
const ANON = app('VITE_SUPABASE_ANON_KEY')

const auth = await fetch(`${URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: ANON, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: e2e('E2E_EMAIL'), password: e2e('E2E_PASSWORD') }),
}).then((r) => r.json())

if (!auth.access_token) {
  const hint = /not confirmed/i.test(auth.msg ?? '')
    ? ' — open the confirmation mail Supabase sent to that address first'
    : ''
  throw new Error(`Could not sign in as ${e2e('E2E_EMAIL')}: ${auth.msg ?? 'unknown'}${hint}`)
}
const uid = auth.user.id

const headers = {
  apikey: ANON,
  Authorization: `Bearer ${auth.access_token}`,
  'Content-Type': 'application/json',
  Prefer: 'resolution=merge-duplicates',
}

/**
 * PostgREST rejects a bulk insert whose objects do not share a key set, so
 * every row is widened to the union of all keys before it is sent.
 */
function uniform(rows, defaults) {
  const keys = [...new Set(rows.flatMap(Object.keys))]
  return rows.map((row) =>
    Object.fromEntries(keys.map((k) => [k, row[k] ?? defaults[k] ?? null])),
  )
}

async function send(table, rows) {
  const res = await fetch(`${URL}/rest/v1/${table}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(rows),
  })
  if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`)
}

if (process.argv.includes('--reset')) {
  for (const table of ['brews', 'bags', 'coffees']) {
    await fetch(`${URL}/rest/v1/${table}?user_id=eq.${uid}`, { method: 'DELETE', headers })
  }
  console.log('cleared')
}

// Fixture ids are fixed so re-running replaces rather than accumulates, but
// they must differ per account: a shared id belongs to whoever inserted it
// first, and the second account's upsert is refused by RLS rather than
// creating its own row. Seeding the user id into the first block keeps both
// properties.
const id = (n) => `${uid.slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString()
const dateAgo = (n) => daysAgo(n).slice(0, 10)

const coffees = [
  { id: id(1), name: 'Ethiopia Guji', roaster: 'Nomad', region: 'Guji', process: 'Washed',
    variety: 'Heirloom', roast_level: 'Light', notes: 'Peach and jasmine, very clean.' },
  { id: id(2), name: 'Colombia El Paraiso', roaster: 'Onyx', region: 'Cauca',
    process: 'Anaerobic', roast_level: 'Light', notes: 'Wildly fruity, almost fermented.' },
  { id: id(3), name: 'Brazil Daterra', roaster: 'Unico', region: 'Cerrado', process: 'Natural',
    roast_level: 'Medium', notes: 'Chocolate and hazelnut.' },
  { id: id(4), name: 'Kenya Kiambu', roaster: 'Nomad', region: 'Kiambu', process: 'Washed',
    roast_level: 'Light', notes: 'Blackcurrant, big acidity.' },
].map((c) => ({ ...c, user_id: uid, photo_path: null }))
const coffeeRows = uniform(coffees, { variety: null, notes: null })

// Ethiopia Guji has been bought twice, which is the case the split exists
// for: the same coffee, two roast dates, one shared identity.
const bags = [
  { id: id(101), coffee_id: id(1), roast_date: dateAgo(12) },
  { id: id(102), coffee_id: id(1), roast_date: dateAgo(54) },
  { id: id(103), coffee_id: id(2), roast_date: dateAgo(5) },
  { id: id(104), coffee_id: id(3), roast_date: dateAgo(28) },
  { id: id(105), coffee_id: id(4), roast_date: dateAgo(2) },
].map((b) => ({ ...b, user_id: uid }))
const bagRows = uniform(bags, {})

const POUR_STAGES = [
  { id: 'bloom', label: 'Bloom', short: 'B', atS: 0, waterPct: 0.125, countdown: true },
  { id: 'pour1', label: 'First pour', short: '1', atS: 45, waterPct: 0.5625 },
  { id: 'pour2', label: 'Second pour', short: '2', atS: 90, waterPct: 1 },
  { id: 'drawdown', label: 'Drawdown', short: 'D', atS: 135, waterPct: null },
]

const brews = [
  { id: id(11), bag_id: id(101), method: 'pourover', dose_g: 15, yield_g: 240, water_temp_c: 94,
    grind_setting: '25 clicks', grind_advice: 'coarser', target_time_s: 180, actual_time_s: 195.4,
    stages: POUR_STAGES, rating: 8, tasting_notes: ['Peach', 'Jasmine', 'Honey'],
    notes: 'Drawdown a touch slow. Lovely all the same.', brewed_at: daysAgo(0) },
  { id: id(12), bag_id: id(102), method: 'espresso', dose_g: 18, yield_g: 37.4, water_temp_c: 93,
    grind_setting: '2.4', grind_advice: 'perfect', target_time_s: 27, actual_time_s: 28.6,
    stages: [], rating: 9, tasting_notes: ['Caramel', 'Citrus'], notes: null, brewed_at: daysAgo(1) },
  { id: id(13), bag_id: id(103), method: 'pourover', dose_g: 15, yield_g: 144, water_temp_c: 92,
    grind_setting: '22 clicks', target_time_s: 180, actual_time_s: 171.2, stages: POUR_STAGES,
    rating: 6, tasting_notes: ['Berry', 'Winey'], notes: 'Muddled. Too fine.',
    is_iced: true, ice_pct: 40, brewed_at: daysAgo(2) },
  { id: id(14), bag_id: id(104), method: 'frenchpress', dose_g: 30, yield_g: 450, water_temp_c: 95,
    grind_setting: 'Coarse', target_time_s: 300, actual_time_s: 312, stages: [], rating: 4,
    tasting_notes: ['Cocoa', 'Toast'], notes: 'Flat and heavy.', brewed_at: daysAgo(4) },
  { id: id(15), bag_id: id(105), method: 'espresso', dose_g: 18, yield_g: 36, water_temp_c: 94,
    grind_setting: '2.2', grind_advice: 'finer', target_time_s: 27, actual_time_s: 22.1,
    stages: [], rating: 3, tasting_notes: ['Blackcurrant'], notes: 'Gushed. Way too coarse.',
    brewed_at: daysAgo(5) },
  { id: id(16), bag_id: id(105), method: 'aeropress', dose_g: 15, yield_g: 210, water_temp_c: 85,
    grind_setting: 'Medium', target_time_s: 120, actual_time_s: 118.9, stages: [], rating: null,
    tasting_notes: [], notes: null, brewed_at: daysAgo(6) },
].map((b) => ({ ...b, user_id: uid }))
const brewRows = uniform(brews, {
  grinder: null,
  photo_path: null,
  grind_advice: null,
  is_iced: false,
  ice_pct: null,
  notes: null,
  rating: null,
})

await send('coffees', coffeeRows)
await send('bags', bagRows)
await send('brews', brewRows)
console.log(
  `seeded ${coffees.length} coffees, ${bags.length} bags and ${brews.length} brews ` +
    `into ${e2e('E2E_EMAIL')}`,
)
