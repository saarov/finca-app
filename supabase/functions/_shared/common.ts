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
import { publishableKey } from './keys.ts'

/**
 * Sonnet 5.6 (from 2026-12-21; Sonnet 5.5 before it): the same price as
 * Sonnet 5.5, and better at using a tool it is given — which matters now
 * that the suggester looks grinders up on the web. It does not accept a
 * forced tool choice, which is why `callTool` asks for the tool in the
 * prompt and checks that it was used (see there).
 *
 * What moving from 5.5 changed, and where it is handled:
 *
 * - Effort defaults to medium rather than high. Every call here already
 *   names its effort (low for reading a label or a grinder, medium for a
 *   recipe), so nothing ran at the default and nothing moved. A level is
 *   not the same amount of thinking as on 5.5, though: the `suggest` log
 *   line's token counts are the place to see whether it thinks more or less.
 * - A strict tool can now end with `schema_enforcement_failed`: a 200 whose
 *   tool call never matched the schema. `callTool` throws that response away
 *   and asks again (see there).
 * - Thinking is always on, and it cannot be turned off; nothing here ever
 *   asked to. The thinking sent back with a turn is only accepted while the
 *   tools and earlier turns are unchanged, now on every account — which
 *   matters to `recheck` when it narrows the tools (see there).
 */
export const MODEL = 'claude-sonnet-5-6'

/**
 * The model that looks a coffee up online (suggest-brew/online.ts): reading
 * search results and pages for a few facts is extraction, and Haiku 5.5 does
 * it at a twentieth of Sonnet's price while a prompt stays under 100k tokens.
 * A lookup on Sonnet, inside the recipe call, was what made a suggestion cost
 * 30k tokens instead of 11k, and a miss sent back for a second look 80k: the
 * pages a search brings in are input, and a second turn reads them again.
 *
 * Two differences from MODEL, both handled in callTool: it has no server-side
 * fallback (the parameter is refused or ignored), and the search and fetch
 * tools it takes are the basic versions; the `_20260209` ones are listed for
 * Opus and Sonnet only.
 *
 * Still Haiku 5.5 when Sonnet moved to 5.6 (2026-12-21): there is no newer
 * Haiku, so there was nothing to move it to.
 */
export const LOOKUP_MODEL = 'claude-haiku-5-5'

/** The most of one fetched page Claude reads, in tokens (see callTool). */
export const FETCH_TOKENS = 12000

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
  const { data: allowed, error } = await asCaller(req).rpc('claim_label_scan')
  if (error) return reply(401, { error: 'unauthorized' })
  if (!allowed) return reply(429, { error: 'limit' })
  return null
}

/**
 * The caller's grinder and how they write grind settings, read here rather
 * than taken from the phone.
 *
 * The phone sends its copy too, but that copy is whatever its own read of the
 * profile managed — null when that read failed or had not come back — and a
 * suggestion made without the grinder is a suggestion in the wrong units.
 * Reading it here, as the caller, means it goes along every time the profile
 * can be reached at all. Null only when it cannot, for the phone's copy to
 * stand in.
 */
export async function callerProfile(
  req: Request,
): Promise<{ grinder: string | null; words: boolean } | null> {
  const { data, error } = await asCaller(req)
    .from('profiles')
    .select('default_grinder, grind_format')
    .maybeSingle()
  if (error) {
    console.error('profile', error.message)
    return null
  }
  const grinder = typeof data?.default_grinder === 'string' ? data.default_grinder.trim() : ''
  return { grinder: grinder || null, words: data?.grind_format === 'words' }
}

/** A Supabase client acting as whoever called: their JWT, the public key, RLS as usual. */
export function asCaller(req: Request) {
  return createClient(Deno.env.get('SUPABASE_URL')!, publishableKey(), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
}

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** The client sends ~150KB; 5MB of base64 is far past anything legitimate. */
export const MAX_IMAGE_CHARS = 5_000_000

/**
 * One call that ends in the given tool being used, answered with the tool's
 * input — or with the response to send back when Claude could not be reached
 * or never used it. The detail of a failure goes to the function's logs, not
 * to the phone.
 *
 * Sonnet refuses a forced `tool_choice`, so the tool is offered with
 * `auto`, asked for in the prompt, and checked for here. `strict` keeps the
 * guarantee forcing used to give — an input that matches the schema — and
 * one tool call at a time keeps a search from being requested in the same
 * breath as the answer, which the API would answer without running it.
 *
 * With `searches`, Claude may use web search first, up to that many times.
 * Searching runs on Anthropic's side inside the one request; the loop below
 * is for the two ways a turn can end early: `pause_turn` (a long search turn,
 * resumed by sending it back as it came) and a turn that ended in words
 * instead of the tool, which gets one plain reminder. Every turn is appended,
 * never edited, so the thinking the model did carries through.
 *
 * `strict` has one way to fail on Sonnet 5.6: a 200 with the stop reason
 * `schema_enforcement_failed`, when the tool call could not be made to match
 * the schema. Its tool call may be cut short or empty, so it is never used,
 * and the turn is not kept either; the same request goes again, once, which
 * the API says can succeed. A second failure is a failure like any other.
 * The answer is only taken from a turn that stopped for the tool
 * (`tool_use`), so a call cut off by `max_tokens` or a refusal is never read
 * as one.
 *
 * With `fetches`, Claude may also open pages, up to that many: the fetch
 * tool, which only opens an address already in the conversation, a search
 * result or a link on a page it fetched. It is for a page the search has
 * not indexed yet: Unico's new El Diviso Ombligón had no search result of
 * its own on 2026-11-06, while the category page that links to it did. Each
 * page is capped at FETCH_TOKENS, since a shop's page runs long and every
 * token of it is paid for again on a second turn.
 *
 * `sources` is every page the searches actually returned, and every page
 * fetched, across all the
 * turns, so a caller can hold a link Claude names to what it really saw
 * rather than to what it remembers. Empty when nothing was searched.
 *
 * `recheck`, when given, looks at the answer before it is accepted and may
 * send it back once, with a reason, as the tool's result; Claude then answers
 * again in the same conversation, searches and all. For a rule the prompt
 * states and the model sometimes skips, checked here rather than hoped for.
 * With `onlyDomain`, the turn that follows may search that one site and no
 * other: the search's own `allowed_domains`, because a `site:` written into
 * the query is ignored (tried 2026-11-06: "site:unicoffee.co.il Ethiopia
 * Sidamo" returned the same pages as the query without it). That turn has
 * its own `max_uses`. Narrowing changes the tools partway through the
 * conversation, and the thinking sent back from the turns before it was made
 * under the old tools: on Sonnet 5.6 that request is refused with a 400 on
 * every account (on Sonnet and Haiku 5.5 it depended on the account). So
 * once the tools have been narrowed, every later request asks the API to
 * drop the thinking that no longer matches (`drop_block`, a beta) rather
 * than refuse it; Claude answers again without its earlier reasoning, which
 * the reason sent back with the answer is there to make up for. Nothing
 * calls `recheck` with `onlyDomain` as of 2026-12-21, so this has not been
 * tried against the API; the first caller that does should check its logs.
 *
 * `usage` is what the call cost, summed over its turns: the turns, the
 * searches, the tokens each way and the time, for a caller to log. A search
 * brings its pages in as input, so it is the input tokens that grow with one.
 */
export async function callTool(
  apiKey: string,
  tool: { name: string; input_schema: unknown },
  content: unknown[],
  {
    maxTokens,
    effort,
    searches = 0,
    fetches = 0,
    recheck,
    model = MODEL,
    onlyDomain,
  }: {
    model?: string
    /** Hold the searches and fetches to this one site from the first turn. */
    onlyDomain?: string
    maxTokens: number
    effort: 'low' | 'medium' | 'high'
    searches?: number
    fetches?: number
    recheck?: (input: Record<string, unknown>, usage: CallUsage) => Recheck | null
  },
): Promise<{ input: Record<string, unknown>; sources: string[]; usage: CallUsage } | { failed: Response }> {
  const upstream = () => ({ failed: reply(502, { error: 'upstream' }) })
  const tools: Record<string, unknown>[] = [{ ...tool, input_schema: strictSchema(tool.input_schema), strict: true }]
  // Called directly rather than from inside code execution (the newer
  // versions' default, "dynamic filtering"), because that route refuses
  // `disable_parallel_tool_use` — and without it a search can be asked for
  // in the same breath as the answer, and the answer arrives unsearched. A
  // grinder lookup is a handful of results; there is little to filter.
  const newer = model !== LOOKUP_MODEL
  if (searches > 0) {
    tools.unshift(
      newer
        ? { type: 'web_search_20260209', name: 'web_search', max_uses: searches, allowed_callers: ['direct'] }
        : { type: 'web_search_20250305', name: 'web_search', max_uses: searches },
    )
  }
  // Between the search and the answer's tool: `tools[0]` stays the search
  // whenever there is one, and the answer's tool stays last.
  const fetchAt = tools.length - 1
  if (fetches > 0) {
    tools.splice(
      fetchAt,
      0,
      newer
        ? { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: fetches, max_content_tokens: FETCH_TOKENS, allowed_callers: ['direct'] }
        : { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: fetches, max_content_tokens: FETCH_TOKENS },
    )
  }
  if (onlyDomain) {
    for (let i = 0; i < tools.length - 1; i += 1) tools[i] = { ...tools[i], allowed_domains: [onlyDomain] }
  }
  const messages: { role: string; content: unknown }[] = [{ role: 'user', content }]
  let reminded = false
  let rechecked = false
  // Tools narrowed by `recheck`: from then on, mismatched thinking is dropped.
  let narrowed = false
  let resent = false
  const sources = new Set<string>()
  const started = Date.now()
  const usage: CallUsage = { turns: 0, searches: 0, inputTokens: 0, outputTokens: 0, ms: 0 }

  for (let turn = 0; turn < 4; turn += 1) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        // A decline by the safety classifiers is retried on another model
        // rather than coming back empty. Nothing about coffee should trip
        // them, but a refusal would otherwise read as "could not reach".
        ...(betas(newer, narrowed) ? { 'anthropic-beta': betas(newer, narrowed) } : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        output_config: { effort },
        ...(newer ? { fallbacks: 'default' } : {}),
        ...(narrowed ? { thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } } } : {}),
        tools,
        tool_choice: { type: 'auto', disable_parallel_tool_use: true },
        messages,
      }),
    })

    if (!res.ok) {
      console.error('anthropic', res.status, await res.text())
      return upstream()
    }

    const message = await res.json()
    usage.turns += 1
    usage.searches += message.usage?.server_tool_use?.web_search_requests ?? 0
    if (fetches > 0) usage.fetches = (usage.fetches ?? 0) + (message.usage?.server_tool_use?.web_fetch_requests ?? 0)
    usage.inputTokens += message.usage?.input_tokens ?? 0
    usage.outputTokens += message.usage?.output_tokens ?? 0
    usage.ms = Date.now() - started
    for (const part of message.content ?? []) {
      if (part?.type === 'web_fetch_tool_result' && typeof part.content?.url === 'string') sources.add(part.content.url)
      if (part?.type !== 'web_search_tool_result' || !Array.isArray(part.content)) continue
      for (const result of part.content) {
        if (result?.type === 'web_search_result' && typeof result.url === 'string') sources.add(result.url)
      }
    }
    // The tool call could not be made to match the schema (Sonnet 5.6). What
    // came back is not used and not kept: the same request goes once more.
    if (message.stop_reason === 'schema_enforcement_failed' && !resent) {
      resent = true
      console.error('anthropic', 'schema_enforcement_failed, asking again')
      continue
    }
    // Only a turn that stopped for the tool holds a whole call: one cut off
    // by max_tokens, a refusal or a failed schema may hold part of one.
    const call =
      message.stop_reason === 'tool_use'
        ? message.content?.find(
            (part: { type: string; name?: string }) => part.type === 'tool_use' && part.name === tool.name,
          )
        : undefined
    if (call?.input) {
      const again = !rechecked && recheck ? recheck(call.input, usage) : null
      if (!again) return { input: call.input, sources: [...sources], usage }
      rechecked = true
      usage.rechecked = true
      if (again.onlyDomain && searches > 0) {
        tools[0] = { ...tools[0], allowed_domains: [again.onlyDomain], max_uses: again.searches ?? searches }
        narrowed = true
      }
      if (again.onlyDomain && fetches > 0) {
        tools[fetchAt] = { ...tools[fetchAt], allowed_domains: [again.onlyDomain] }
        narrowed = true
      }
      messages.push({ role: 'assistant', content: message.content })
      messages.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, content: again.message, is_error: true }] })
      continue
    }

    if (message.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: message.content })
      continue
    }
    if (message.stop_reason === 'end_turn' && !reminded) {
      reminded = true
      messages.push({ role: 'assistant', content: message.content })
      messages.push({ role: 'user', content: `Now give your answer with the ${tool.name} tool.` })
      continue
    }
    console.error('anthropic', 'no tool call', message.stop_reason, JSON.stringify(message.stop_details ?? null))
    return upstream()
  }
  console.error('anthropic', 'no tool call after resuming')
  return upstream()
}

/**
 * The beta headers a request needs, comma-separated, or "" for none: the
 * server-side fallback on MODEL, and the thinking controls once `recheck`
 * has narrowed the tools (see callTool).
 */
function betas(newer: boolean, narrowed: boolean): string {
  return [
    ...(newer ? ['server-side-fallback-2026-07-01'] : []),
    ...(narrowed ? ['thinking-binding-controls-2026-08-01'] : []),
  ].join(',')
}

/** An answer sent back by `recheck`: why, and the one site its searches may use. */
export interface Recheck {
  message: string
  onlyDomain?: string
  /** How many searches the held turn may make; one is usually all a single site needs. */
  searches?: number
}

export interface CallUsage {
  turns: number
  searches: number
  inputTokens: number
  outputTokens: number
  ms: number
  /** Pages opened with the fetch tool, when it was offered. */
  fetches?: number
  /** The answer was sent back once by `recheck`. */
  rechecked?: boolean
}

/**
 * The schema in the form strict tool use accepts. Done here once rather than
 * written into each schema, where the next field added would be the one it
 * was forgotten on. Two rewrites:
 *
 * - `additionalProperties: false` on every object, which strict requires.
 * - A nullable field written as `type: ['string', 'null']` becomes
 *   `anyOf: [{ type: 'string', … }, { type: 'null' }]`. Strict checks an
 *   `enum` against the declared type as a whole, so `enum: ['Washed', null]`
 *   under a type list was refused outright ("Enum value 'Washed' does not
 *   match declared type"), taking both functions down with it.
 */
export function strictSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strictSchema)
  if (!schema || typeof schema !== 'object') return schema
  const node: Record<string, unknown> = Object.fromEntries(
    Object.entries(schema as Record<string, unknown>).map(([key, value]) => [
      key,
      key === 'properties'
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, strictSchema(v)]),
          )
        : key === 'items' || key === 'anyOf'
          ? strictSchema(value)
          : value,
    ]),
  )

  const type = node.type
  if (Array.isArray(type) && type.includes('null') && type.length === 2) {
    const { description, ...rest } = node
    const inner: Record<string, unknown> = { ...rest, type: type.find((t) => t !== 'null') }
    if (Array.isArray(inner.enum)) inner.enum = inner.enum.filter((v) => v !== null)
    if (inner.type === 'object') inner.additionalProperties = false
    return {
      anyOf: [inner, { type: 'null' }],
      ...(description === undefined ? {} : { description }),
    }
  }
  if (type === 'object') node.additionalProperties = false
  return node
}
