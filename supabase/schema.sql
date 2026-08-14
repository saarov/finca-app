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
-- bags — the bean inventory
-- ---------------------------------------------------------------------------

-- A collection of every coffee, not an inventory of what is on the shelf:
-- bags are never marked finished, they just stop being brewed from.
create table if not exists public.bags (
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
  roast_date  date,
  photo_path  text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists bags_user_roast_idx
  on public.bags (user_id, roast_date desc, created_at desc);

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
-- Migrations
--
-- `create table if not exists` leaves an already-created table alone, so
-- changes to the definitions above are applied here for projects that ran an
-- earlier version of this file. All of it is safe to run repeatedly.
-- ---------------------------------------------------------------------------

-- Bags were once tracked as open or finished. They are a collection now.
drop index if exists public.bags_user_created_idx;
alter table public.bags drop column if exists is_finished;

-- Roast level, added after the first version.
alter table public.bags add column if not exists roast_level text;

-- Brews can carry a photo of their own.
alter table public.brews add column if not exists photo_path text;

-- Iced brews.
alter table public.brews add column if not exists is_iced boolean not null default false;
alter table public.brews add column if not exists ice_pct numeric(5, 2);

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

-- PostgREST caches the shape of the schema; make it pick these up at once
-- rather than on its next refresh.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists bags_touch_updated_at on public.bags;
create trigger bags_touch_updated_at
  before update on public.bags
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.bags     enable row level security;
alter table public.brews    enable row level security;

drop policy if exists "profiles are private" on public.profiles;
create policy "profiles are private" on public.profiles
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
