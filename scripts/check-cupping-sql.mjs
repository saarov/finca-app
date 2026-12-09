/**
 * The cupping table's host and reveal (the second Cupping block of
 * schema.sql), on a database that is not production.
 *
 * check-cupping.mjs and check-cupping-results.mjs answer `cupping_tables`
 * themselves, so they say what the app does with a refusal but not that the
 * database refuses. That is this script: the blocks from Notices on, which
 * take in `account_roles`, `works_here()` and the Cupping blocks, run in
 * PGlite with Supabase's roles, auth and default grants stubbed in, the same
 * stubs as check-notices-sql.mjs.
 *
 * What it holds the block to: it applies twice; nobody writes the table
 * directly; someone who does not work at the café can neither set, reveal
 * nor read a table; whoever sets a table is its host, and a second person
 * setting the same code joins it; only the host reveals or hides, and a
 * joined account asking to is told no and changes nothing; the host setting
 * the code again starts it blind; a row more than twelve hours old is
 * anybody's; a malformed code is refused.
 *
 *   npm i --no-save @electric-sql/pglite
 *   node scripts/check-cupping-sql.mjs
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const { PGlite } = await import('@electric-sql/pglite').catch(() => {
  console.error('PGlite is not installed. Run: npm i --no-save @electric-sql/pglite')
  process.exit(1)
})

const schema = await readFile(fileURLToPath(new URL('../supabase/schema.sql', import.meta.url)), 'utf8')
const at = schema.indexOf('-- Notices — a message from the owner')
if (at === -1 || !schema.includes('public.cupping_tables')) {
  console.error('Could not find the Notices block, or the cupping tables, in supabase/schema.sql.')
  process.exit(1)
}
const block = schema.slice(schema.lastIndexOf('\n-- ----', at))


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
const ids = (await db.query(`insert into auth.users (email) values ('a'),('b'),('c') returning id`)).rows.map((r) => r.id)
const [A, B, C] = ids

await db.exec(block)
await db.exec(block)
check(true, 'the blocks apply, and apply again')

// A and B work at the café, C does not.
await db.query(`insert into public.account_roles (user_id, role) values ($1, 'cafe'), ($2, 'cafe')`, [A, B])

const as = async (role, sub, sql, params = []) => {
  await db.exec(`reset role`)
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role, ...(sub ? { sub } : {}) })])
  await db.exec(`set role ${role}`)
  try { return { rows: (await db.query(sql, params)).rows } }
  catch (e) { return { error: e.message } }
  finally { await db.exec(`reset role`) }
}
const row = async (code) => (await db.query(`select host, revealed from public.cupping_tables where table_code = $1`, [code])).rows[0]
const CODE = 'A45X'

console.log('\nNobody writes the table directly')
let r = await as('authenticated', A, `insert into public.cupping_tables (table_code, host) values ('${CODE}', '${A}')`)
check(/permission denied/.test(r.error ?? ''), 'not an insert: ' + (r.error ?? 'INSERTED'))

console.log('\nSomeone who does not work there')
r = await as('authenticated', C, `select public.open_cupping_table('${CODE}') as ok`)
check(/not allowed/.test(r.error ?? ''), 'cannot set a table: ' + (r.error ?? 'SET'))
r = await as('anon', null, `select public.open_cupping_table('${CODE}') as ok`)
check(/permission denied/.test(r.error ?? ''), 'signed out, cannot even call it')

console.log('\nThe host and a joined account')
r = await as('authenticated', A, `select public.open_cupping_table('${CODE}') as ok`)
check(r.rows?.[0]?.ok === true, 'A sets the table and is its host')
r = await as('authenticated', B, `select public.open_cupping_table('${CODE}') as ok`)
check(r.rows?.[0]?.ok === false && (await row(CODE)).host === A, 'B setting the same code joins it; A is still the host')
r = await as('authenticated', B, `select public.reveal_cupping_table('${CODE}', true) as ok`)
check(r.rows?.[0]?.ok === false && (await row(CODE)).revealed === false, 'B asking to reveal is told no, and nothing changes')
r = await as('authenticated', B, `update public.cupping_tables set revealed = true`)
check(/permission denied/.test(r.error ?? '') && (await row(CODE)).revealed === false, 'nor can B set it by hand')
r = await as('authenticated', C, `select * from public.cupping_tables`)
check((r.rows ?? []).length === 0, 'C reads no tables')
r = await as('authenticated', C, `select public.reveal_cupping_table('${CODE}', true) as ok`)
check(/not allowed/.test(r.error ?? '') && (await row(CODE)).revealed === false, 'and cannot reveal one')
r = await as('authenticated', A, `select public.reveal_cupping_table('${CODE}', true) as ok`)
check(r.rows?.[0]?.ok === true, 'A reveals')
r = await as('authenticated', B, `select revealed from public.cupping_tables where table_code = '${CODE}'`)
check(r.rows?.[0]?.revealed === true, 'and B reads that it is revealed')
r = await as('authenticated', A, `select public.reveal_cupping_table('${CODE}', false) as ok`)
check(r.rows?.[0]?.ok === true && (await row(CODE)).revealed === false, 'A can put the names away again')

console.log('\nThe same code another time')
await as('authenticated', A, `select public.reveal_cupping_table('${CODE}', true)`)
r = await as('authenticated', A, `select public.open_cupping_table('${CODE}') as ok`)
check(r.rows?.[0]?.ok === true && (await row(CODE)).revealed === false, 'A setting it again starts it blind')
await db.query(`update public.cupping_tables set created_at = now() - interval '13 hours' where table_code = $1`, [CODE])
r = await as('authenticated', B, `select public.open_cupping_table('${CODE}') as ok`)
check(r.rows?.[0]?.ok === true && (await row(CODE)).host === B, 'thirteen hours on, B setting it becomes the host')
r = await as('authenticated', A, `select public.reveal_cupping_table('${CODE}', true) as ok`)
check(r.rows?.[0]?.ok === false, 'and A no longer reveals it')

console.log('\nA malformed code')
r = await as('authenticated', A, `select public.open_cupping_table('a45x; drop') as ok`)
check(/check constraint/.test(r.error ?? ''), 'is refused: ' + (r.error ?? 'TAKEN'))

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
