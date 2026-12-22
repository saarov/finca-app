-- Brew Journal — schema.
--
-- Paste this whole file into the Supabase dashboard: SQL Editor -> New query -> Run.
-- It is idempotent, so re-running it after a change is safe.
--
-- Every table is scoped to auth.uid() by Row Level Security. The anon key
-- shipped to the browser can therefore only ever reach the signed-in user's
-- own rows.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  units           text not null default 'metric' check (units in ('metric', 'imperial')),
  default_grinder text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- coffees and bags
--
-- A coffee is what the beans are: the roaster, the origin, the process, the
-- photograph. A bag is one purchase of that coffee, and carries nothing but
-- its roast date. Buying the same coffee again adds a bag, not a second copy
-- of everything already known about it.
--
-- Brews attach to a bag rather than to a coffee, so days off roast stays
-- accurate; which coffee it was is read through the bag.
-- ---------------------------------------------------------------------------

create table if not exists public.coffees (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  roaster     text,
  region      text,
  process     text,
  variety     text,
  -- Free text, not an enum: Light/Medium/Dark are offered in the form, but a
  -- roaster's own wording ("Omni", "Filter roast") should survive as typed.
  roast_level text,
  photo_path  text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists coffees_user_idx on public.coffees (user_id, created_at desc);

create table if not exists public.bags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  coffee_id  uuid references public.coffees (id) on delete cascade,
  roast_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Beans cannot be roasted after they are brewed, so a future roast date is
-- always a slip. The input's `max` governs the picker and form validation but
-- not the value — a typed or pasted date sails straight past it — so the
-- guarantee lives here. One day of slack rather than none: current_date is the
-- server's, in UTC, and a user ahead of it choosing their own "today" late in
-- the evening is picking a date that is legitimately tomorrow from here.
alter table public.bags drop constraint if exists bags_roast_date_not_future;
alter table public.bags
  add constraint bags_roast_date_not_future
  check (roast_date is null or roast_date <= current_date + 1);


-- Whether the bag is still on the shelf, and when it came off it.
--
-- A timestamp rather than a boolean, because "finished" and "finished on the
-- 3rd" cost the same to store and only one of them can later answer how long
-- a bag lasted or how fast these beans get drunk. Null is the normal state:
-- a bag is open from the moment it is added, and nothing ever sets this on
-- its own -- see the picker, which hides finished bags when logging a new
-- brew but must keep showing them when editing an old one.
alter table public.bags add column if not exists finished_at timestamptz;

create index if not exists bags_user_roast_idx
  on public.bags (user_id, roast_date desc, created_at desc);
-- bags_coffee_idx is created after the migration, since on an existing
-- database the column it indexes does not exist until then.

-- ---------------------------------------------------------------------------
-- brews — the log
--
-- Ratio and overrun are deliberately absent: both are derived
-- (yield_g / dose_g, actual_time_s - target_time_s). Storing them would let
-- them drift away from the numbers they came from.
--
-- bag_id is ON DELETE SET NULL so throwing away an empty bag never destroys
-- the brew history attached to it.
-- ---------------------------------------------------------------------------

create table if not exists public.brews (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  bag_id        uuid references public.bags (id) on delete set null,
  method        text not null,
  dose_g        numeric(6, 2),
  yield_g       numeric(7, 2),
  water_temp_c  numeric(5, 2),
  grind_setting text,
  grinder       text,
  target_time_s integer,
  actual_time_s numeric(7, 2),
  stages        jsonb not null default '[]'::jsonb,
  rating        smallint check (rating between 1 and 10),
  tasting_notes text[] not null default '{}',
  notes         text,
  photo_path    text,
  -- What to change next time: 'finer', 'coarser' or 'perfect'. Optional.
  grind_advice  text check (grind_advice in ('finer', 'perfect', 'coarser')),
  -- Japanese iced: the ice is part of the recipe's water, so `yield_g` holds
  -- only what was actually poured through the grounds and the ice is recorded
  -- separately rather than being folded into it.
  is_iced       boolean not null default false,
  ice_pct       numeric(5, 2),
  brewed_at     timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index if not exists brews_user_brewed_idx on public.brews (user_id, brewed_at desc);
create index if not exists brews_bag_idx on public.brews (bag_id);

-- ---------------------------------------------------------------------------
-- recipes — named setups for the Brew tab
--
-- A recipe is how you brew, not something you brewed: dose, ratio, target,
-- temperature, grind, stages, ice. It belongs to a method and to nothing else
-- — not to a bag, because the same "Morning V60" gets run on whatever is
-- open this week.
--
-- The setup is jsonb rather than a column per field because it is exactly the
-- shape the Brew tab keeps in its session, and that shape grows (stages, ice,
-- untimed pours all arrived after the first version). A column per field would
-- need a migration every time the tab learned something; jsonb takes the new
-- field and the client fills in defaults for anything an older recipe lacks.
-- Nothing ever queries inside it.
-- ---------------------------------------------------------------------------

create table if not exists public.recipes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null check (length(trim(name)) > 0),
  method     text not null,
  setup      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recipes_user_idx on public.recipes (user_id, created_at);

-- ---------------------------------------------------------------------------
-- label_scans — one row per photo sent to the label reader
--
-- Reading a label costs real money (the scan-bag Edge Function sends the
-- photo to Claude on the owner's API key), so every scan is counted against a
-- daily cap per person. The point is a ceiling, not accounting: a leaked
-- session, or a loop in the client, can spend at most the cap in a day.
--
-- Nobody reads or writes this table directly. RLS is on with no policies, so
-- the only way in is `claim_label_scan()` below, which can only ever count
-- and add rows for auth.uid() — so the cap cannot be reset by deleting rows,
-- or dodged by writing someone else's.
-- ---------------------------------------------------------------------------

create table if not exists public.label_scans (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  scanned_at timestamptz not null default now()
);

create index if not exists label_scans_user_idx on public.label_scans (user_id, scanned_at desc);

-- ---------------------------------------------------------------------------
-- Migrations
--
-- `create table if not exists` leaves an already-created table alone, so
-- changes to the definitions above are applied here for projects that ran an
-- earlier version of this file. All of it is safe to run repeatedly.
-- ---------------------------------------------------------------------------

-- Bags were once tracked as open or finished. They are a collection now.
drop index if exists public.bags_user_created_idx;
alter table public.bags drop column if exists is_finished;

-- Roast level, added after the first version — to bags, which is where the
-- identity columns lived at the time. Guarded on the split below not having
-- happened yet, or a second run would put a stray empty column back on bags
-- after the split had moved the real one to coffees.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'bags' and column_name = 'coffee_id'
  ) then
    alter table public.bags add column if not exists roast_level text;
  end if;
end $$;

-- Brews can carry a photo of their own.
alter table public.brews add column if not exists photo_path text;

-- Iced brews.
alter table public.brews add column if not exists is_iced boolean not null default false;
alter table public.brews add column if not exists ice_pct numeric(5, 2);

-- Splitting a bag into the coffee it is and the purchase it was.
--
-- Every existing bag becomes a coffee with one bag beneath it. Bag ids are
-- left alone, so every brew keeps pointing at the row it already pointed at
-- and no history moves. The identity columns are then dropped from bags.
--
-- The link between the two is carried on a temporary column rather than
-- matched on name and timestamp: rows inserted in one statement all share
-- `now()`, so a name-and-time match could tie a coffee to the wrong bag.
--
-- Guarded on coffee_id not existing, so it runs exactly once.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'bags' and column_name = 'coffee_id'
  ) then
    alter table public.bags
      add column coffee_id uuid references public.coffees (id) on delete cascade;

    alter table public.coffees add column migrated_from_bag uuid;

    insert into public.coffees
      (user_id, name, roaster, region, process, variety, roast_level, photo_path, notes,
       created_at, migrated_from_bag)
    select user_id, name, roaster, region, process, variety, roast_level, photo_path, notes,
           created_at, id
      from public.bags;

    update public.bags b
       set coffee_id = c.id
      from public.coffees c
     where c.migrated_from_bag = b.id;

    alter table public.coffees drop column migrated_from_bag;

    alter table public.bags
      drop column if exists name,
      drop column if exists roaster,
      drop column if exists region,
      drop column if exists process,
      drop column if exists variety,
      drop column if exists roast_level,
      drop column if exists photo_path,
      drop column if exists notes;
  end if;
end $$;

-- Safe now: coffee_id exists whether the table was created fresh above or
-- brought forward by the migration.
create index if not exists bags_coffee_idx on public.bags (coffee_id);

-- A note to the next brew about the grind.
alter table public.brews add column if not exists grind_advice text;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.brews'::regclass and conname = 'brews_grind_advice_check'
  ) then
    alter table public.brews add constraint brews_grind_advice_check
      check (grind_advice in ('finer', 'perfect', 'coarser'));
  end if;
end $$;

-- Ratings move from a five point scale to a ten point one.
--
-- Existing ratings are doubled, so a brew scored 4 out of 5 becomes 8 out of
-- 10 and keeps meaning what it meant. Leaving them alone would silently
-- rewrite every past judgement as roughly half as good.
--
-- The new constraint is its own marker: once it exists the block is skipped,
-- so re-running this file will not double anything a second time.
do $$
declare
  drop_sql text;
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.brews'::regclass and conname = 'brews_rating_1_10'
  ) then
    select string_agg(format('alter table public.brews drop constraint %I', conname), '; ')
      into drop_sql
      from pg_constraint
     where conrelid = 'public.brews'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%rating%';

    if drop_sql is not null then
      execute drop_sql;
    end if;

    update public.brews set rating = least(10, rating * 2) where rating is not null;

    alter table public.brews add constraint brews_rating_1_10 check (rating between 1 and 10);
  end if;
end $$;

-- How grind settings are written: as a number on the grinder's scale, or as
-- words. No longer shown in the app: since grinders became rows the keyboard
-- follows the brew's grinder (src/lib/grindFormat.ts), and this only still
-- decides it for someone with no grinder, and for phones from before. Kept
-- for them. What follows is why it was one choice for every method, once:
-- because it describes the grinder, not the brew. Numbers is the default because the dial-in chart plots them, and
-- a free-text field that happened to contain a digit ("2 turns + 5") would
-- otherwise be plotted as whatever digit came first.
alter table public.profiles add column if not exists grind_format text not null default 'numbers';
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_grind_format_check'
  ) then
    alter table public.profiles add constraint profiles_grind_format_check
      check (grind_format in ('numbers', 'words'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- grinders
--
-- A grind setting is a point on one grinder's scale and means nothing on
-- another's: 18 on a Niche is not 18 on a Comandante, and a Chestnut is not
-- set in single numbers at all. So grinders are rows, each brew records the
-- one it was ground on, and everything that reads a past setting — the grind
-- note on the Brew tab, the suggester's history — reads it per grinder.
--
-- `methods` is what a grinder is normally used for, so the Brew tab can pick
-- it without asking: the espresso grinder for espresso, the filter grinder
-- for the rest. A method belongs to at most one grinder (the app keeps it
-- that way); a grinder listing none is used for whatever no other claims.
--
-- `scale` is how it is adjusted — clicks, a numbered dial, turns of one,
-- stepless — as suggest-brew looked it up on the web, kept here so the search
-- happens once per grinder rather than once per suggestion or per phone.
--
-- A grinder is retired, not deleted, while brews point at it: its name stays
-- on those brews' records. brews.grinder_id is ON DELETE SET NULL all the
-- same, so deleting one never takes history with it.
--
-- `profiles.default_grinder` predates this and is kept for phones still on
-- an older version, which read it. It is copied in below as the first grinder.
-- ---------------------------------------------------------------------------

create table if not exists public.grinders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  methods     text[] not null default '{}',
  scale       jsonb,
  retired_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists grinders_user_idx on public.grinders (user_id);

alter table public.brews add column if not exists grinder_id uuid references public.grinders (id) on delete set null;
create index if not exists brews_grinder_idx on public.brews (grinder_id);

-- The grinder already in each profile becomes that person's first grinder,
-- for every method, and the brews they logged with a grind setting are
-- marked as ground on it. Right for anyone who has only ever had the one;
-- wrong only for someone who changed grinders earlier, which no record here
-- can tell apart. Runs once per person: only where they have no grinders yet.
do $$
declare
  p record;
  gid uuid;
begin
  for p in
    select user_id, btrim(default_grinder) as name from public.profiles
    where nullif(btrim(default_grinder), '') is not null
      and not exists (select 1 from public.grinders g where g.user_id = profiles.user_id)
  loop
    insert into public.grinders (user_id, name, methods)
    values (p.user_id, p.name, '{pourover,espresso,aeropress,frenchpress}')
    returning id into gid;

    update public.brews set grinder_id = gid
    where user_id = p.user_id and grinder_id is null and grind_setting is not null;
  end loop;
end $$;

-- PostgREST caches the shape of the schema; make it pick these up at once
-- rather than on its next refresh.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

-- search_path is pinned empty so the function cannot be redirected by whatever
-- the caller happens to have set. Nothing here needs it: now() lives in
-- pg_catalog, which is searched implicitly and cannot be shadowed.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists coffees_touch_updated_at on public.coffees;
create trigger coffees_touch_updated_at
  before update on public.coffees
  for each row execute function public.touch_updated_at();

drop trigger if exists bags_touch_updated_at on public.bags;
create trigger bags_touch_updated_at
  before update on public.bags
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists grinders_touch_updated_at on public.grinders;
create trigger grinders_touch_updated_at
  before update on public.grinders
  for each row execute function public.touch_updated_at();

drop trigger if exists recipes_touch_updated_at on public.recipes;
create trigger recipes_touch_updated_at
  before update on public.recipes
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.coffees  enable row level security;
alter table public.bags     enable row level security;
alter table public.brews    enable row level security;
alter table public.recipes  enable row level security;
alter table public.grinders enable row level security;
alter table public.label_scans enable row level security;

drop policy if exists "profiles are private" on public.profiles;
create policy "profiles are private" on public.profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "coffees are private" on public.coffees;
create policy "coffees are private" on public.coffees
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "bags are private" on public.bags;
create policy "bags are private" on public.bags
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "brews are private" on public.brews;
create policy "brews are private" on public.brews
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "grinders are private" on public.grinders;
create policy "grinders are private" on public.grinders
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Reachable through the Data API as the signed-in user, whatever the
-- project's default grants for new tables are; RLS above decides which rows.
grant select, insert, update, delete on public.grinders to authenticated;

drop policy if exists "recipes are private" on public.recipes;
create policy "recipes are private" on public.recipes
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Storage — photos
--
-- One private bucket for both bags and brews. Bag objects are keyed
-- `<user_id>/<uuid>.jpg` and brew objects `<user_id>/brews/<uuid>.jpg`; the
-- policies match the first path segment against the caller's id, so both are
-- covered by the same rule. Everything is read through short-lived signed URLs.
--
-- The bucket keeps its original name rather than being split in two: the
-- policy below is the part that is awkward to recreate on an existing
-- project, and it already works.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bag-photos', 'bag-photos', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bag photos are private" on storage.objects;
create policy "bag photos are private" on storage.objects
  for all to authenticated
  using (
    bucket_id = 'bag-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'bag-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Erasing an account
--
-- security definer because auth.users is not writable by the anon or
-- authenticated roles. Safe to elevate because the function takes no
-- arguments: the only row it can ever delete is auth.uid()'s own, so there is
-- nothing to point it at somebody else.
--
-- Every table above references auth.users with on delete cascade, so this one
-- delete takes the profile, coffees, bags and brews with it. Photos do not
-- cascade — storage.objects has no foreign key to auth.users — and are removed
-- by the client through the Storage API first, which is the only way to delete
-- the file itself rather than just the row pointing at it.
-- ---------------------------------------------------------------------------

create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_account() from public;
grant execute on function public.delete_account() to authenticated;

-- ---------------------------------------------------------------------------
-- The label reader's daily allowance
--
-- Called by the scan-bag Edge Function with the caller's own JWT, before the
-- photo goes anywhere. Returns true and records the scan if the caller is
-- under the cap for the last 24 hours, false otherwise. A rolling day rather
-- than a calendar one, so there is no time zone to get wrong.
--
-- security definer for the same reason as delete_account(): the table has no
-- policies, and the function takes no arguments, so auth.uid() is the only
-- person it can ever count or charge.
-- ---------------------------------------------------------------------------

create or replace function public.claim_label_scan()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid  uuid;
  used integer;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'not authenticated';
  end if;
  select count(*) into used
    from public.label_scans
   where user_id = uid and scanned_at > now() - interval '24 hours';
  if used >= 20 then
    return false;
  end if;
  insert into public.label_scans (user_id) values (uid);
  return true;
end;
$$;

revoke all on function public.claim_label_scan() from public, anon;
grant execute on function public.claim_label_scan() to authenticated;

-- ---------------------------------------------------------------------------
-- brews.weight_curve — what the scale read through the brew
--
-- Written only when a Bluetooth scale was connected for the brew (Round 41,
-- the Timemore Black Mirror Dot). The shape is the app's `WeightCurve`
-- (src/lib/scale/curve.ts): `{"v": 1, "stepS": 0.5, "g": [0, 0.4, 12.8, …]}`,
-- grams at a fixed step of brew time, null where the scale dropped out.
--
-- jsonb rather than a table of samples, because a curve is only ever read
-- whole and only ever beside its brew, and because it rides the offline queue
-- as part of the brew row. Nullable and additive, so a phone still on an
-- older version — which never sends the key — keeps saving exactly as before.
--
-- The checks keep it an object and keep it small. A four-minute pour-over is
-- about two kilobytes; 64 kB is a generous ceiling against a client gone
-- wrong, not a figure anything legitimate comes near.
-- ---------------------------------------------------------------------------

alter table public.brews add column if not exists weight_curve jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'brews_weight_curve_shape'
  ) then
    alter table public.brews add constraint brews_weight_curve_shape check (
      weight_curve is null
      or (jsonb_typeof(weight_curve) = 'object' and pg_column_size(weight_curve) <= 65536)
    );
  end if;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- brews.ratio and brews.guide — the recipe as set, kept beside the brew
--
-- Repeating a brew used to read its ratio back from `yield_g`. That was the
-- recipe's water until a scale started filling the yield in with what it
-- actually read, a few grams either side of the plan, so a repeat came back
-- on a ratio nobody set and every pour's weight moved with it. `ratio` is the
-- number the Brew tab was set to, ice included; null on every brew from
-- before, which still reads its ratio from the yield.
--
-- `guide` is Claude's notes on a suggested recipe (`BrewGuide` in
-- src/lib/brewGuide.ts), so a repeat can show them in the overview again.
-- Recipes already keep it inside their `setup`. A few kilobytes at most; the
-- check keeps it an object and keeps it small.
--
-- Additive and nullable: a phone on an older version sends neither key.
-- ---------------------------------------------------------------------------

alter table public.brews add column if not exists ratio numeric(5, 2);
alter table public.brews add column if not exists guide jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'brews_guide_shape'
  ) then
    alter table public.brews add constraint brews_guide_shape check (
      guide is null
      or (jsonb_typeof(guide) = 'object' and pg_column_size(guide) <= 16384)
    );
  end if;
end $$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- brews.suggested_name — the brew began as one of Claude's suggestions
--
-- What Claude called the recipe, so History can mark a suggested brew and its
-- page can name it. Not the guide: that only exists for a pour-over with
-- notes, and is only shown while the recipe is unchanged, where this stays
-- true however the figures were moved afterwards. The app trims a name to 40
-- characters; the check allows a little more.
--
-- Additive and nullable, and the app only sends it when there is one, so a
-- brew that was not suggested saves exactly as before. Brews saved since the
-- guide was kept already know their name, and are filled in from it.
-- ---------------------------------------------------------------------------

alter table public.brews add column if not exists suggested_name text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'brews_suggested_name_length'
  ) then
    alter table public.brews add constraint brews_suggested_name_length check (
      suggested_name is null or char_length(suggested_name) between 1 and 80
    );
  end if;
end $$;

update public.brews
   set suggested_name = left(guide ->> 'name', 80)
 where suggested_name is null and coalesce(guide ->> 'name', '') <> '';

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- brews.recipe_id — which recipe the brew was started from
--
-- So a recipe's page can say how it has gone: times brewed, average rating,
-- the best one. One column for both kinds of recipe, the person's own
-- (`recipes`) and the shared library's (`library_recipes`, at the end of this
-- file); the ids are random uuids, so one can never be mistaken for the
-- other. It stays true when the figures were changed before brewing: it says
-- where the brew began, not that it was followed to the gram.
--
-- Deliberately not a foreign key. There are two tables it may point at, and,
-- more to the point, a brew saved offline is replayed later: with a key, one
-- whose recipe had been deleted in the meantime would be refused, and the
-- queue drops what the database refuses. A brew is worth more than a tidy
-- reference, and an id that finds nothing is simply not shown.
--
-- Additive and nullable, and the app only sends it when there is one.
-- ---------------------------------------------------------------------------

alter table public.brews add column if not exists recipe_id uuid;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Notices — a message from the owner that pops up inside the app
--
-- Not the email (`npm run announce`); this is a sheet the app itself shows.
-- It is sent from this Mac by `npm run notify`, to everyone or to named
-- people, and with one of two reaches:
--
--   all     everyone chosen gets it, and someone who is not in the app sees
--           it the next time they open it;
--   online  only the people in the app at the moment it is sent. Someone who
--           was away never sees it, however soon afterwards they come back.
--
-- Both are the same mechanism. Sending writes one `notice_receipts` row per
-- person who is to see the notice, and that row is the whole of their claim
-- on it: the app shows what it has an unseen receipt for and nothing else.
-- So "online only" is not a rule the app applies when somebody signs in, and
-- cannot be got wrong there. The people who were away simply have no row.
--
-- "In the app" is `presence`: the app calls check_in() when it opens, when it
-- comes back to the front, and every 30 seconds while it is on screen
-- (src/lib/notices.ts), and each call stamps the caller's row. Online means
-- stamped within the last 75 seconds (presence_window(), below) — two
-- check-ins and some slack, so one lost request does not drop somebody who
-- is standing at the kettle. It is a
-- table of its own rather than a column on profiles because it is written
-- twice a minute, and profiles carries an updated_at that means something.
--
-- A brewing phone keeps checking in, so the brewer counts as online; it is
-- the app that holds the sheet back until the brew is saved or discarded.
--
-- `expires_at` is for the row that outlives its moment. Someone can be online
-- when a notice goes out and close the app before the next check-in picks it
-- up, and without an end that receipt would surface whenever they next opened
-- the app — exactly what "online only" promises not to do. The script gives
-- an online notice an hour unless told otherwise, and an `all` notice none.
--
-- Nobody reads or writes these tables directly, for the same reason as
-- label_scans: RLS is on with no policies, and the app's only ways in are the
-- two functions below, which take the person from auth.uid() and so can only
-- ever stamp, read or mark the caller's own rows. Sending is a third
-- function, for the script and for an admin, that refuses everybody else.
--
-- `link` is a path inside the app and nothing else — the pattern has no room
-- for a scheme, a dot, or the empty segment that makes `//host` an address —
-- so a notice can open /whats-new and cannot send anyone off to another site. The body is plain text; the app sets it as text.
-- ---------------------------------------------------------------------------

create table if not exists public.notices (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(btrim(title)) between 1 and 80),
  body        text not null check (char_length(btrim(body)) between 1 and 600),
  link        text check (link is null or link ~ '^/([A-Za-z0-9_-]+/?)*(#[A-Za-z0-9_-]+)?$'),
  link_label  text check (link_label is null or char_length(btrim(link_label)) between 1 and 30),
  reach       text not null check (reach in ('online', 'all')),
  -- What was asked for, kept so `npm run notify -- --list` can say so. Who
  -- actually got it is the receipts, not this.
  audience    text not null check (audience in ('everyone', 'selected')),
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists public.notice_receipts (
  notice_id   uuid not null references public.notices (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  seen_at     timestamptz,
  created_at  timestamptz not null default now(),
  primary key (notice_id, user_id)
);

-- The only question the app ever asks: what has this person not seen yet.
create index if not exists notice_receipts_unseen_idx
  on public.notice_receipts (user_id) where seen_at is null;

create table if not exists public.presence (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  seen_at  timestamptz not null default now()
);

-- How recently a stamp must be for its owner to count as in the app. Said
-- once, here, because two things ask it and must get the same answer: who an
-- online notice goes to, and who the admin screen shows as online. The app
-- checks in every 30 seconds (CHECK_IN_MS in src/lib/notices.ts); change the
-- two together. Nothing outside the functions in this file needs to call it.
create or replace function public.presence_window()
returns interval
language sql
immutable
set search_path = ''
as $$ select interval '75 seconds' $$;

revoke all on function public.presence_window() from public, anon, authenticated;

alter table public.notices         enable row level security;
alter table public.notice_receipts enable row level security;
alter table public.presence        enable row level security;

-- No policies, and no table privileges for the roles a browser can hold
-- either: a project can be set to grant those on every new table, and RLS
-- alone would then be the only thing in the way. The script reads and recalls
-- with the service role, which is granted here rather than assumed.
revoke all on public.notices, public.notice_receipts, public.presence from anon, authenticated;
grant select, insert, update, delete on public.notices, public.notice_receipts, public.presence to service_role;

-- "I am here", and what is waiting for me. One call does both, so being
-- counted as online and being handed a notice cannot drift apart: whoever is
-- online by this function's stamp is, by the same request, about to be given
-- whatever was sent to them.
--
-- security definer because the tables have no policies; no arguments, so
-- auth.uid() is the only person it can stamp or read for.
create or replace function public.check_in()
returns table (
  id          uuid,
  title       text,
  body        text,
  link        text,
  link_label  text,
  expires_at  timestamptz,
  sent_at     timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'not authenticated';
  end if;

  insert into public.presence (user_id, seen_at) values (uid, now())
  on conflict (user_id) do update set seen_at = excluded.seen_at;

  return query
    select n.id, n.title, n.body, n.link, n.link_label, n.expires_at, n.created_at
      from public.notice_receipts r
      join public.notices n on n.id = r.notice_id
     where r.user_id = uid
       and r.seen_at is null
       and (n.expires_at is null or n.expires_at > now())
     order by n.created_at;
end;
$$;

revoke all on function public.check_in() from public, anon;
grant execute on function public.check_in() to authenticated;

-- Dismissed. The one argument names a notice, not a person: the row marked is
-- the caller's own receipt for it, and a notice they were never sent matches
-- nothing.
create or replace function public.mark_notice_seen(p_notice uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'not authenticated';
  end if;
  update public.notice_receipts r
     set seen_at = now()
   where r.notice_id = p_notice and r.user_id = uid and r.seen_at is null;
end;
$$;

revoke all on function public.mark_notice_seen(uuid) from public, anon;
grant execute on function public.mark_notice_seen(uuid) to authenticated;

-- Told at once. The app would find a new notice at its next check-in, up to
-- half a minute away; this says "something changed" on a Realtime topic the
-- moment a notice is written or taken back, and every open phone checks in
-- then instead (src/lib/notices.ts).
--
-- The signal carries no notice and no names. A phone that hears it asks
-- check_in() what it would have asked anyway, so who sees what is still
-- decided by the receipts. That is why it is one topic for everybody and not
-- one per person, and why hearing it gives nothing away beyond the fact and
-- the time of a send.
--
-- A trigger rather than a line in send_notice(), so there is one place for
-- it and no caller to forget it: the function, an admin's recall, and the
-- script's recall, which is a plain delete. Per row, so a dry run, a send
-- that reaches nobody, and a recall of something already gone say nothing.
-- It is part of the transaction that wrote the notice, and Realtime reads it
-- once that commits — by which time the receipts are there to be asked for,
-- and a send that rolled back never signalled at all.
--
-- It must never be the reason a send fails. realtime.send() already turns
-- its own failures into a warning; the handler here is for the case where it
-- cannot be called at all. With no signal, a phone is as it was before this
-- existed: it asks at the next half minute.
--
-- Realtime's table is partitioned by day, and on this project it had no
-- partitions at all before any client had ever connected, so a signal
-- written with nobody listening may have nowhere to land. That is the
-- warning above and nothing lost: there was nobody to tell.
--
-- security definer so that it runs the same whoever touched the row. Phones
-- cannot raise it: nothing below lets the signed-in role write to Realtime's
-- table. "Allow public access" in the project's Realtime settings is meant
-- to be off as well, so that this restricted topic is the only kind there
-- is; that is a project setting, and nothing in this file can make it so.
create or replace function public.signal_notices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('at', now()),
      case tg_op when 'INSERT' then 'sent' else 'recalled' end,
      'notices',
      true
    );
  exception when others then
    null;
  end;
  return null;
end;
$$;

revoke all on function public.signal_notices() from public, anon, authenticated;

drop trigger if exists notices_signal on public.notices;
create trigger notices_signal
  after insert or delete on public.notices
  for each row execute function public.signal_notices();

-- Who may listen: any signed-in account, to this topic and no other. Realtime
-- asks this of its own table when a phone joins a private channel, with
-- realtime.topic() set to the topic being joined. There is no insert policy
-- and that is the other half of the rule — no phone may speak here.
drop policy if exists "signed-in accounts hear that a notice was sent" on realtime.messages;
create policy "signed-in accounts hear that a notice was sent" on realtime.messages
  for select to authenticated
  using (realtime.topic() = 'notices' and extension = 'broadcast');

-- Sending. `p_recipients` is everyone the notice may go to, as the script
-- worked it out (every confirmed account, or the named ones); `p_reach` then
-- narrows it here, in the same statement that writes the receipts, so who
-- counts as online is decided at one instant and not between two requests.
--
-- A dry run is the default and returns who would get it without writing
-- anything, from the very query a send uses — the preview cannot disagree
-- with the send about who is online. A send that reaches nobody writes
-- nothing either: a notice with no receipts is only clutter in the list.
--
-- Returns one row per recipient; `notice` is null on a dry run.
--
-- Two callers and no others: the script, which comes as the service role,
-- and an admin signed in to the app's admin screen (is_admin(), in the Admin
-- block below). The signed-in role can therefore execute it, and what stands
-- between an ordinary account and everyone's phone is the check in the first
-- lines of the body — so that check comes before anything else, and
-- scripts/check-notices-sql.mjs tries it from an account that is not one.
-- It used to be revoked from the signed-in role outright, which was a second
-- lock; an admin screen cannot exist behind it.
create or replace function public.send_notice(
  p_title       text,
  p_body        text,
  p_recipients  uuid[],
  p_reach       text,
  p_audience    text,
  p_link        text default null,
  p_link_label  text default null,
  p_expires_at  timestamptz default null,
  p_dry_run     boolean default true
)
returns table (notice uuid, recipient uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen uuid[];
  nid    uuid;
begin
  -- No claims at all is the SQL editor or the Management API, which is the
  -- owner by another door.
  if not (coalesce(auth.jwt() ->> 'role', 'service_role') = 'service_role' or public.is_admin()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_reach is null or p_reach not in ('online', 'all') then
    raise exception 'reach must be online or all';
  end if;

  select coalesce(array_agg(u.id), '{}') into chosen
    from auth.users u
   where u.id = any (p_recipients)
     and (
       p_reach = 'all'
       or exists (
         select 1 from public.presence p
          where p.user_id = u.id and p.seen_at > now() - public.presence_window()
       )
     );

  if p_dry_run or cardinality(chosen) = 0 then
    return query select null::uuid, c from unnest(chosen) as c;
    return;
  end if;

  insert into public.notices as n (title, body, link, link_label, reach, audience, expires_at)
  values (btrim(p_title), btrim(p_body), p_link, p_link_label, p_reach, p_audience, p_expires_at)
  returning n.id into nid;

  insert into public.notice_receipts (notice_id, user_id)
  select nid, c from unnest(chosen) as c;

  return query select nid, c from unnest(chosen) as c;
end;
$$;

revoke all on function public.send_notice(text, text, uuid[], text, text, text, text, timestamptz, boolean)
  from public, anon;
grant execute on function public.send_notice(text, text, uuid[], text, text, text, text, timestamptz, boolean)
  to authenticated, service_role;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Admin — the owner's screen inside the app
--
-- /admin in the app (src/routes/Admin.tsx): write a notice and send it, see
-- who has opened each one, take one back, and see who has an account and who
-- is in the app now. It does from a phone what `npm run notify` does from the
-- Mac, through the same send_notice().
--
-- Who is an admin is a row in `account_roles`, checked by is_admin() at the
-- top of every function here, on every call. Not a claim in the sign-in
-- token: a token is good for an hour after it is issued, and taking the role
-- away should take effect on the next request, not the next refresh.
--
-- `admin` and `internal` rows are written by hand — the SQL editor, or the
-- Management API — and no function grants either. Nothing a signed-in
-- account can call adds an admin, so the only way to become one is to
-- already administer the project. The third role, `cafe` (Work mode), is the
-- exception: an admin grants it from the screen, through admin_set_work() in
-- the Work block, which can write that role and no other.
--
-- The second role, `internal`, marks an account as one of ours: the e2e and
-- demo accounts the check scripts and screenshots sign in as. The admin
-- screen leaves those out of "everyone", for the reason the script does — a
-- notice waiting on the e2e account is a sheet over whatever a check taps
-- next. The script takes the same two accounts from its .local files, so a
-- new account of ours wants a row here as well as a line there.
--
-- What an admin can read is the account list — address, when it was made,
-- whether it is confirmed, when it was last in the app — and the notices
-- with their receipts. Nothing here reads anybody's brews, coffees or
-- photos: the privacy page says nobody else can, and being an admin is not
-- an exception to it. A function that needs more than this should be argued
-- for there first.
--
-- Everything is a security definer function because the tables it reads have
-- no policies (and auth.users is not readable by the signed-in role at all).
-- Each begins with the same check and raises 42501, which the API turns into
-- a 403, so the app can tell "you are not an admin" from a fault.
-- ---------------------------------------------------------------------------

create table if not exists public.account_roles (
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('admin', 'internal')),
  created_at  timestamptz not null default now(),
  primary key (user_id, role)
);

alter table public.account_roles enable row level security;

revoke all on public.account_roles from anon, authenticated;
grant select, insert, delete on public.account_roles to service_role;

-- Whether the caller is an admin. Also what the app asks before it shows the
-- way in, which is a courtesy and not the lock: the lock is this same
-- question asked again inside each function below.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.account_roles r
     where r.user_id = auth.uid() and r.role = 'admin'
  )
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Every account, oldest first. `online` is decided here, by the same window
-- send_notice() uses, so the screen and a send cannot disagree about it by
-- more than the seconds between them.
-- Dropped first because its columns grew (`cafe`, for Work mode), and a
-- function's result columns cannot change in place. Extra columns are
-- ignored by an app from before them.
drop function if exists public.admin_people();
create or replace function public.admin_people()
returns table (
  id            uuid,
  email         text,
  confirmed     boolean,
  joined_at     timestamptz,
  last_seen_at  timestamptz,
  online        boolean,
  internal      boolean,
  admin         boolean,
  cafe          boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select u.id,
           u.email::text,
           u.email_confirmed_at is not null,
           u.created_at,
           p.seen_at,
           coalesce(p.seen_at > now() - public.presence_window(), false),
           exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = 'internal'),
           exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = 'admin'),
           exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = 'cafe')
      from auth.users u
      left join public.presence p on p.user_id = u.id
     order by u.created_at;
end;
$$;

revoke all on function public.admin_people() from public, anon;
grant execute on function public.admin_people() to authenticated;

-- The last thirty notices, newest first, each with who it went to and
-- whether they have opened it. The address is null for an account deleted
-- since: its receipts went with it, so in practice it is not seen here.
create or replace function public.admin_notices()
returns table (
  id          uuid,
  title       text,
  body        text,
  link        text,
  link_label  text,
  reach       text,
  audience    text,
  expires_at  timestamptz,
  sent_at     timestamptz,
  receipts    jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  return query
    select n.id, n.title, n.body, n.link, n.link_label, n.reach, n.audience, n.expires_at, n.created_at,
           coalesce(
             (
               select jsonb_agg(
                        jsonb_build_object('user_id', r.user_id, 'email', u.email, 'seen_at', r.seen_at)
                        order by u.email
                      )
                 from public.notice_receipts r
                 left join auth.users u on u.id = r.user_id
                where r.notice_id = n.id
             ),
             '[]'::jsonb
           )
      from public.notices n
     order by n.created_at desc
     limit 30;
end;
$$;

revoke all on function public.admin_notices() from public, anon;
grant execute on function public.admin_notices() to authenticated;

-- Take one back. The receipts go with it (on delete cascade), so whoever has
-- not opened it never will. A phone showing it at this moment keeps showing
-- it until it is dismissed.
create or replace function public.admin_recall_notice(p_notice uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.notices n where n.id = p_notice;
end;
$$;

revoke all on function public.admin_recall_notice(uuid) from public, anon;
grant execute on function public.admin_recall_notice(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Work — the café's coffees and their recipes, shared by whoever works there
--
-- Work mode (src/lib/work.ts) is the Brew tab for a café bar: V60 only,
-- the shop's specialty coffees only, and a few recipes for each one, ready
-- to start. Nothing brewed in it is saved.
--
-- These are the only rows in the app that more than one account reads.
-- Everything else is `auth.uid() = user_id`; here the question is whether
-- the account works there, which is a row in `account_roles` with the role
-- `cafe`, written by hand like the other two roles (an admin reads them too,
-- since the admin is who keeps the list). Reading is a policy that asks
-- `works_here()`; writing is a policy that asks `is_admin()`, so a barista
-- can brew every recipe and change none.
--
-- A coffee is the shop's product (`shop_id` is its WooCommerce id), kept as
-- the app shows it: names in English, the flavours in English, and whether
-- the shop says it is in stock. `listed` is the owner's: a coffee can be
-- taken off the list without forgetting its recipes.
--
-- A recipe is the suggester's own answer, kept whole in `suggestion`, the
-- jsonb the suggest-brew function returns, so the phone turns it into a
-- setup with the same code that handles a suggestion (`toSetup` and
-- `guideFrom`), clamps and all. One per cup per coffee: Clarity, Sweetness
-- and Body (suggest-brew/cups.ts). The first set was written by hand, in
-- that same shape, so as not to spend the API on them; later ones come from
-- the admin screen through the function, as any suggestion does.
-- ---------------------------------------------------------------------------

alter table public.account_roles drop constraint if exists account_roles_role_check;
alter table public.account_roles
  add constraint account_roles_role_check check (role in ('admin', 'internal', 'cafe'));

create or replace function public.works_here()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.account_roles r
     where r.user_id = auth.uid() and r.role in ('cafe', 'admin')
  )
$$;

revoke all on function public.works_here() from public, anon;
grant execute on function public.works_here() to authenticated;

-- Giving someone Work mode, from the admin screen (Admin → Work).
--
-- The one function that writes `account_roles`, and it writes only `cafe`.
-- The rule above, that no function grants a role, was about `admin`, which
-- is the key to every address and every phone; `cafe` opens the bar's
-- coffees and nothing else, and the owner asked to hand it out from his
-- phone. `admin` and `internal` stay hand-written. Same three lines first as
-- every admin function, and the same test (scripts/check-notices-sql.mjs).
create or replace function public.admin_set_work(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_on then
    insert into public.account_roles (user_id, role) values (p_user, 'cafe')
      on conflict do nothing;
  else
    delete from public.account_roles r where r.user_id = p_user and r.role = 'cafe';
  end if;
end;
$$;

revoke all on function public.admin_set_work(uuid, boolean) from public, anon;
grant execute on function public.admin_set_work(uuid, boolean) to authenticated;

create table if not exists public.work_coffees (
  id          uuid primary key default gen_random_uuid(),
  shop_id     bigint unique,
  name        text not null check (length(trim(name)) > 0),
  origin      text,
  process     text,
  roast       text,
  flavours    text,
  link        text,
  in_stock    boolean not null default true,
  listed      boolean not null default true,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.work_recipes (
  id          uuid primary key default gen_random_uuid(),
  coffee_id   uuid not null references public.work_coffees (id) on delete cascade,
  cup         text not null check (cup in ('clarity', 'sweetness', 'body', 'double', 'iced', 'two')),
  suggestion  jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (coffee_id, cup)
);

-- The double bloom came a day after the three cups, as a fourth recipe per
-- coffee, the iced recipe after it as a fifth, and a 2-cup recipe as a sixth. `create table if not exists` leaves an existing table's check as it
-- was, so the check is put back here with the new name in it.
alter table public.work_recipes drop constraint if exists work_recipes_cup_check;
alter table public.work_recipes add constraint work_recipes_cup_check
  check (cup in ('clarity', 'sweetness', 'body', 'double', 'iced', 'two'));

-- About this coffee: what it is and where it is from, in English and Hebrew,
-- for the Work card (scripts/work/about.mjs, written by scripts/work-about.mjs).
-- Plain text, paragraphs separated by a blank line. Nullable and additive, so
-- a phone on an older build, which selects `*`, only gets two keys it ignores.
alter table public.work_coffees add column if not exists about_en text;
alter table public.work_coffees add column if not exists about_he text;

alter table public.work_coffees enable row level security;
alter table public.work_recipes enable row level security;

drop policy if exists "work coffees: read" on public.work_coffees;
create policy "work coffees: read" on public.work_coffees
  for select to authenticated using (public.works_here());
drop policy if exists "work coffees: admin writes" on public.work_coffees;
create policy "work coffees: admin writes" on public.work_coffees
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "work recipes: read" on public.work_recipes;
create policy "work recipes: read" on public.work_recipes
  for select to authenticated using (public.works_here());
drop policy if exists "work recipes: admin writes" on public.work_recipes;
create policy "work recipes: admin writes" on public.work_recipes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.work_coffees, public.work_recipes from anon;
-- The project's default grants also hand the signed-in role truncate,
-- references and trigger. Truncate is not subject to row-level security, so
-- it goes: these are the one set of rows that other accounts depend on.
revoke truncate, references, trigger on public.work_coffees, public.work_recipes from authenticated;
grant select, insert, update, delete on public.work_coffees, public.work_recipes to authenticated;
grant all on public.work_coffees, public.work_recipes to service_role;

drop trigger if exists work_coffees_touch on public.work_coffees;
create trigger work_coffees_touch before update on public.work_coffees
  for each row execute function public.touch_updated_at();
drop trigger if exists work_recipes_touch on public.work_recipes;
create trigger work_recipes_touch before update on public.work_recipes
  for each row execute function public.touch_updated_at();

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Cupping — the sheets sent from a cupping table, for the results screen
--
-- Added for a workshop at the café on 2026-11-29 and meant to be dropped after
-- it; the owner kept the Cupping tab (src/lib/cupping.ts), so it stays.
--
-- Scoring stays on the phone; this is only what someone chose to send with
-- "Send my sheet", under a first name they typed, so the table's results can
-- be put on one screen and talked over. One row per person per table code,
-- replaced each time they send again. A sheet carries its own bowls (which
-- coffee is behind each letter) so the results need nothing else to read it.
--
-- Whoever works at the café reads every sheet, the same circle that reads
-- the Work coffees, since a cupping is done together and its results are
-- the point. Each writes and deletes only their own.
-- ---------------------------------------------------------------------------

create table if not exists public.cupping_sheets (
  table_code  text not null check (table_code ~ '^[2-9A-Z]{3,9}$'),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  sheet       jsonb not null check (octet_length(sheet::text) < 60000),
  updated_at  timestamptz not null default now(),
  primary key (table_code, user_id)
);

alter table public.cupping_sheets enable row level security;

drop policy if exists "cupping sheets: read" on public.cupping_sheets;
create policy "cupping sheets: read" on public.cupping_sheets
  for select to authenticated using (public.works_here());
drop policy if exists "cupping sheets: send own" on public.cupping_sheets;
create policy "cupping sheets: send own" on public.cupping_sheets
  for insert to authenticated with check (user_id = auth.uid() and public.works_here());
drop policy if exists "cupping sheets: resend own" on public.cupping_sheets;
create policy "cupping sheets: resend own" on public.cupping_sheets
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.works_here());
drop policy if exists "cupping sheets: delete own" on public.cupping_sheets;
create policy "cupping sheets: delete own" on public.cupping_sheets
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.cupping_sheets from anon;
revoke truncate, references, trigger on public.cupping_sheets from authenticated;
grant select, insert, update, delete on public.cupping_sheets to authenticated;
grant all on public.cupping_sheets to service_role;

drop trigger if exists cupping_sheets_touch on public.cupping_sheets;
create trigger cupping_sheets_touch before update on public.cupping_sheets
  for each row execute function public.touch_updated_at();

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Cupping — who set a table, and whether its coffees are revealed
--
-- Added 2026-12-09. Until then the reveal was each phone's own button, so
-- anyone who joined a table could tap Reveal and see what was in the bowls
-- before scoring them, and so could anyone opening the results screen. Now
-- the phone that sets the table is its host, and only the host reveals, for
-- every phone and the results screen at once.
--
-- One row per table code. A code is the coffees and their order (see
-- src/lib/cupping.ts), so the same choice made another day comes out as the
-- same code: setting a code takes it over when the row is the caller's own
-- or more than twelve hours old, and starts it blind again. Inside those
-- twelve hours somebody else setting the same code is setting the same
-- table, and joins it rather than hosting it.
--
-- Read by whoever works at the café, like the sheets. Nobody writes the
-- table directly: the two functions below are the only way in, and the
-- reveal checks the host on every call, so a joined phone cannot reveal
-- however it asks.
--
-- What this does not stop: a joined phone holds the bowls' names (it needs
-- them for the reveal, which must work in a room with poor Wi-Fi once it
-- comes), so someone reading the phone's storage could see them. That is
-- cheating with tools, not with a button.
-- ---------------------------------------------------------------------------

create table if not exists public.cupping_tables (
  table_code  text primary key check (table_code ~ '^[2-9A-Z]{3,9}$'),
  host        uuid not null references auth.users (id) on delete cascade,
  revealed    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.cupping_tables enable row level security;

drop policy if exists "cupping tables: read" on public.cupping_tables;
create policy "cupping tables: read" on public.cupping_tables
  for select to authenticated using (public.works_here());

revoke all on public.cupping_tables from anon;
revoke insert, update, delete, truncate, references, trigger on public.cupping_tables from authenticated;
grant select on public.cupping_tables to authenticated;
grant all on public.cupping_tables to service_role;

drop trigger if exists cupping_tables_touch on public.cupping_tables;
create trigger cupping_tables_touch before update on public.cupping_tables
  for each row execute function public.touch_updated_at();

-- Set a table: the caller becomes its host, blind, unless someone else set
-- the same code within twelve hours. Answers whether the caller is the host.
create or replace function public.open_cupping_table(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.works_here() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.cupping_tables (table_code, host) values (p_code, auth.uid())
    on conflict (table_code) do update
      set host = excluded.host, revealed = false, created_at = now()
      where public.cupping_tables.host = auth.uid()
         or public.cupping_tables.created_at < now() - interval '12 hours';
  return exists (
    select 1 from public.cupping_tables t where t.table_code = p_code and t.host = auth.uid()
  );
end;
$$;

-- Reveal a table's coffees, or put them away again: the host only. Answers
-- whether anything changed, which is false for anyone else.
create or replace function public.reveal_cupping_table(p_code text, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.works_here() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.cupping_tables t set revealed = p_on
   where t.table_code = p_code and t.host = auth.uid();
  return found;
end;
$$;

revoke all on function public.open_cupping_table(text) from public, anon;
grant execute on function public.open_cupping_table(text) to authenticated;
revoke all on function public.reveal_cupping_table(text, boolean) from public, anon;
grant execute on function public.reveal_cupping_table(text, boolean) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- library_recipes — the premade recipes everyone can browse
--
-- For someone who wants a particular recipe, or would rather not ask the
-- suggester for one. Not a coffee's: some are made for a kind of flavour
-- (`flavours`, the words in src/lib/library.ts) and say what they suit in a
-- few words (`suits`, "Washed Ethiopian"), and none points at a bag.
--
-- `setup` is the same shape as `recipes.setup`, so the app loads one with the
-- same code, and saving one to your own recipes is a copy of the row.
--
-- Everyone signed in reads the listed ones; only an admin writes, the same
-- arrangement as the Work recipes. Nobody's own recipes are in here, and
-- nothing here says who brewed what: that is `brews.recipe_id`, which is on
-- the person's own rows and read by them alone.
--
-- Filled by scripts/library-seed.mjs, which matches on `id`.
-- ---------------------------------------------------------------------------

create table if not exists public.library_recipes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  method      text not null,
  setup       jsonb not null check (jsonb_typeof(setup) = 'object'),
  summary     text not null default '',
  suits       text,
  flavours    text[] not null default '{}',
  listed      boolean not null default true,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.library_recipes enable row level security;

drop policy if exists "library recipes: read" on public.library_recipes;
create policy "library recipes: read" on public.library_recipes
  for select to authenticated using (listed or (select public.is_admin()));
drop policy if exists "library recipes: admin writes" on public.library_recipes;
create policy "library recipes: admin writes" on public.library_recipes
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.library_recipes from anon;
revoke truncate, references, trigger on public.library_recipes from authenticated;
grant select, insert, update, delete on public.library_recipes to authenticated;
grant all on public.library_recipes to service_role;

drop trigger if exists library_recipes_touch on public.library_recipes;
create trigger library_recipes_touch before update on public.library_recipes
  for each row execute function public.touch_updated_at();

notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------------
-- library_recipes.award, .source — whose recipe it is, and where it is written
--
-- For the ones that won something: `award` is the title and the year ("World
-- Brewers Cup 2025") and is what puts a recipe under Champions rather than in
-- the library's own list, and `source` is the page its figures were read
-- from, linked on the recipe. Both null on a recipe that is nobody's.
-- ---------------------------------------------------------------------------

alter table public.library_recipes add column if not exists award text;
alter table public.library_recipes add column if not exists source text
  check (source is null or source like 'https://%');

notify pgrst, 'reload schema';
