/**
 * The notices and admin SQL, on a database that is not production.
 *
 * `check-notices.mjs` covers the app and answers the database's part itself,
 * so it cannot say whether the database would have answered that way. This
 * is the other half: the "Notices" and "Admin" blocks of schema.sql, run in PGlite (real
 * Postgres, in this process, gone when it exits) with the handful of things
 * Supabase provides stubbed in — the three API roles, auth.users, auth.uid()
 * and auth.jwt(), and Supabase's habit of granting every new table and
 * function to all three roles, which is the default the block has to hold
 * against. Realtime is stubbed as its database half only: the `messages`
 * table with RLS on, `topic()`, and `send()` as production defines it (read
 * from there with pg_get_functiondef). What Realtime's server does with a row
 * in that table is not something this can say.
 *
 * What it holds the block to:
 *
 *   - it applies, and applies again;
 *   - the signed-in role cannot read or write the tables, and an account
 *     that is not an admin cannot send, list people, list notices or recall
 *     one: the check in each function's body is the only lock there is, so
 *     each is tried from an ordinary account;
 *   - nothing a signed-in account can do makes it an admin, an admin can do
 *     all four, and taking the role away takes effect on the next call;
 *   - an online notice reaches only whoever checked in within 75 seconds, and
 *     someone who comes online afterwards gets nothing;
 *   - an `all` notice reaches someone who was away, when they check in;
 *   - a dry run writes nothing, and a send that reaches nobody writes nothing;
 *   - a send and a recall each signal once on the Realtime topic, a dry run
 *     and a send that reaches nobody do not, and a signal that cannot be
 *     raised does not stop the send;
 *   - a signed-in account may listen to that topic and no other, and no
 *     account may write to it;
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
// From the rule above the Notices heading to the end of the file, which
// takes in the Admin block after it: the two are applied together, since
// send_notice() asks is_admin(). If something unrelated is ever added after
// them, cut here too.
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
r = await as('anon', null, `select * from public.check_in()`)
check(/permission denied/.test(r.error ?? ''), 'anon cannot check in')

// An ordinary account, at each of the admin's doors. The signed-in role can
// execute all of them, so the refusal has to come from inside.
const SEND_AS_SELF = `select * from public.send_notice('t','b',array['${A}']::uuid[],'all','everyone',null,null,null,false)`
r = await as('authenticated', A, SEND_AS_SELF)
check(/not allowed/.test(r.error ?? ''), 'an ordinary account cannot send: ' + (r.error ?? 'RAN'))
r = await as('authenticated', A, `select * from public.send_notice('t','b',array['${A}']::uuid[],'all','everyone')`)
check(/not allowed/.test(r.error ?? ''), 'not even a dry run, which would say who is online')
r = await as('authenticated', A, `select * from public.admin_people()`)
check(/not allowed/.test(r.error ?? ''), 'nor list the accounts: ' + (r.error ?? 'LISTED'))
r = await as('authenticated', A, `select * from public.admin_notices()`)
check(/not allowed/.test(r.error ?? ''), 'nor list the notices')
r = await as('authenticated', A, `select public.admin_recall_notice(gen_random_uuid())`)
check(/not allowed/.test(r.error ?? ''), 'nor recall one')
r = await as('authenticated', A, `select public.is_admin() as yes`)
check(r.rows?.[0]?.yes === false, 'and is told plainly that it is not an admin')
for (const fn of ['is_admin()', 'admin_people()', 'admin_notices()', `send_notice('t','b','{}'::uuid[],'all','everyone')`]) {
  r = await as('anon', null, `select * from public.${fn}`)
  check(/permission denied/.test(r.error ?? ''), `signed out, ${fn.split('(')[0]} cannot be executed at all`)
}
r = await as('authenticated', A, `insert into public.account_roles (user_id, role) values ('${A}', 'admin')`)
check(/permission denied/.test(r.error ?? ''), 'an account cannot make itself an admin: ' + (r.error ?? 'DID'))
r = await as('authenticated', A, `select * from public.account_roles`)
check(/permission denied/.test(r.error ?? ''), 'or read who is one')
check((await count('notices')) === 0 && (await count('account_roles')) === 0, 'nothing was written by any of that')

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

// The signal. Everything above sent and recalled with the trigger in place,
// so start from a clean table and count from there.
console.log('told at once')
const signals = async () => (await db.query(`select event, topic, private, extension from realtime.messages order by inserted_at, event`)).rows
await db.exec(`delete from realtime.messages`)
await db.exec(`update public.presence set seen_at = now()`)
r = await send({ reach: 'all', title: 'Signalled' })
const signalledId = r.rows?.[0]?.notice
let heard = await signals()
check(heard.length === 1 && heard[0].event === 'sent', 'a send signals once' + (r.error ? ': ' + r.error : ''))
check(heard[0]?.topic === 'notices' && heard[0]?.private === true && heard[0]?.extension === 'broadcast', 'on the notices topic, as a private broadcast')
const said = (await db.query(`select payload from realtime.messages`)).rows[0]?.payload ?? {}
check(Object.keys(said).sort().join() === 'at,id', `and says nothing but when (${Object.keys(said).join(', ')})`)
await send({ reach: 'all', dry: true })
check((await signals()).length === 1, 'a dry run does not signal')
await db.exec(`update public.presence set seen_at = now() - interval '5 minutes'`)
await send({ reach: 'online' })
check((await signals()).length === 1, 'nor does a send that reaches nobody')
await db.exec(`update public.presence set seen_at = now()`)
await as('service_role', null, `delete from public.notices where id = $1`, [signalledId])
heard = await signals()
check(heard.length === 2 && heard.some((m) => m.event === 'recalled'), 'a recall signals, the script’s plain delete included')
await as('service_role', null, `delete from public.notices where id = gen_random_uuid()`)
check((await signals()).length === 2, 'a recall of something already gone does not')

// Who may listen and who may speak, as Realtime asks it: as the account,
// with realtime.topic() set to the topic being joined.
const hears = async (role, sub, topic) => {
  await db.exec(`reset role`)
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role, ...(sub ? { sub } : {}) })])
  await db.query(`select set_config('realtime.topic', $1, false)`, [topic])
  await db.exec(`set role ${role}`)
  try { return (await db.query(`select count(*)::int n from realtime.messages`)).rows[0].n }
  catch (e) { return 'ERROR ' + e.message }
  finally { await db.exec(`reset role`); await db.query(`select set_config('realtime.topic', '', false)`) }
}
check((await hears('authenticated', A, 'notices')) === 2, 'a signed-in account may listen to the notices topic')
check((await hears('authenticated', A, 'anything-else')) === 0, 'and to no other')
check((await hears('anon', null, 'notices')) === 0, 'a visitor who is not signed in hears nothing')
r = await as('authenticated', A, `insert into realtime.messages (topic, extension, event, private) values ('notices', 'broadcast', 'sent', true)`)
check(/row-level security/.test(r.error ?? ''), 'no account may speak on it: ' + (r.error ?? 'WROTE'))
r = await as('authenticated', A, `select realtime.send('{}'::jsonb, 'sent', 'notices', true)`)
check((await signals()).length === 2, 'not through Realtime’s own function either')

// A Realtime that cannot be reached at all must not cost the send.
await db.exec(`alter function realtime.send(jsonb, text, text, boolean) rename to send_away`)
const beforeBroken = await count('notices')
r = await send({ reach: 'all', title: 'Sent with no Realtime' })
check(!r.error && (await count('notices')) === beforeBroken + 1, 'with no way to signal, the notice is still sent' + (r.error ? ': ' + r.error : ''))
r = await as('service_role', null, `delete from public.notices where title = 'Sent with no Realtime'`)
check(!r.error && (await count('notices')) === beforeBroken, 'and can still be recalled')
await db.exec(`alter function realtime.send_away(jsonb, text, text, boolean) rename to send`)
// Back to how the stamps stood, which the checks below were written against.
await db.exec(`update public.presence set seen_at = now() - interval '2 minutes'`)
await db.exec(`update public.presence set seen_at = now() - interval '60 seconds' where user_id = '${A}'`)

// An admin. The row is written the only way it can be: by whoever runs the database.
console.log('admin')
await db.exec(`insert into public.account_roles (user_id, role) values ('${B}', 'admin'), ('${C}', 'internal')`)
r = await as('authenticated', B, `select public.is_admin() as yes`)
check(r.rows?.[0]?.yes === true, 'B is made an admin, and is told so')
r = await as('authenticated', A, `select public.is_admin() as yes`)
check(r.rows?.[0]?.yes === false, 'which makes nobody else one')
await as('authenticated', B, `select * from public.check_in()`)
r = await as('authenticated', B, `select * from public.admin_people()`)
const people = Object.fromEntries((r.rows ?? []).map((p) => [p.id, p]))
check(!r.error && r.rows.length === 3, 'the admin lists every account' + (r.error ? ': ' + r.error : ''))
check(people[B]?.online === true && people[B]?.admin === true && people[B]?.email === 'b', 'themselves: online, an admin, by address')
check(people[C]?.internal === true && people[C]?.online === false, 'an account of ours is marked as one')
check(people[A]?.online === true && people[A]?.internal === false && people[A]?.confirmed === true, 'and A, stamped a minute ago, still counts as online here as it does to a send')
await db.exec(`update auth.users set email_confirmed_at = null where id = '${C}'`)
r = await as('authenticated', B, `select * from public.admin_people()`)
check(r.rows?.find((p) => p.id === C)?.confirmed === false, 'an unconfirmed address is shown as one')

r = await as('authenticated', B, `select * from public.send_notice('From the screen','Body',array['${A}','${B}']::uuid[],'online','selected')`)
check(!r.error && r.rows.length === 2 && r.rows[0].notice === null, 'the admin previews a notice, as a dry run' + (r.error ? ': ' + r.error : ''))
const sentBefore = await count('notices')
r = await as('authenticated', B, `select * from public.send_notice('From the screen','Body',array['${A}','${B}']::uuid[],'online','selected',null,null,null,false)`)
check(!r.error && r.rows.length === 2 && (await count('notices')) === sentBefore + 1, 'and sends it')
const screenId = r.rows?.[0]?.notice
await as('authenticated', A, `select public.mark_notice_seen($1)`, [screenId])
r = await as('authenticated', B, `select * from public.admin_notices()`)
const listed = r.rows?.find((n) => n.id === screenId)
check(!r.error && r.rows[0]?.id === screenId, 'the newest is first in the admin list' + (r.error ? ': ' + r.error : ''))
check(listed?.receipts?.length === 2 && listed.receipts[0].email === 'a' && listed.receipts[0].seen_at && !listed.receipts[1].seen_at, 'with who it went to, and that A has opened it and B has not')
r = await as('authenticated', A, `select public.admin_recall_notice($1)`, [screenId])
check(/not allowed/.test(r.error ?? '') && (await count('notices')) === sentBefore + 1, 'A cannot recall it')
r = await as('authenticated', B, `select public.admin_recall_notice($1)`, [screenId])
check(!r.error && (await count('notices')) === sentBefore, 'the admin can')
r = await as('authenticated', B, `select * from public.check_in()`)
check(!r.rows?.some((n) => n.id === screenId), 'and it is no longer waiting for anyone')

// Work mode: the one role an admin can hand out, and only that one.
console.log('work')
await db.exec(`insert into public.work_coffees (name) values ('Kigasali')`)
r = await as('authenticated', A, `select public.admin_set_work('${A}', true)`)
check(/not allowed/.test(r.error ?? ''), 'an ordinary account cannot give itself Work mode: ' + (r.error ?? 'DID'))
r = await as('authenticated', A, `select public.works_here() as yes`)
check(r.rows?.[0]?.yes === false, 'and does not work here')
r = await as('authenticated', A, `select * from public.work_coffees`)
check(!r.error && r.rows.length === 0, 'so it reads no coffees' + (r.error ? ': ' + r.error : ''))
r = await as('authenticated', B, `select public.admin_set_work('${A}', true)`)
check(!r.error, 'the admin gives A Work mode' + (r.error ? ': ' + r.error : ''))
r = await as('authenticated', B, `select public.admin_set_work('${A}', true)`)
check(!r.error, 'twice is harmless')
const rolesOfA = (await db.query(`select role from public.account_roles where user_id = $1`, [A])).rows.map((x) => x.role)
check(rolesOfA.join() === 'cafe', 'which writes the cafe role and nothing else: ' + rolesOfA.join())
r = await as('authenticated', A, `select public.works_here() as yes`)
check(r.rows?.[0]?.yes === true, 'A now works here')
r = await as('authenticated', A, `select * from public.work_coffees`)
check(!r.error && r.rows.length === 1, 'and reads the coffees')
r = await as('authenticated', A, `insert into public.work_coffees (name) values ('Mine')`)
check(/row-level security/.test(r.error ?? ''), 'but cannot add one: ' + (r.error ?? 'DID'))
r = await as('authenticated', A, `update public.work_coffees set name = 'x'`)
check(!r.error && (await db.query(`select name from public.work_coffees`)).rows[0].name === 'Kigasali', 'or change one')
r = await as('authenticated', A, `select public.is_admin() as yes`)
check(r.rows?.[0]?.yes === false, 'and is not an admin for it')
r = await as('authenticated', B, `select * from public.admin_people()`)
check(r.rows?.find((p) => p.id === A)?.cafe === true && r.rows?.find((p) => p.id === B)?.cafe === false, 'the account list says who has it')
r = await as('authenticated', A, `truncate public.work_coffees cascade`)
check(/permission denied/.test(r.error ?? ''), 'nobody signed in can empty the table: ' + (r.error ?? 'DID'))
r = await as('authenticated', B, `select public.admin_set_work('${A}', false)`)
r = await as('authenticated', A, `select * from public.work_coffees`)
check(!r.error && r.rows.length === 0 && (await count('account_roles')) === 2, 'taken away, A reads nothing on the next call')

await db.exec(`delete from public.account_roles where user_id = '${B}'`)
r = await as('authenticated', B, `select * from public.admin_people()`)
check(/not allowed/.test(r.error ?? ''), 'the role taken away, the very next call is refused')
r = await as('authenticated', B, SEND_AS_SELF)
check(/not allowed/.test(r.error ?? ''), 'sending included')
r = await send({ reach: 'all', dry: true })
check(!r.error && r.rows.length === 3, 'the script, as the service role, sends as before')

// Recall, and an account being deleted.
await as('service_role', null, `delete from public.notices where id = $1`, [allId])
check(Number((await db.query(`select count(*) n from public.notice_receipts where notice_id = $1`, [allId])).rows[0].n) === 0, 'recalling a notice takes its receipts')
await db.query(`delete from auth.users where id = $1`, [A])
check(Number((await db.query(`select count(*) n from public.presence where user_id = $1`, [A])).rows[0].n) === 0, "deleting an account takes its presence row")

console.log(failures ? `\n${failures} failed` : '\nthe notices and admin SQL holds')
process.exit(failures ? 1 : 0)
