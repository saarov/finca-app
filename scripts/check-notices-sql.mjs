/**
 * The notices SQL, on a database that is not production.
 *
 * `check-notices.mjs` covers the app and answers the database's part itself,
 * so it cannot say whether the database would have answered that way. This
 * is the other half: the "Notices" block of schema.sql, run in PGlite (real
 * Postgres, in this process, gone when it exits) with the handful of things
 * Supabase provides stubbed in — the three API roles, auth.users, auth.uid()
 * and auth.jwt(), and Supabase's habit of granting every new table and
 * function to all three roles, which is the default the block has to hold
 * against.
 *
 * What it holds the block to:
 *
 *   - it applies, and applies again;
 *   - the signed-in role cannot read or write the tables, and cannot send,
 *     neither by grant nor, if a grant is added by mistake, past the check in
 *     the function's body;
 *   - an online notice reaches only whoever checked in within 75 seconds, and
 *     someone who comes online afterwards gets nothing;
 *   - an `all` notice reaches someone who was away, when they check in;
 *   - a dry run writes nothing, and a send that reaches nobody writes nothing;
 *   - a receipt can only be marked by the person it belongs to;
 *   - an expired notice is not handed over;
 *   - a link that is not a path inside the app is refused;
 *   - a recall takes the receipts, and deleting an account takes its rows.
 *
 * PGlite is not a dependency of the app and is not in package.json. Before
 * running this:
 *
 *   npm i --no-save @electric-sql/pglite
 *   node scripts/check-notices-sql.mjs
 *
 * What it cannot say is anything about PostgREST: that `npm run notify`'s
 * requests are shaped the way the functions expect is only shown by a send.
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const { PGlite } = await import('@electric-sql/pglite').catch(() => {
  console.error('PGlite is not installed. Run: npm i --no-save @electric-sql/pglite')
  process.exit(1)
})

const schema = await readFile(fileURLToPath(new URL('../supabase/schema.sql', import.meta.url)), 'utf8')
// From the rule above the block's heading to the end of the file: the block
// is the last thing in it. If something is ever added after it, cut here too.
const at = schema.indexOf('-- Notices — a message from the owner')
if (at === -1) {
  console.error('Could not find the "Notices" block in supabase/schema.sql.')
  process.exit(1)
}
const block = schema.slice(schema.lastIndexOf('\n-- ----', at))
const db = new PGlite()

let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

// What Supabase provides and this block leans on.
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$
    select (auth.jwt() ->> 'sub')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  -- Supabase's default: every API role may execute and touch whatever is created.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`)
const ids = (await db.query(`insert into auth.users (email) values ('a'),('b'),('c') returning id`)).rows.map((r) => r.id)
const [A, B, C] = ids

await db.exec(block)
check(true, 'the block applies')
await db.exec(block)
check(true, 'and applies again')

const as = async (role, sub, sql, params = []) => {
  await db.exec(`reset role`)
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role, ...(sub ? { sub } : {}) })])
  await db.exec(`set role ${role}`)
  try { return { rows: (await db.query(sql, params)).rows } }
  catch (e) { return { error: e.message } }
  finally { await db.exec(`reset role`) }
}
const send = (o) => as('service_role', null,
  `select * from public.send_notice($1,$2,$3::uuid[],$4,$5,$6,$7,$8::timestamptz,$9)`,
  [o.title ?? 'Hello', o.body ?? 'Body', o.to ?? [A, B, C], o.reach, o.audience ?? 'everyone', o.link ?? null, o.label ?? null, o.expires ?? null, o.dry ?? false])
const count = async (t) => Number((await db.query(`select count(*) n from public.${t}`)).rows[0].n)

// The browser's roles cannot reach the tables or send.
let r = await as('authenticated', A, `select * from public.notices`)
check(/permission denied/.test(r.error ?? ''), 'authenticated cannot read notices: ' + (r.error ?? 'READ IT'))
r = await as('authenticated', A, `select * from public.presence`)
check(/permission denied/.test(r.error ?? ''), 'authenticated cannot read presence')
r = await as('authenticated', A, `insert into public.notice_receipts (notice_id, user_id) values (gen_random_uuid(), '${A}')`)
check(/permission denied/.test(r.error ?? ''), 'authenticated cannot write a receipt')
r = await as('authenticated', A, `select * from public.send_notice('t','b',array['${A}']::uuid[],'all','everyone',null,null,null,false)`)
check(/permission denied/.test(r.error ?? ''), 'authenticated cannot execute send_notice: ' + (r.error ?? 'RAN'))
r = await as('anon', null, `select * from public.check_in()`)
check(/permission denied/.test(r.error ?? ''), 'anon cannot check in')

// And if a later grant undid the revoke, the body still refuses.
await db.exec(`grant execute on function public.send_notice(text,text,uuid[],text,text,text,text,timestamptz,boolean) to authenticated`)
r = await as('authenticated', A, `select * from public.send_notice('t','b',array['${A}']::uuid[],'all','everyone',null,null,null,false)`)
check(/not allowed/.test(r.error ?? ''), 'granted by mistake, the body refuses: ' + (r.error ?? 'RAN'))
await db.exec(`revoke execute on function public.send_notice(text,text,uuid[],text,text,text,text,timestamptz,boolean) from authenticated`)
check((await count('notices')) === 0, 'nothing was written by any of that')

// A checks in. B and C are away.
r = await as('authenticated', A, `select * from public.check_in()`)
check(!r.error && r.rows.length === 0, 'A checks in, nothing waiting' + (r.error ? ': ' + r.error : ''))
check((await count('presence')) === 1, 'A is stamped')
await as('authenticated', A, `select * from public.check_in()`)
check((await count('presence')) === 1, 'a second check-in restamps the same row')

// Dry run.
r = await send({ reach: 'online', dry: true })
check(!r.error && r.rows.length === 1 && r.rows[0].recipient === A && r.rows[0].notice === null, 'dry run, online: A only, no notice id' + (r.error ? ': ' + r.error : ''))
r = await send({ reach: 'all', dry: true })
check(r.rows?.length === 3, 'dry run, all: three')
check((await count('notices')) === 0 && (await count('notice_receipts')) === 0, 'a dry run writes nothing')

// Online only.
r = await send({ reach: 'online', title: 'Online one' })
check(r.rows?.length === 1 && r.rows[0].recipient === A && r.rows[0].notice, 'sent online: A only' + (r.error ? ': ' + r.error : ''))
const onlineId = r.rows[0].notice
check((await count('notice_receipts')) === 1, 'one receipt')
r = await as('authenticated', B, `select * from public.check_in()`)
check(r.rows.length === 0, 'B comes online afterwards and gets nothing')
r = await as('authenticated', A, `select * from public.check_in()`)
check(r.rows.length === 1 && r.rows[0].title === 'Online one', 'A gets it')

// B cannot mark A's, and marking one never sent to you does nothing.
await as('authenticated', B, `select public.mark_notice_seen($1)`, [onlineId])
r = await as('authenticated', A, `select * from public.check_in()`)
check(r.rows.length === 1, "B marking it does not touch A's receipt")
await as('authenticated', A, `select public.mark_notice_seen($1)`, [onlineId])
r = await as('authenticated', A, `select * from public.check_in()`)
check(r.rows.length === 0, 'A dismisses it and it is gone')

// All.
r = await send({ reach: 'all', title: 'For all', link: '/whats-new', label: 'Show me' })
check(r.rows?.length === 3, 'sent to all three' + (r.error ? ': ' + r.error : ''))
const allId = r.rows[0].notice
r = await as('authenticated', C, `select * from public.check_in()`)
check(r.rows.length === 1 && r.rows[0].link === '/whats-new' && r.rows[0].link_label === 'Show me', 'C, who was away, gets it on opening the app, with its link')

// Expired.
r = await send({ reach: 'all', title: 'Stale', expires: new Date(Date.now() - 1000).toISOString() })
r = await as('authenticated', C, `select * from public.check_in()`)
check(r.rows.length === 1 && r.rows[0].title === 'For all', 'an expired notice is not handed over')

// Stale presence is not online.
await db.exec(`update public.presence set seen_at = now() - interval '2 minutes'`)
const before = await count('notices')
r = await send({ reach: 'online' })
check(r.rows?.length === 0 && (await count('notices')) === before, 'nobody stamped in the last 75s: reaches nobody, writes nothing')
await db.exec(`update public.presence set seen_at = now() - interval '60 seconds' where user_id = '${A}'`)
r = await send({ reach: 'online', dry: true })
check(r.rows?.length === 1 && r.rows[0].recipient === A, 'stamped 60s ago still counts')

// Named recipients outside the list are not reached.
r = await send({ reach: 'all', to: [B], audience: 'selected', dry: true })
check(r.rows?.length === 1 && r.rows[0].recipient === B, 'named: only the named')

// The shape checks.
r = await send({ reach: 'all', link: 'https://example.com' })
check(/violates check constraint/.test(r.error ?? ''), 'a link off the app is refused: ' + (r.error ?? 'ACCEPTED'))
for (const bad of ['//example', '/a//b', 'whats-new', '/x?y=1', '/a.b', 'javascript:alert(1)']) {
  r = await send({ reach: 'all', link: bad })
  check(/violates check constraint/.test(r.error ?? ''), `link ${bad} is refused`)
}
for (const good of ['/', '/whats-new', '/settings#grinders', '/beans/new']) {
  r = await send({ reach: 'all', link: good, dry: false })
  check(!r.error, `link ${good} is accepted` + (r.error ? ': ' + r.error : ''))
}
r = await send({ reach: 'sometimes' })
check(/reach must be/.test(r.error ?? ''), 'an unknown reach is refused')
r = await send({ reach: 'all', title: 'x'.repeat(81) })
check(/violates check constraint/.test(r.error ?? ''), 'an 81-character title is refused')

// Recall, and an account being deleted.
await as('service_role', null, `delete from public.notices where id = $1`, [allId])
check(Number((await db.query(`select count(*) n from public.notice_receipts where notice_id = $1`, [allId])).rows[0].n) === 0, 'recalling a notice takes its receipts')
await db.query(`delete from auth.users where id = $1`, [A])
check(Number((await db.query(`select count(*) n from public.presence where user_id = $1`, [A])).rows[0].n) === 0, "deleting an account takes its presence row")

console.log(failures ? `\n${failures} failed` : '\nthe notices SQL holds')
process.exit(failures ? 1 : 0)
