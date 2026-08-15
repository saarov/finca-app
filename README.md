# Finca

Finca — Spanish for the farm or estate a coffee comes from.

A mobile-first PWA for dialling in coffee: method-specific brew timers, and a log of
every brew tied to the bag it came from.

- **Brew** — pick a method, set the recipe, run the timer. Espresso shows a live ratio and
  keeps counting past the target so overrun is visible; pour-over, AeroPress and French press
  run staged pours with water targets and a cue at each transition. The target time is
  editable at any point, including mid-brew.
- **Beans** — a photo catalogue of bags: roaster, region, process, roast date, days off roast.
- **History** — every brew, filterable by method and coffee, deletable, and repeatable with one
  tap. Each bag's page pins its best-rated brew as the recipe to reach for.

Data lives in your own Supabase project — Postgres plus private object storage for the photos —
so the journal is the same on every device you sign into.

## Setup

### 1. Create the schema

In the Supabase dashboard: **SQL Editor → New query**, paste the whole of
[`supabase/schema.sql`](supabase/schema.sql), and run it. It creates the `bags`, `brews` and
`profiles` tables, the Row Level Security policies, and the private `bag-photos` storage bucket.
Re-running it later is safe.

### 2. Point the app at the project

```sh
cp .env.example .env.local
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from **Project Settings → API**.

Both values are meant to reach the browser. RLS is what keeps each account's data private:
every policy in the schema is `auth.uid() = user_id`, so the anon key can only ever read or
write the signed-in user's own rows.

### 3. Run it

```sh
npm install
npm run dev
```

Vite binds to the network as well as localhost, so the address it prints under **Network** will
open on a phone on the same Wi-Fi.

## Auth

Email and password, plus magic links, both enabled by default in a new Supabase project.

If you would rather not confirm an email address while testing, turn off
**Authentication → Sign In / Providers → Email → Confirm email** in the dashboard.

## Scripts

| | |
|---|---|
| `npm run dev` | Dev server, bound to the local network |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run preview` | Serve the production build — needed to exercise the service worker |
| `npm run typecheck` | Types only |

## Installing to a phone

The service worker and the install prompt need HTTPS, so home-screen install works from a
deployed URL rather than from `npm run dev`. Once deployed: open in Safari, Share, **Add to Home
Screen**. It launches standalone, with no browser chrome.

## Layout

```
src/
  lib/         supabase client, auth, queries, storage,
               the brewing method table, the timer, formatting
  components/  shared UI primitives, icons, bag form, bottom nav
  routes/      one file per screen
supabase/      schema.sql
assets/        icon sources (PNGs in public/ are generated from these)
```

The design tokens are all in [`src/styles/theme.css`](src/styles/theme.css) — colours are
declared once per theme and mapped into Tailwind, so `bg-surface` and `text-ink` follow light
and dark automatically without `dark:` variants in the markup.
