/**
 * The function's side of the cups, without deploying it and without Claude.
 *
 * `suggest-brew` is Deno, and there is no Deno here, so this runs the real
 * handler in Node: `Deno.serve` is caught rather than served, the `npm:`
 * import is pointed at node_modules, and `fetch` answers for Supabase (the
 * allowance, the profile) and for Anthropic, where it replies with whatever
 * recipe the test wants Claude to have given. Nothing leaves this Mac and
 * nothing is spent.
 *
 * What it can say: what the function sends (the tool's schema, the prompt)
 * and what it sends back. The point of asking for the cup first is that
 * nothing else changes, so most of this is checking exactly that: the tool
 * is the same with a cup or without, and a request with no cup is the same
 * request it always was. What it cannot say is what Claude does with the
 * line about the cup. Only a deploy and a real call say that.
 *
 * The count of nullable fields is the one to watch. Anthropic allows sixteen
 * across a request and the recipe tool is at sixteen (see cups.ts); this
 * fails the day someone adds a seventeenth.
 *
 * The Iced button is checked the same way, since it is built the same way:
 * one paragraph when it is on, and nothing else.
 */
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    // `npm:@supabase/supabase-js@2` is Deno's spelling of the package this
    // repo already has installed.
    if (specifier.startsWith('npm:')) return next(specifier.slice(4).replace(/@[\d.]+$/, ''), context)
    return next(specifier, context)
  },
})

let failures = 0
const check = (ok, msg) => {
  if (!ok) failures++
  console.log((ok ? '  ok   ' : '  FAIL ') + msg)
}

const env = { ANTHROPIC_API_KEY: 'test', SUPABASE_URL: 'http://supabase.test', SUPABASE_ANON_KEY: 'anon' }
let handler
globalThis.Deno = { env: { get: (key) => env[key] }, serve: (h) => void (handler = h) }

// What Claude is made to answer, and what it was sent to get it.
let answer = {}
let sent = null
// The lookup (online.ts): what it answers, in turn when queued, the pages
// its searches and fetches "returned", and every request it was sent.
const NOTHING = { coffee: '', roaster: '', roaster_site: '', found: false, facts: '', source: '', shop: false }
let lookupAnswer = NOTHING
let lookupQueue = null
let lookups = []
let lookupFails = false
let searched = []
let fetched = []
// Search results put in the recipe call's own answer, which must not count.
let recipeSearched = []
// When set, Claude's answers in turn, one per call to Anthropic; every call
// it was sent is kept in `calls`.
let queue = null
let calls = []
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, init) => {
  const to = String(url instanceof Request ? url.url : url)
  if (to.includes('/rpc/claim_label_scan')) return json(true)
  if (to.includes('/rest/v1/profiles')) return json([{ default_grinder: 'Comandante C40', grind_format: 'numbers' }])
  if (to.startsWith('https://api.anthropic.com/')) {
    const request = JSON.parse(init.body)
    // The coffee's lookup is its own call (online.ts), told apart by its tool.
    if (request.tools.some((t) => t.name === 'report_coffee')) {
      lookups.push(request)
      if (lookupQueue?.length) lookupAnswer = lookupQueue.shift()
      if (lookupFails) return json({ error: { message: 'no' } }, 400)
      const found = searched.length
        ? [{ type: 'web_search_tool_result', content: searched.map((url) => ({ type: 'web_search_result', url, title: 'A page' })) }]
        : []
      const opened = fetched.map((url) => ({ type: 'web_fetch_tool_result', content: { type: 'web_fetch_result', url, content: { type: 'document' } } }))
      const usage = { server_tool_use: { web_search_requests: searched.length ? 1 : 0, web_fetch_requests: fetched.length } }
      return json({ stop_reason: 'tool_use', usage, content: [...found, ...opened, { type: 'tool_use', name: 'report_coffee', input: lookupAnswer }] })
    }
    sent = request
    calls.push(sent)
    if (queue?.length) answer = queue.shift()
    const results = recipeSearched.length
      ? [{ type: 'web_search_tool_result', content: recipeSearched.map((url) => ({ type: 'web_search_result', url, title: 'A page' })) }]
      : []
    return json({ stop_reason: 'tool_use', content: [...results, { type: 'tool_use', name: 'suggest_recipe', input: answer }] })
  }
  throw new Error(`unexpected request to ${to}`)
}

await import('../supabase/functions/suggest-brew/index.ts')

// A click grinder already looked up, sent the way a phone from before
// grinders were rows sends it, so no search is made.
const SCALE = {
  grinder: 'Comandante C40',
  found: true,
  mechanism: 'clicks',
  how: 'Counted clicks from zero.',
  example: '24',
  ranges: { espresso: '8–12', pourover: '20–28', aeropress: '16–22', frenchpress: '28–34' },
  checked: new Date().toISOString().slice(0, 10),
}
const COFFEE = { name: 'Ethiopia Guji', roaster: 'Small Batch Roastery', process: 'Washed', roast_level: 'Light', notes: 'Peach, jasmine' }
const RECIPE = {
  photo_shows: 'no_photo',
  verdict: 'ok',
  name: 'Sweet Guji V60',
  summary: 'A rounder cup that brings the peach forward.',
  dose_g: 15,
  ratio: 16,
  target_s: 180,
  temp_c: 93,
  grind: '24',
  grind_general: 'Medium-fine',
  grind_texture: 'like table salt',
  grind_note: 'A usual V60 starting point on the Comandante C40.',
  iced: false,
  ice_pct: null,
  pours: [
    { at_s: 0, water_g: 45 },
    { at_s: 45, water_g: 140 },
    { at_s: 90, water_g: 240 },
  ],
  drawdown_at_s: 125,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}

async function suggest(body, claude = RECIPE, pages = [], then = null) {
  answer = claude
  recipeSearched = pages
  queue = then ? [claude, ...then] : null
  calls = []
  lookups = []
  sent = null
  const res = await handler(
    new Request('http://fn.test/suggest-brew', {
      method: 'POST',
      headers: { Authorization: 'Bearer test', 'content-type': 'application/json' },
      body: JSON.stringify({ context: { grinder: 'Comandante C40', grinder_scale: SCALE }, ...body }),
    }),
  )
  return { status: res.status, ...(await res.json()), asked: sent && JSON.stringify(sent) }
}
const promptOf = (request) => JSON.parse(request).messages[0].content.at(-1).text
const toolOf = (request) => JSON.stringify(JSON.parse(request).tools)

/** How many fields of a schema may be null, the way the API counts them. */
function unions(schema) {
  if (!schema || typeof schema !== 'object') return 0
  return (Array.isArray(schema.anyOf) ? 1 : 0) + Object.values(schema).reduce((n, value) => n + unions(value), 0)
}

console.log('\nNo cup chosen')
const plain = await suggest({ method: 'pourover', saved_coffee: COFFEE })
check(plain.status === 200 && !('cup' in plain.suggestion), 'a recipe, and nothing said about a cup')
check(!/The cup they want/.test(promptOf(plain.asked)), 'the request does not mention one')
check(unions(JSON.parse(plain.asked).tools.at(-1).input_schema) === 16, 'the tool has sixteen nullable fields, the most the API allows')

console.log('\nA cup chosen')
for (const cup of ['clarity', 'sweetness', 'body']) {
  const out = await suggest({ method: 'pourover', saved_coffee: COFFEE, cup })
  const prompt = promptOf(out.asked)
  check(
    out.status === 200 && prompt.includes(`chosen with a button: ${cup}, which is`) && out.suggestion.cup === cup,
    `${cup}: the request asks for that cup, and the recipe comes back saying it was designed for it`,
  )
  check(
    toolOf(out.asked) === toolOf(plain.asked) && prompt.replace(/\n\nThe cup they want[^\n]*/, '') === promptOf(plain.asked),
    `${cup}: one paragraph is all that was added; the tool is the same one`,
  )
}
let out = await suggest({ method: 'pourover', saved_coffee: COFFEE, text: 'Make it iced.', cup: 'body' })
check(
  /What they wrote: """Make it iced\."""\n\nThe cup they want/.test(promptOf(out.asked)),
  'with words as well, both go along, the words first',
)
check(out.suggestion.name === 'Sweet Guji V60' && out.suggestion.grind === '24', 'and the recipe itself is passed on as it always was')

console.log('\nA cup that is not one, or not for this method')
for (const cup of ['strength', '', 7, { cup: 'body' }, 'toString']) {
  out = await suggest({ method: 'pourover', saved_coffee: COFFEE, cup })
  check(out.status === 200 && out.asked === plain.asked && !('cup' in out.suggestion), `${JSON.stringify(cup)} is ignored: the same request as with none`)
}
for (const method of ['espresso', 'aeropress', 'frenchpress']) {
  const answerFor = { ...RECIPE, pours: null, drawdown_at_s: null }
  const without = await suggest({ method, saved_coffee: COFFEE }, answerFor)
  out = await suggest({ method, saved_coffee: COFFEE, cup: 'body' }, answerFor)
  check(out.status === 200 && out.asked === without.asked && !('cup' in out.suggestion), `${method} has no cups: one sent with it changes nothing`)
}

console.log('\nA cup is not a coffee')
out = await suggest(
  { method: 'pourover', image: 'aGVsbG8=', cup: 'sweetness' },
  { ...RECIPE, photo_shows: 'other', verdict: 'ok' },
)
check(out.status === 422 && out.reason === 'not_coffee', 'a photo that is not of a bag is still refused, chip or no chip')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, { ...RECIPE, photo_shows: 'coffee_page', verdict: 'ok' })
check(out.status === 200 && 'suggestion' in out, 'a roaster\'s page for the coffee goes through, as a bag does')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, { ...RECIPE, photo_shows: 'coffee_page', verdict: 'unreadable' })
check(out.status === 422 && out.reason === 'unreadable', 'and a page that only names the coffee is still refused')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE, cup: 'sweetness' }, { ...RECIPE, verdict: 'too_little' })
check(out.status === 422 && out.reason === 'too_little' && !('suggestion' in out), 'and a refusal is still a refusal')
check(/does not count towards whether there is enough to go on/.test(promptOf(out.asked)), 'the request says so itself')
const bare = await handler(
  new Request('http://fn.test/suggest-brew', { method: 'POST', headers: { Authorization: 'Bearer test' }, body: JSON.stringify({ method: 'pourover', cup: 'body' }) }),
)
check(bare.status === 400, 'a cup with no photo, coffee or words is not a request')

console.log('\nIced, with the button')
const ICED = { ...RECIPE, iced: true, ice_pct: 35, pours: [{ at_s: 0, water_g: 30 }, { at_s: 45, water_g: 90 }, { at_s: 90, water_g: 156 }] }
out = await suggest({ method: 'pourover', saved_coffee: COFFEE, iced: true }, ICED)
let prompt = promptOf(out.asked)
check(out.status === 200 && /They want it iced, chosen with a button/.test(prompt), 'the request asks for it iced')
check(
  toolOf(out.asked) === toolOf(plain.asked) && prompt.replace(/\n\nThey want it iced[^\n]*/, '') === promptOf(plain.asked),
  'one paragraph is all that was added; the tool is the same one',
)
check(out.suggestion.iced === true && out.suggestion.ice_pct === 35, 'and the recipe comes back iced, as Claude gave it')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE, cup: 'clarity', iced: true }, ICED)
check(/The cup they want[^\n]*\n\nThey want it iced/.test(promptOf(out.asked)), 'with a cup as well, both go along, the cup first')
for (const iced of [false, 'true', 1, null]) {
  out = await suggest({ method: 'pourover', saved_coffee: COFFEE, iced })
  check(out.asked === plain.asked, `iced: ${JSON.stringify(iced)} is not a yes: the same request as with none`)
}
for (const method of ['espresso', 'aeropress', 'frenchpress']) {
  const answerFor = { ...RECIPE, pours: null, drawdown_at_s: null }
  const without = await suggest({ method, saved_coffee: COFFEE }, answerFor)
  out = await suggest({ method, saved_coffee: COFFEE, iced: true }, answerFor)
  check(out.asked === without.asked, `${method} is never iced: the button's yes changes nothing`)
}
out = await suggest({ method: 'pourover', image: 'aGVsbG8=', iced: true }, { ...ICED, photo_shows: 'other' })
check(out.status === 422 && out.reason === 'not_coffee', 'and iced is not a coffee: a photo of something else is still refused')

console.log('\nThe recipe call searches nothing; the lookup does, on the cheaper model')
/** A suggestion with the lookup made to answer `first` (and then `then`), its searches returning `pages`. */
async function look(body, first, pages = [], then = null, opened = []) {
  lookupAnswer = first
  lookupQueue = then ? [first, ...then] : null
  searched = pages
  fetched = opened
  const out = await suggest(body, { ...RECIPE, online: { found: true, summary: 'The roaster says it is a 2,200 m washed Heirloom, so it runs a touch hotter.' } })
  lookupAnswer = NOTHING
  lookupQueue = null
  searched = []
  fetched = []
  return out
}
const PAGE = 'https://nahat.example/coffee/ethiopia-guji'
const FACTS = 'Washed Heirloom, 2,200 m. Notes of peach and jasmine. The roaster brews it at 94°C.'
const FIND = { ...NOTHING, coffee: 'Small Batch Ethiopia Guji', roaster: 'Small Batch Roastery', found: true, facts: FACTS, source: PAGE }
out = await look({ method: 'pourover', saved_coffee: COFFEE }, FIND, [PAGE])
const recipeRequest = JSON.parse(out.asked)
const lookupRequest0 = lookups[0]
check(!recipeRequest.tools.some((t) => t.type?.startsWith('web_')), 'the recipe call is offered no search or fetch')
check(lookups.length === 1 && lookupRequest0.model === 'claude-haiku-5-5', 'the coffee is looked up in a call of its own, on Haiku 5.5')
check(
  lookupRequest0.tools.some((t) => t.type === 'web_search_20250305' && t.max_uses === 2) &&
    lookupRequest0.tools.some((t) => t.type === 'web_fetch_20250910' && t.max_uses === 2 && t.max_content_tokens > 0),
  'with the basic search (two) and fetch (two pages, each capped) Haiku takes',
)
check(!('fallbacks' in lookupRequest0) && !lookupRequest0.headers && 'fallbacks' in recipeRequest, 'no fallback on Haiku, which has none; the recipe call keeps its own')
check(lookupRequest0.tools.every((t) => !('allowed_callers' in t)), 'and none of the newer tools\' options')
check(/Unico unicoffee\.co\.il/.test(lookupRequest0.messages[0].content.at(-1).text), 'the lookup carries the list of roasters\' sites')
check(promptOf(out.asked).includes(FACTS) && /trust the label/.test(promptOf(out.asked)), 'the recipe is handed the facts, with the label trusted over them')
check(out.suggestion.online?.summary.startsWith('The roaster says') && out.suggestion.online.source === PAGE, 'and the find comes back with the recipe\'s summary and the page it came from')
const schema = recipeRequest.tools.at(-1).input_schema
check(schema.required.includes('online') && unions(schema) === 16, 'online is a required field, and the tool is still at sixteen nullable fields')

out = await look({ method: 'pourover', saved_coffee: COFFEE }, NOTHING)
check(!('online' in out.suggestion) && /Nothing was found/.test(promptOf(out.asked)), 'nothing found: the recipe is told so and nothing about it comes back')
out = await look({ method: 'pourover', saved_coffee: COFFEE }, FIND, ['https://elsewhere.example/'])
check(out.suggestion.online?.summary && out.suggestion.online.source === '', 'a link the lookup never saw is dropped, the find kept')
out = await look({ method: 'pourover', saved_coffee: COFFEE }, FIND, [])
check(!('online' in out.suggestion) && /Nothing was found/.test(promptOf(out.asked)), 'a find with no page behind it is not a find')
out = await look({ method: 'pourover', saved_coffee: COFFEE }, { ...FIND, facts: '' }, [PAGE])
check(!('online' in out.suggestion), 'nor is one with no facts')
const OMBLIGON = 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/'
out = await look({ method: 'pourover', saved_coffee: COFFEE }, { ...FIND, source: OMBLIGON }, [], null, [OMBLIGON])
check(out.suggestion.online?.source === OMBLIGON, 'a page it opened with the fetch counts as seen')
out = await look({ method: 'pourover', saved_coffee: COFFEE }, { ...FIND, shop: true }, [PAGE])
check(/shop's listing says/.test(promptOf(out.asked)), 'a shop\'s listing is passed on as one')
lookupFails = true
out = await look({ method: 'pourover', saved_coffee: COFFEE }, FIND, [PAGE])
lookupFails = false
check(out.status === 200 && !('online' in out.suggestion), 'a lookup that fails costs the suggestion nothing: the recipe comes back without it')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, { ...RECIPE, online: { found: true, summary: 'Made up.' } })
check(!('online' in out.suggestion), 'and the recipe cannot claim a find the lookup did not make')

console.log('\nThe lookup, sent back once')
const UNICO = 'https://unicoffee.co.il/product/ethiopia-sidamo-nansebo'
const SHOP = 'https://www.gocoffeego.com/products/onyx-coffee-lab-geometry'
const ONYX = 'https://onyxcoffeelab.com/products/geometry'
const searchOf = (call) => call?.tools.find((t) => t.type?.startsWith('web_search'))
const fetchOf = (call) => call?.tools.find((t) => t.type?.startsWith('web_fetch'))
const back = () => lookups[1]?.messages.at(-1).content[0]
const fromShop = { ...FIND, coffee: 'Onyx Geometry', roaster: 'Onyx Coffee Lab', source: SHOP, shop: true }
const fromOnyx = { ...fromShop, source: ONYX, shop: false }
out = await look({ method: 'pourover', text: 'Onyx Geometry' }, fromShop, [SHOP, ONYX], [fromOnyx])
check(
  lookups.length === 2 && back()?.type === 'tool_result' && /limited to onyxcoffeelab\.com/.test(back().content),
  'a find on a shop\'s page goes back once, to the listed roaster\'s site',
)
check(
  !('allowed_domains' in searchOf(lookups[0])) &&
    JSON.stringify(searchOf(lookups[1]).allowed_domains) === '["onyxcoffeelab.com"]' &&
    searchOf(lookups[1]).max_uses === 1 &&
    JSON.stringify(fetchOf(lookups[1]).allowed_domains) === '["onyxcoffeelab.com"]',
  'the second look held to that domain, searches and fetches both, with one search',
)
check(out.suggestion.online?.source === ONYX, 'and the second answer is the one used')
out = await look({ method: 'pourover', text: 'Onyx Geometry' }, fromOnyx, [ONYX], [fromShop])
check(lookups.length === 1, 'a find already on the roaster\'s site is not sent back')
const missed = { ...NOTHING, coffee: 'Unico Ethiopia Sidamo', roaster: 'Unico', roaster_site: 'unico.co.il' }
const onUnico = { ...FIND, coffee: 'Unico Ethiopia Sidamo', roaster: 'Unico', source: UNICO }
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, missed, [UNICO], [onUnico])
check(
  lookups.length === 2 && /found nothing/.test(back().content) && JSON.stringify(searchOf(lookups[1]).allowed_domains) === '["unicoffee.co.il"]',
  'a miss on a listed roaster goes back to the listed site, over the one guessed',
)
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { ...missed, roaster: 'Tiny Roastery', roaster_site: 'https://www.tiny.example/shop' }, [UNICO], [onUnico])
check(JSON.stringify(searchOf(lookups[1])?.allowed_domains) === '["tiny.example"]', 'one not listed goes back to the site it named, from the address as written')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { ...missed, roaster: 'Tiny Roastery', roaster_site: '' }, ['https://x.example/'], [onUnico])
check(lookups.length === 1, 'a miss with no site known is accepted: there is nowhere to hold it to')
out = await look({ method: 'pourover', saved_coffee: { ...COFFEE, roaster: 'Nahat Coffee' } }, { ...missed, roaster: '', roaster_site: '' }, ['https://x.example/'], [NOTHING])
check(JSON.stringify(searchOf(lookups[1])?.allowed_domains) === '["nahatcoffee.com"]', 'a saved coffee\'s listed roaster gets its site even when the lookup named none')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { ...missed, roaster_site: '' }, [], [onUnico])
check(lookups.length === 2 && /did not look this coffee up/.test(back().content), 'a coffee named and not searched for goes back to look')
out = await look({ method: 'pourover', text: 'something fruity' }, NOTHING, [], [FIND])
check(lookups.length === 1, 'nothing particular to find: not sent back')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, missed, [], [missed, missed])
check(lookups.length === 2, 'only ever once')

console.log('\nThe list of roasters\' sites')
const { listedSite } = await import('../supabase/functions/suggest-brew/roasters.ts')
check(listedSite('Unico') === 'unicoffee.co.il' && listedSite('יוניקו קפה') === 'unicoffee.co.il', 'Unico is found by its name in English or Hebrew')
check(listedSite('Onyx Coffee Lab') === 'onyxcoffeelab.com' && listedSite('Dak Coffee Roasters') === 'dakcoffeeroasters.com', 'and a roaster by the name its label gives, case aside')
check(listedSite('Heartland Coffee') === '' && listedSite('Originals Roastery') === '' && listedSite(null, '') === '', 'a name is matched whole, so Heartland is not Heart nor Originals Origin')

console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
