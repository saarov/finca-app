/**
 * The recipe library's table and `brews.recipe_id` (schema.sql), on a
 * database that is not production.
 *
 * The blocks from Notices on, which take in `is_admin()` and end with
 * `library_recipes`, run in PGlite with Supabase's roles and default grants
 * stubbed in, the same stubs as check-cupping-sql.mjs; the brews column runs
 * against a two-column stand-in for brews.
 *
 * What it holds them to: they apply twice; an ordinary account reads the
 * listed recipes and can add, change, delete or empty none; signed out reads
 * nothing; an admin does all of it and sees the unlisted; every starter
 * recipe is a row the table takes; and a brew may name a recipe that is gone.
 *
 *   npm i --no-save @electric-sql/pglite
 *   node scripts/check-library-sql.mjs
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { libraryRows } from './library/recipes.mjs'

const { PGlite } = await import('@electric-sql/pglite').catch(() => {
  console.error('PGlite is not installed. Run: npm i --no-save @electric-sql/pglite')
  process.exit(1)
})

const schema = await readFile(fileURLToPath(new URL('../supabase/schema.sql', import.meta.url)), 'utf8')
const from = (marker) => {
  const at = schema.indexOf(marker)
  if (at === -1) throw new Error(`Not in schema.sql: ${marker}`)
  return schema.slice(schema.lastIndexOf('\n-- ----', at))
}
const block = from('-- Notices — a message from the owner')
const column = from('-- brews.recipe_id — which recipe')
const columnOnly = column.slice(0, column.indexOf("notify pgrst"))

let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }
const db = new PGlite()

// What Supabase provides and this block leans on.
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(), email varchar(255),
    email_confirmed_at timestamptz default now(), created_at timestamptz default now());
  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$
    select (auth.jwt() ->> 'sub')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Realtime's half of the database, as production has it: the table a
  -- broadcast is written to (unpartitioned here), with RLS on and the grants
  -- the API roles really hold, so that only a policy decides.
  create schema realtime;
  create table realtime.messages (
    topic text not null, extension text not null, payload jsonb, event text,
    private boolean default false, updated_at timestamp not null default now(),
    inserted_at timestamp not null default now(), id uuid not null default gen_random_uuid());
  alter table realtime.messages enable row level security;
  grant usage on schema realtime to anon, authenticated, service_role;
  grant select, insert on realtime.messages to anon, authenticated, service_role;
  create function realtime.topic() returns text language sql stable as $$
    select nullif(current_setting('realtime.topic', true), '')::text $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
  returns void language plpgsql as $f$
  declare generated_id uuid; final_payload jsonb;
  begin
    begin
      generated_id := gen_random_uuid();
      if payload ? 'id' then final_payload := payload;
      else final_payload := jsonb_set(payload, '{id}', to_jsonb(generated_id)); end if;
      execute format('set local realtime.topic to %L', topic);
      insert into realtime.messages (id, payload, event, topic, private, extension)
      values (generated_id, final_payload, event, topic, private, 'broadcast');
    exception when others then
      raise warning 'WarnSendingBroadcastMessage: %', sqlerrm;
    end;
  end; $f$;
  -- From earlier in schema.sql, which the Work block's triggers use.
  create function public.touch_updated_at() returns trigger language plpgsql as $$
    begin new.updated_at = now(); return new; end $$;
  -- Supabase's default: every API role may execute and touch whatever is created.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`)
const [A, ADMIN] = (await db.query(`insert into auth.users (email) values ('a'),('b') returning id`)).rows.map((r) => r.id)

await db.exec(block)
await db.exec(block)
await db.exec(`create table public.brews (id uuid primary key default gen_random_uuid(), rating int)`)
await db.exec(columnOnly)
await db.exec(columnOnly)
check(true, 'the blocks apply, and apply again')
await db.query(`insert into public.account_roles (user_id, role) values ($1, 'admin')`, [ADMIN])

const as = async (role, sub, sql, params = []) => {
  await db.exec(`reset role`)
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role, ...(sub ? { sub } : {}) })])
  await db.exec(`set role ${role}`)
  try { return { rows: (await db.query(sql, params)).rows } }
  catch (e) { return { error: e.message } }
  finally { await db.exec(`reset role`) }
}

console.log('\nThe starter recipes')
for (const r of libraryRows()) {
  await db.query(
    `insert into public.library_recipes (id, name, method, setup, summary, suits, flavours, position, award, source) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [r.id, r.name, r.method, r.setup, r.summary, r.suits, r.flavours, r.position, r.award, r.source],
  )
}
const count = async () => Number((await db.query(`select count(*) n from public.library_recipes`)).rows[0].n)
const total = libraryRows().length
check((await count()) === total, `all ${total} are rows the table takes`)
await db.query(`update public.library_recipes set listed = false where position = 0`)

console.log('\nAn ordinary account')
let r = await as('authenticated', A, `select * from public.library_recipes`)
check(r.rows?.length === total - 1, 'reads the listed ones and not the unlisted')
r = await as('authenticated', A, `insert into public.library_recipes (name, method, setup) values ('x', 'pourover', '{}')`)
check(/row-level security/.test(r.error ?? ''), 'cannot add one: ' + (r.error ?? 'ADDED'))
await as('authenticated', A, `update public.library_recipes set name = 'mine'`)
check((await db.query(`select 1 from public.library_recipes where name = 'mine'`)).rows.length === 0, 'cannot change one')
await as('authenticated', A, `delete from public.library_recipes`)
check((await count()) === total, 'cannot delete one')
r = await as('authenticated', A, `truncate public.library_recipes`)
check(/permission denied/.test(r.error ?? ''), 'cannot empty the table')

console.log('\nSigned out')
r = await as('anon', null, `select * from public.library_recipes`)
check(/permission denied/.test(r.error ?? ''), 'reads nothing')

console.log('\nAn admin')
r = await as('authenticated', ADMIN, `select * from public.library_recipes`)
check(r.rows?.length === total, 'sees the unlisted too')
r = await as('authenticated', ADMIN, `update public.library_recipes set listed = true where position = 0 returning id`)
check(r.rows?.length === 1, 'can change one')

console.log('\nA brew')
r = await db.query(`insert into public.brews (rating, recipe_id) values (8, gen_random_uuid()) returning recipe_id`)
check(Boolean(r.rows[0].recipe_id), 'may name a recipe that no longer exists')

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
