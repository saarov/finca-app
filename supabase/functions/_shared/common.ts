/**
 * What the two Claude functions share: the CORS reply, the daily allowance,
 * and the call to the Messages API.
 *
 * The allowance is one pot for both. `claim_label_scan()` predates the recipe
 * suggester and kept its name, but what it counts is calls to Claude made on
 * someone's behalf — 20 a day between reading labels and suggesting recipes —
 * which is the number that decides what a runaway loop could spend.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

export const MODEL = 'claude-sonnet-5'

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

/**
 * Claims one call from the caller's allowance, as the caller: their JWT and
 * the public anon key, so the count is always their own. Answers with the
 * response to send back when the claim fails, or null to carry on.
 */
export async function claimAllowance(req: Request): Promise<Response | null> {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: allowed, error } = await supabase.rpc('claim_label_scan')
  if (error) return reply(401, { error: 'unauthorized' })
  if (!allowed) return reply(429, { error: 'limit' })
  return null
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The client sends ~150KB; 5MB of base64 is far past anything legitimate. */
export const MAX_IMAGE_CHARS = 5_000_000

/**
 * One forced tool call, answered with the tool's input — or with the
 * response to send back when Claude could not be reached or did not call it.
 * The detail of a failure goes to the function's logs, not to the phone.
 */
export async function callTool(
  apiKey: string,
  tool: { name: string },
  content: unknown[],
  maxTokens: number,
): Promise<{ input: Record<string, unknown> } | { failed: Response }> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      tools: [tool],
      tool_choice: { type: 'tool', name: tool.name },
      messages: [{ role: 'user', content }],
    }),
  })

  if (!res.ok) {
    console.error('anthropic', res.status, await res.text())
    return { failed: reply(502, { error: 'upstream' }) }
  }

  const message = await res.json()
  const call = message.content?.find((part: { type: string }) => part.type === 'tool_use')
  if (!call?.input) return { failed: reply(502, { error: 'upstream' }) }
  return { input: call.input }
}
