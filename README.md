# Finca

*Finca* is Spanish for the farm a coffee comes from.

It is an app for brewing coffee and remembering how it went. It times each brew, reads the
weight from a Bluetooth scale, and keeps every cup in a journal tied to the bag of beans it came
from. When a coffee tastes right, the recipe is there to repeat.

I started it in August 2026 for my own kitchen. It is now at v1.27, live at
[fincacafe.casa](https://fincacafe.casa), and a handful of other people use it on their phones.

| Brewing with a scale | The recipe library |
|---|---|
| ![The brewing screen: the weight on the scale, the timer, and a graph of the pour against the plan](docs/brewing.jpg) | ![The recipe library and a champion's recipe](docs/recipes.jpg) |

## What it does

- **Times four methods:** pour-over, espresso, AeroPress and French press, with staged pours and a
  water target for each.
- **Draws the pour live.** With a scale connected, the graph shows what was poured against the plan.
- **Keeps a journal** of coffees, bags and brews, with ratings, tasting notes and photos.
- **Works without a signal.** A brew saved offline waits on the phone and is sent later.
- **Reads a coffee bag from a photo** and suggests a recipe for it, using the Claude API.
- **Connects to an espresso machine** over Wi-Fi, in the iPhone app. I have tested the connection on a
  real machine.
- **Has a recipe library,** including eleven world champions' published recipes, each linked to its
  source.

## How it is built

| Part | Built with |
|---|---|
| App | React 19, TypeScript, Vite, Tailwind CSS 4; installable as a PWA |
| iPhone app | Capacitor, with Swift plugins for haptics, a Live Activity and an espresso machine |
| Backend | Supabase: Postgres, sign-in, private photo storage |
| Server functions | Deno, on Supabase Edge Functions |
| Hosting | Vercel |

## Problems worth a look

- **A timer that survives a locked phone.** Phones suspend timers in the background, so elapsed
  time is always worked out from the clock and never counted tick by tick.
  [`src/lib/useTimer.ts`](src/lib/useTimer.ts)
- **Saving a brew exactly once.** Each brew gets its id on the phone. If a save reaches the server
  but the reply is lost, sending it again does not create a second copy.
  [`src/lib/queue.ts`](src/lib/queue.ts)
- **Knowing when a brew is finished.** The timer stops when the dripper is lifted off the scale,
  and has to tell that apart from someone swirling it.
  [`src/lib/scale/autoStop.ts`](src/lib/scale/autoStop.ts)
- **Keeping each person's data private.** The rules are in the database itself, so a slip in the
  app should not show one person's journal to another. [`supabase/schema.sql`](supabase/schema.sql)
- **Not trusting the AI's numbers.** The app checks every figure in a suggested recipe before it
  reaches the timer. [`src/lib/brewSuggest.ts`](src/lib/brewSuggest.ts)

## How I worked

I built Finca with Claude Code, and most commits credit it. I decided what the app should do and
how it should feel, wrote the feedback for each round of changes, and tried each one on my phone
before it shipped. Claude wrote much of the code from those notes.

This repository is a cleaned copy of a private one. Working notes and private details have been
removed; the commits keep their original dates.

## What is not finished

- There is no unit test suite. Testing is done with [scripts](scripts) that drive the app in a
  browser, and by hand on a phone.
- The iPhone app is for my own phone and is not in the App Store.

## Running it

You need Node and a free [Supabase](https://supabase.com) project.

1. In Supabase, open **SQL Editor**, paste in [`supabase/schema.sql`](supabase/schema.sql) and run it.
2. Copy the settings file, then fill in the two values from your project's API settings:

   ```sh
   cp .env.example .env.local
   ```

3. Start the app:

   ```sh
   npm install
   npm run dev
   ```

Both values are meant to be public. The database rules are what protect the data. The two AI
features also need their Edge Functions deployed and an Anthropic API key set as a Supabase secret.

## Where things are

```
src/routes/          one file per screen
src/components/      shared interface pieces, charts, icons
src/lib/             timer, brewing methods, offline queue, scale and machine code
supabase/            database schema, server functions, email templates
ios/                 the iPhone app and its Swift plugins
scripts/             checks, screenshots and release tools
```
