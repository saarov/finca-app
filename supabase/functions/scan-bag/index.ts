/**
 * scan-bag — reads a coffee bag's label from a photo.
 *
 * The browser sends a photo it has already shrunk (the same 1200px JPEG the
 * bag photo is uploaded as); this sends it to Claude and hands back the
 * coffee's fields, for the form to fill in and the person to check. Nothing
 * is saved here. The form is still the only thing that writes a coffee.
 *
 * Why here and not in the browser: the Anthropic key. It lives in this
 * project's Edge Function secrets (ANTHROPIC_API_KEY) and nowhere else — not
 * in Vercel, not in the bundle — the same rule as the service-role key.
 *
 * Who can call it: the gateway verifies the caller's Supabase JWT before this
 * code runs (verify_jwt is left at its default), and the daily cap is claimed
 * with that same JWT through `claim_label_scan()`, so the count is always the
 * caller's own and nobody can spend another person's allowance.
 *
 * Why a forced tool call rather than "reply in JSON": a tool's input schema
 * is enforced, so the answer is always the shape the form expects — process
 * and roast level from the app's own closed lists, a real date or nothing —
 * instead of prose that has to be picked apart and occasionally isn't JSON.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

const MODEL = 'claude-sonnet-5'

// Kept in step with PROCESSES and ROAST_LEVELS in src/lib/tastingNotes.ts:
// the form's selects only hold these, so anything else would be dropped.
const PROCESSES = ['Washed', 'Natural', 'Honey', 'Anaerobic', 'Carbonic maceration', 'Other']
const ROAST_LEVELS = ['Light', 'Medium', 'Dark']

const nullableString = (description: string) => ({ type: ['string', 'null'], description })

const TOOL = {
  name: 'record_label',
  description: 'Record what the coffee bag label says.',
  input_schema: {
    type: 'object',
    properties: {
      is_coffee_label: {
        type: 'boolean',
        description: 'False if the photo is not a coffee bag or its label cannot be read at all.',
      },
      name: nullableString(
        'The coffee as the bag names it, usually origin plus farm, lot or region, e.g. "Ethiopia Guji" or "Finca El Paraiso". Not the roaster.',
      ),
      roaster: nullableString('The roastery that sells it.'),
      region: nullableString('Where it was grown: region and/or country, e.g. "Guji, Ethiopia".'),
      process: {
        type: ['string', 'null'],
        enum: [...PROCESSES, null],
        description: 'Processing method, mapped to the closest option. Null if not printed.',
      },
      variety: nullableString('Variety or varieties, e.g. "Heirloom" or "Caturra, Bourbon".'),
      roast_level: {
        type: ['string', 'null'],
        enum: [...ROAST_LEVELS, null],
        description:
          'Only if the label states it (e.g. "light roast", "filter roast" is Light, "espresso roast" is Medium or Dark as printed). Null if not stated.',
      },
      notes: nullableString(
        'The tasting notes as printed, comma-separated, e.g. "Peach, jasmine, honey".',
      ),
      roast_date: nullableString(
        'The roast date as YYYY-MM-DD, only if a roast date is printed. Never a best-before date.',
      ),
    },
    required: [
      'is_coffee_label',
      'name',
      'roaster',
      'region',
      'process',
      'variety',
      'roast_level',
      'notes',
      'roast_date',
    ],
  },
}

// English whatever the label's language: the app is in English, and the
// generated covers colour a coffee by matching its notes against an English
// vocabulary of tasting notes, so "קרמל" would leave a bag grey where
// "Caramel" gives it a colour.
const PROMPT = `This is a photo of a bag of coffee beans. Read the label and record what it says with the record_label tool.

Only record what is actually printed on the label. If a field is not on the label, use null rather than guessing. Write every field in English: translate a label in another language, and transliterate names into their usual English spelling (a Hebrew label's טארזו is Tarrazú, קוסטה ריקה is Costa Rica). For English labels keep the label's own spelling, in normal capitalisation rather than all caps. Today is {today}; if a roast date has no year, assume the most recent one that is not in the future.`

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'method' })

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return reply(503, { error: 'not_configured' })

  let image: string
  let mediaType: string
  try {
    const body = await req.json()
    image = body.image
    mediaType = body.media_type ?? 'image/jpeg'
  } catch {
    return reply(400, { error: 'bad_request' })
  }
  // The client sends ~150KB; 5MB of base64 is far past anything legitimate.
  if (typeof image !== 'string' || image.length === 0 || image.length > 5_000_000) {
    return reply(400, { error: 'bad_request' })
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mediaType)) {
    return reply(400, { error: 'bad_request' })
  }

  // The allowance, claimed as the caller: their JWT, the public anon key.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: allowed, error: claimError } = await supabase.rpc('claim_label_scan')
  if (claimError) return reply(401, { error: 'unauthorized' })
  if (!allowed) return reply(429, { error: 'limit' })

  const today = new Date().toISOString().slice(0, 10)
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      tools: [TOOL],
      tool_choice: { type: 'tool', name: TOOL.name },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
            { type: 'text', text: PROMPT.replace('{today}', today) },
          ],
        },
      ],
    }),
  })

  if (!res.ok) {
    // The detail goes to the function's logs, not to the phone.
    console.error('anthropic', res.status, await res.text())
    return reply(502, { error: 'upstream' })
  }

  const message = await res.json()
  const call = message.content?.find((part: { type: string }) => part.type === 'tool_use')
  if (!call?.input) return reply(502, { error: 'upstream' })

  const { is_coffee_label, ...fields } = call.input
  if (!is_coffee_label) return reply(422, { error: 'unreadable' })
  return reply(200, { fields })
})
