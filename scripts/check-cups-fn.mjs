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
// Pages the web search "returned" in the same response, for the online checks.
let searched = []
// Pages the fetch tool "opened", the same way.
let fetched = []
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
    sent = JSON.parse(init.body)
    calls.push(sent)
    if (queue?.length) answer = queue.shift()
    const results = searched.length
      ? [{ type: 'web_search_tool_result', content: searched.map((url) => ({ type: 'web_search_result', url, title: 'A page' })) }]
      : []
    // One search request for the pages it "returned", so the function's
    // count of searches is what the recheck sees.
    const usage = { server_tool_use: { web_search_requests: searched.length ? 1 : 0 } }
    const opened = fetched.map((url) => ({ type: 'web_fetch_tool_result', content: { type: 'web_fetch_result', url, content: { type: 'document' } } }))
    return json({ stop_reason: 'tool_use', usage, content: [...results, ...opened, { type: 'tool_use', name: 'suggest_recipe', input: answer }] })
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
  searched = pages
  queue = then ? [claude, ...then] : null
  calls = []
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

console.log('\nLooked up online')
const PAGE = 'https://nahat.example/coffee/ethiopia-guji'
const FOUND = { ...RECIPE, online: { found: true, summary: 'The roaster says it is a 2,200 m washed Heirloom, so it runs a touch hotter.', source: PAGE } }
out = await suggest({ method: 'pourover', saved_coffee: COFFEE })
const request = JSON.parse(out.asked)
check(
  request.tools.some((t) => t.type?.startsWith('web_search') && t.max_uses === 3),
  'the recipe call may search the web, up to three times',
)
check(
  /on the roaster's own website/.test(promptOf(out.asked)) && /given a search held to that site/.test(promptOf(out.asked)),
  'and is told to look on the roaster\'s own site, and that naming it gets a search held to it, before a shop',
)
const schema = JSON.parse(out.asked).tools.at(-1).input_schema
check(schema.required.includes('online') && unions(schema) === 16, 'online is a required field, and the tool is still at sixteen nullable fields')
check(!('online' in out.suggestion), 'a recipe with nothing found sends nothing about it')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, FOUND, [PAGE, 'https://elsewhere.example/'])
check(
  out.suggestion.online?.summary.startsWith('The roaster says') && out.suggestion.online.source === PAGE,
  'a find comes back with what it said and the page it came from',
)
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, FOUND, [`${PAGE}/`])
check(out.suggestion.online?.source === PAGE, 'the link matches its search result even with a trailing slash')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, FOUND, ['https://elsewhere.example/'])
check(out.suggestion.online?.summary && out.suggestion.online.source === '', 'a link the search never returned is dropped, the find kept')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, FOUND, [])
check(!('online' in out.suggestion), 'a find with no search behind it is not passed on')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, { ...FOUND, online: { found: false, summary: 'Nothing.', source: '' } }, [PAGE])
check(!('online' in out.suggestion), 'found false is nothing, whatever the summary says')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, { ...FOUND, verdict: 'too_little' }, [PAGE])
check(out.status === 422 && !('suggestion' in out), 'a refusal stays a refusal, find or no find')

console.log('\nA shop\'s page, sent back once for the roaster\'s own')
const SHOP = 'https://www.gocoffeego.com/products/onyx-coffee-lab-geometry'
const ONYX = 'https://onyxcoffeelab.com/products/geometry'
const fromShop = { ...RECIPE, online: { found: true, summary: 'A shop says it is a washed blend.', source: SHOP, roaster_site: 'onyxcoffeelab.com' } }
const fromOnyx = { ...RECIPE, online: { found: true, summary: 'Onyx says it is a washed blend.', source: ONYX, roaster_site: 'onyxcoffeelab.com' } }
out = await suggest({ method: 'pourover', text: 'Onyx Geometry' }, fromShop, [SHOP, ONYX], [fromOnyx])
const back = calls[1]?.messages.at(-1).content[0]
const searchOf = (call) => call?.tools.find((t) => t.type?.startsWith('web_search'))
check(calls.length === 2 && back?.type === 'tool_result' && /limited to onyxcoffeelab\.com/.test(back.content), 'an answer from a shop is sent back once, to the roaster\'s site')
check(
  !('allowed_domains' in searchOf(calls[0])) && JSON.stringify(searchOf(calls[1]).allowed_domains) === '["onyxcoffeelab.com"]',
  'with the second turn\'s searches held to that domain, the first turn\'s free',
)
check(out.suggestion.online?.source === ONYX && !('roaster_site' in out.suggestion.online), 'and the second answer, from the roaster\'s page, is the one that comes back')
out = await suggest({ method: 'pourover', text: 'Onyx Geometry' }, fromShop, [SHOP], [fromShop])
check(calls.length === 2 && out.suggestion.online?.source === SHOP, 'if the roaster has no page, the shop\'s answer is kept, after one try')
out = await suggest({ method: 'pourover', text: 'Onyx Geometry' }, fromOnyx, [ONYX], [fromShop])
check(calls.length === 1 && out.suggestion.online?.source === ONYX, 'an answer already from the roaster\'s site is not sent back')
out = await suggest(
  { method: 'pourover', text: 'Onyx Geometry' },
  { ...fromOnyx, online: { ...fromOnyx.online, source: 'https://shop.onyxcoffeelab.com/geometry' } },
  ['https://shop.onyxcoffeelab.com/geometry'],
  [fromShop],
)
check(calls.length === 1, 'nor one on a part of it (shop.onyxcoffeelab.com)')
out = await suggest({ method: 'pourover', text: 'Onyx Geometry' }, { ...fromShop, online: { ...fromShop.online, roaster_site: '' } }, [SHOP], [fromOnyx])
check(calls.length === 1 && out.suggestion.online?.source === SHOP, 'nor when the roaster\'s site is not known')

console.log('\nNothing found, the roaster\'s site known: sent back to search only it')
const UNICO = 'https://unicoffee.co.il/product/ethiopia-sidamo-nansebo'
const missed = { ...RECIPE, online: { found: false, summary: '', source: '', roaster_site: 'https://www.unicoffee.co.il/' } }
const onUnico = { ...RECIPE, online: { found: true, summary: 'Unico says it is a washed Nansebo lot.', source: UNICO, roaster_site: 'unicoffee.co.il' } }
out = await suggest({ method: 'pourover', text: 'Unico Ethiopia Sidamo' }, missed, [UNICO], [onUnico])
check(
  calls.length === 2 && /found nothing/.test(calls[1].messages.at(-1).content[0].content) && JSON.stringify(searchOf(calls[1]).allowed_domains) === '["unicoffee.co.il"]',
  'a miss with the site known is sent back, its searches held to unicoffee.co.il (from the address as written)',
)
check(out.suggestion.online?.source === UNICO, 'and the page found there is the one that comes back')
out = await suggest({ method: 'pourover', text: 'Unico Ethiopia Sidamo' }, { ...missed, online: { ...missed.online, roaster_site: '' } }, [], [onUnico])
check(calls.length === 1, 'a miss with no site known is accepted: there is nowhere to hold it to')
out = await suggest({ method: 'pourover', text: 'Unico Ethiopia Sidamo' }, { ...missed, verdict: 'too_little' }, [], [onUnico])
check(calls.length === 1 && out.status === 422, 'nor is a refusal sent back')

console.log('\nThe list of roasters\' sites')
const { listedSite } = await import('../supabase/functions/suggest-brew/roasters.ts')
check(listedSite('Unico') === 'unicoffee.co.il' && listedSite('יוניקו קפה') === 'unicoffee.co.il', 'Unico is found by its name in English or Hebrew')
check(listedSite('Onyx Coffee Lab') === 'onyxcoffeelab.com' && listedSite('Dak Coffee Roasters') === 'dakcoffeeroasters.com', 'and a roaster by the name its label gives, case aside')
check(listedSite('Heartland Coffee') === '' && listedSite('Originals Roastery') === '' && listedSite(null, '') === '', 'a name is matched whole, so Heartland is not Heart nor Originals Origin')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE })
check(/Unico unicoffee\.co\.il/.test(promptOf(out.asked)), 'the prompt carries the list')
const guessed = { ...RECIPE, photo_shows: 'coffee_page', label: { ...COFFEE, roaster: 'Unico', region: null, variety: null, roast_date: null }, online: { found: false, summary: '', source: '', roaster_site: 'unico.co.il' } }
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, guessed, [UNICO], [onUnico])
check(calls.length === 2 && JSON.stringify(searchOf(calls[1]).allowed_domains) === '["unicoffee.co.il"]', 'a listed roaster\'s site wins over the one Claude guessed')
out = await suggest({ method: 'pourover', saved_coffee: { ...COFFEE, roaster: 'Nahat Coffee' } }, { ...missed, online: { ...missed.online, roaster_site: '' } }, [], [RECIPE])
check(calls.length === 2 && JSON.stringify(searchOf(calls[1]).allowed_domains) === '["nahatcoffee.com"]', 'a saved coffee\'s roaster on the list gets its site even when Claude named none')
out = await suggest({ method: 'pourover', text: 'a single origin from Kenya' }, { ...missed, online: { ...missed.online, roaster_site: '' } }, [], [RECIPE])
check(calls.length === 1, 'what they typed is not matched: "single origin" is not Origin Coffee')

console.log('\nA page too new to be searched, opened from the list that links to it')
const OMBLIGON = 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/'
const fetchOf = (call) => call?.tools.find((t) => t.type?.startsWith('web_fetch'))
out = await suggest({ method: 'pourover', saved_coffee: COFFEE })
check(
  fetchOf(JSON.parse(out.asked))?.type === 'web_fetch_20260209' && fetchOf(JSON.parse(out.asked)).max_uses === 2 && fetchOf(JSON.parse(out.asked)).max_content_tokens > 0,
  'the recipe call may open two pages, each capped',
)
check(/follow its link to this coffee/.test(promptOf(out.asked)), 'and is told to open the roaster\'s list and follow it to the coffee')
fetched = [OMBLIGON]
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, { ...FOUND, online: { ...FOUND.online, source: OMBLIGON } }, [])
fetched = []
check(out.suggestion.online?.source === OMBLIGON, 'a page it fetched counts as seen: its link is kept')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, guessed, [UNICO], [onUnico])
check(
  JSON.stringify(fetchOf(calls[1]).allowed_domains) === '["unicoffee.co.il"]' && !('allowed_domains' in fetchOf(calls[0])),
  'the send-back holds its fetches to the roaster\'s site as well as its searches',
)
check(/fetch that list and follow its link/.test(calls[1].messages.at(-1).content[0].content), 'and says to open the list if the coffee is not among the results')

console.log('\nA photo answered with no search, sent back once to look')
const PHOTO = { ...RECIPE, photo_shows: 'coffee_page', label: { ...COFFEE, region: null, variety: null, roast_date: null } }
const looked = { ...PHOTO, online: { found: true, summary: 'Unico says it grew at 1,900 m.', source: PAGE, roaster_site: 'nahat.example' } }
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, PHOTO, [], [looked])
const nudge = calls[1]?.messages.at(-1).content[0]
check(calls.length === 2 && nudge?.type === 'tool_result' && /did not look this coffee up/.test(nudge.content), 'a screenshot answered unsearched is sent back to search')
check(out.status === 200 && out.suggestion.label && !('online' in out.suggestion), 'and the second answer is the one kept (no find, since this fake searched nothing)')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, { ...PHOTO, photo_shows: 'coffee_bag' }, [], [PHOTO])
check(calls.length === 2, 'a bag the same')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, PHOTO, [], [PHOTO, PHOTO])
check(calls.length === 2 && out.status === 200, 'only once: a second unsearched answer is accepted')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, looked, [PAGE])
check(calls.length === 1 && out.suggestion.online?.source === PAGE, 'an answer that searched is not sent back')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, { ...PHOTO, verdict: 'unreadable' }, [], [PHOTO])
check(calls.length === 1 && out.status === 422, 'nor a refusal')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, RECIPE, [], [RECIPE])
check(calls.length === 1, 'nor words or a saved coffee with no photo, which may name no particular coffee')
check(/rarely shows all of it/.test(promptOf(out.asked)), 'and the prompt says a screenshot of the page is no reason to skip the search')
out = await suggest({ method: 'pourover', image: 'aGVsbG8=' }, { ...PHOTO, online: { found: false, summary: '', source: '', roaster_site: 'unicoffee.co.il' } }, [], [PHOTO])
check(calls.length === 2 && JSON.stringify(searchOf(calls[1]).allowed_domains) === '["unicoffee.co.il"]', 'unsearched with an address read off the screenshot: the one send-back is held to it')

console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
