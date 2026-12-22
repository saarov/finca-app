/**
 * scan-bag — reads a coffee bag's label from a photo, or the same details
 * from a screenshot of the roaster's or shop's page for the coffee.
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
 * Sonnet 5.5 and 5.6 do not allow that, so `callTool` asks for it and checks.)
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

// A roaster's page for one coffee is read as its label. It says in writing
// everything a label does and usually more (origin, farm, variety, process,
// notes), and refusing it sent someone holding a full product page off to
// find the bag, which is how suggest-brew used to behave too. The bar is the
// one a label has to clear, not a looser one: a page or a screenshot that
// only names a coffee is still refused, because a name alone would fill one
// field and leave the form looking read when it was not.
//
// The field keeps its name, `is_coffee_label`, though it now answers for a
// page as well. Renaming it would change nothing the phone sees (only the
// 422 does) and the shared label fields, which are the rest of the tool, are
// deliberately untouched: suggest-brew carries the same eight in a tool that
// is at the strict-tool limit on nullable fields.
const TOOL = {
  name: 'record_label',
  description: "Record what the coffee bag's label, or the coffee's page, says about the coffee.",
  input_schema: {
    type: 'object',
    properties: {
      is_coffee_label: {
        type: 'boolean',
        description:
          "True for a photo of a bag, box or tin of coffee beans, or a screenshot or photo of a roaster's or shop's page, card or listing for one particular coffee, when it shows at least what the coffee is (its origin, farm or name) plus something about it (process, roast level, variety or tasting notes). False for anything else, for a label that cannot be read at all, and for a page or screenshot that only names a coffee.",
      },
      ...LABEL_PROPERTIES,
    },
    required: ['is_coffee_label', ...LABEL_KEYS],
  },
}

const PROMPT = `This is a photo of a bag of coffee beans, or a screenshot of a roaster's or shop's page for one coffee. Read the label, or the page, and record what it says about the coffee with the record_label tool. Treat a page's details as its label: record what is written there about this coffee, and ignore prices, bag sizes, buttons, other coffees and the rest of the shop.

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
    // room for the thinking Sonnet always does as well as the answer.
    { maxTokens: 4000, effort: 'low' },
  )
  if ('failed' in answer) return answer.failed

  const { is_coffee_label, ...fields } = answer.input
  if (!is_coffee_label) return reply(422, { error: 'unreadable' })
  return reply(200, { fields })
})
