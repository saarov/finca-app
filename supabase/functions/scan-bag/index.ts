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
 * caller's own and nobody can spend another person's allowance. The cap is
 * shared with `suggest-brew`; see _shared/common.ts.
 *
 * Why a tool rather than "reply in JSON": the tool is strict, so its input
 * is always the shape the form expects — process and roast level from the
 * app's own closed lists, a real date or nothing — instead of prose that has
 * to be picked apart and occasionally isn't JSON. (It used to be forced;
 * Sonnet 5.5 does not allow that, so `callTool` asks for it and checks.)
 */
import {
  CORS,
  IMAGE_TYPES,
  MAX_IMAGE_CHARS,
  callTool,
  claimAllowance,
  reply,
} from '../_shared/common.ts'
import { LABEL_KEYS, LABEL_PROPERTIES, LABEL_RULES } from '../_shared/label.ts'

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
      ...LABEL_PROPERTIES,
    },
    required: ['is_coffee_label', ...LABEL_KEYS],
  },
}

const PROMPT = `This is a photo of a bag of coffee beans. Read the label and record what it says with the record_label tool.

${LABEL_RULES}`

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
  if (typeof image !== 'string' || image.length === 0 || image.length > MAX_IMAGE_CHARS) {
    return reply(400, { error: 'bad_request' })
  }
  if (!IMAGE_TYPES.includes(mediaType)) return reply(400, { error: 'bad_request' })

  const refused = await claimAllowance(req)
  if (refused) return refused

  const today = new Date().toISOString().slice(0, 10)
  const answer = await callTool(
    apiKey,
    TOOL,
    [
      { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
      { type: 'text', text: PROMPT.replace('{today}', today) },
    ],
    // Reading a label is extraction, the job low effort is for. The cap has
    // room for the thinking Sonnet 5.5 always does as well as the answer.
    { maxTokens: 4000, effort: 'low' },
  )
  if ('failed' in answer) return answer.failed

  const { is_coffee_label, ...fields } = answer.input
  if (!is_coffee_label) return reply(422, { error: 'unreadable' })
  return reply(200, { fields })
})
