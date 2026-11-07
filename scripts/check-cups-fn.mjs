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

const env = { ANTHROPIC_API_KEY: 'test', SUPABASE_URL: 'http://supabase.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service' }
let handler
globalThis.Deno = { env: { get: (key) => env[key] }, serve: (h) => void (handler = h) }

// What Claude is made to answer, and what it was sent to get it.
let answer = {}
let sent = null
// The lookup (online.ts): what it answers, in turn when queued, the pages
// its searches and fetches "returned", and every request it was sent.
const NOTHING = { found: false, facts: '', source: '', shop: false }
const UNREAD = { coffee: '', roaster: '', roaster_site: '', terms: [] }
let lookupAnswer = NOTHING
let lookupQueue = null
let lookups = []
// Reading the label, and the shops.
let readAnswer = UNREAD
let reads = []
let shops = {}
let asked = []
// Claims on the daily allowance, and how many it allows.
let claims = 0
let allowance = Infinity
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
  if (to.includes('/rpc/claim_label_scan')) {
    claims += 1
    return json(claims <= allowance)
  }
  if (to.includes('/rest/v1/profiles')) return json([{ default_grinder: 'Comandante C40', grind_format: 'numbers' }])
  // The roasters' shops (shops.ts), as `shops` says they answer.
  const shopAt = to.match(/^https:\/\/([^/]+)\/(wp-json\/wc\/store\/v1\/products|search\/suggest\.json)\?(?:search|q)=([^&]*)/)
  if (shopAt) {
    const [, site, path, term] = shopAt
    asked.push({ site, term: decodeURIComponent(term) })
    const shop = shops[site]
    if (!shop || (shop.kind === 'woo') !== path.startsWith('wp-json')) return new Response('<html>no</html>', { status: 404 })
    const hits = shop.products.filter((p) => p.title.toLowerCase().includes(decodeURIComponent(term).toLowerCase()))
    return shop.kind === 'woo'
      ? json(hits.map((p) => ({ name: p.title, permalink: `https://${site}${p.path}`, short_description: '', description: p.body })))
      : json({ resources: { results: { products: hits.map((p) => ({ title: p.title, url: `${p.path}?_pos=1`, body: p.body })) } } })
  }
  if (to.startsWith('https://api.anthropic.com/')) {
    const request = JSON.parse(init.body)
    // The lookup's own calls (online.ts), told apart by their tools.
    if (request.tools.some((t) => t.name === 'read_coffee')) {
      reads.push(request)
      if (lookupFails) return json({ error: { message: 'no' } }, 400)
      return json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'read_coffee', input: readAnswer }] })
    }
    if (request.tools.some((t) => t.name === 'report_coffee')) {
      lookups.push(request)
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
  reads = []
  asked = []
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
check(
  /Pour-over techniques with a name and a record/.test(promptOf(plain.asked)) && /The double bloom \(Standout Coffee\)/.test(promptOf(plain.asked)),
  'a pour-over is asked with the named techniques beside it (techniques.ts)',
)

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
  check(!/Pour-over techniques/.test(promptOf(without.asked)), `and ${method} is not sent the pour-over techniques`)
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

console.log('\nThe recipe call searches nothing; the coffee is read, its shop asked, the web last')
/** A suggestion with the label read as `read`, the shops as `shopList`, and the web fallback answering `web` from `pages`. */
async function look(body, { read = UNREAD, shopList = {}, web = NOTHING, pages = [] } = {}) {
  readAnswer = read
  shops = shopList
  lookupAnswer = web
  searched = pages
  const out = await suggest(body, { ...RECIPE, photo_shows: body.image ? 'coffee_page' : 'no_photo', online: { found: true, summary: 'The roaster says it is a 2,200 m washed Heirloom, so it runs a touch hotter.' } })
  readAnswer = UNREAD
  shops = {}
  lookupAnswer = NOTHING
  searched = []
  return out
}
const OMBLIGON_BODY = '<p>Specialty coffee of the Ombligón variety from El Diviso, Huila. Vanilla, marzipan, orange.</p>'
const UNICO_SHOP = {
  'unicoffee.co.il': {
    kind: 'woo',
    products: [
      { title: 'Specialty Coffee | COLOMBIA | El Diviso | Gesha', path: '/product/colombia-el-diviso-gesha/', body: '<p>Gesha. Jasmine, peach.</p>' },
      { title: 'Specialty Coffee | COLOMBIA | El Diviso | Ombligón', path: '/product/colombia-el-diviso-ombligon/', body: OMBLIGON_BODY },
      { title: 'Ethiopia Sidamo (ירוק)', path: '/product/ethiopia-sidamo-green/', body: '<p>Green beans.</p>' },
      { title: 'Ethiopia Sidamo', path: '/product/ethiopia-sidamo/', body: '<p>Washed, medium roast. Hibiscus, spice, chocolate.</p>' },
    ],
  },
}
const READ_OMBLIGON = { coffee: 'Colombia El Diviso Ombligón', roaster: 'Unico', roaster_site: 'unicoffee.co.il', terms: ['Ombligón'] }

out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: READ_OMBLIGON, shopList: UNICO_SHOP })
const recipeRequest = JSON.parse(out.asked)
check(!recipeRequest.tools.some((t) => t.type?.startsWith('web_')), 'the recipe call is offered no search or fetch')
check(
  reads.length === 1 && reads[0].model === 'claude-haiku-5-5' && reads[0].tools.length === 1 && !('fallbacks' in reads[0]),
  'the label is read on Haiku 5.5, with no tools but its answer and no fallback',
)
check(/Unico unicoffee\.co\.il/.test(reads[0].messages[0].content.at(-1).text), 'with the list of roasters\' sites to name the site from')
check(asked[0]?.site === 'unicoffee.co.il' && asked[0].term === 'Ombligón', 'the shop is asked for the read\'s most distinctive word')
check(lookups.length === 0, 'and found there, the web is not searched at all')
check(promptOf(out.asked).includes('Vanilla, marzipan, orange') && !promptOf(out.asked).includes('<p>'), 'the recipe is handed the product\'s description, as plain text')
check(
  out.suggestion.online?.source === 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/',
  'Ombligón, not the El Diviso Gesha beside it, and its page comes back with the recipe',
)
const schema = recipeRequest.tools.at(-1).input_schema
check(schema.required.includes('online') && unions(schema) === 16, 'online is a required field, and the tool is still at sixteen nullable fields')

out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { coffee: 'Ethiopia Sidamo', roaster: 'Unico', roaster_site: '', terms: [] }, shopList: UNICO_SHOP })
check(out.suggestion.online?.source === 'https://unicoffee.co.il/product/ethiopia-sidamo/', 'a listed roaster needs no address on the screenshot; Sidamo is the roasted one, not the green')
out = await look({ method: 'pourover', saved_coffee: { ...COFFEE, name: 'Colombia El Diviso Ombligón', roaster: 'Unico' } }, { shopList: UNICO_SHOP })
check(reads.length === 0 && out.suggestion.online?.source.endsWith('ombligon/'), 'a coffee from the shelf alone needs no reading call')
out = await look(
  { method: 'pourover', image: 'aGVsbG8=' },
  { read: { coffee: 'Geometry', roaster: 'Onyx Coffee Lab', roaster_site: '', terms: [] }, shopList: { 'onyxcoffeelab.com': { kind: 'shopify', products: [{ title: 'Geometry', path: '/products/geometry', body: '<p>A washed blend.</p>' }] } } },
)
check(out.suggestion.online?.source === 'https://onyxcoffeelab.com/products/geometry', 'a Shopify shop answers the same way, its link without the search\'s query')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { ...READ_OMBLIGON, roaster: 'Tiny Roastery', roaster_site: 'tiny-roastery.com' }, shopList: { 'tiny-roastery.com': UNICO_SHOP['unicoffee.co.il'] } })
check(asked[0]?.site === 'tiny-roastery.com' && out.suggestion.online, 'a roaster not on the list is asked at the address read off the screenshot')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { ...READ_OMBLIGON, roaster: 'Tiny Roastery', roaster_site: '127.0.0.1' } })
check(asked.length === 0, 'an address that is not a plain public name is never asked')

console.log('\nThe web, only when no shop answered: one search, on Haiku')
const PAGE = 'https://friedhats.com/products/ethiopia-guji'
const FACTS = 'Washed Heirloom, 2,200 m. Notes of peach and jasmine.'
const WEB = { found: true, facts: FACTS, source: PAGE, shop: false }
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { coffee: 'Ethiopia Guji', roaster: 'Friedhats', roaster_site: '', terms: ['Guji'] }, web: WEB, pages: [PAGE] })
const webCall = lookups[0]
check(asked.length === 2 && lookups.length === 1, 'a shop that answers neither way is given up after one word, and the web is searched once')
check(
  webCall.model === 'claude-haiku-5-5' &&
    webCall.tools.length === 2 &&
    webCall.tools[0].type === 'web_search_20250305' &&
    webCall.tools[0].max_uses === 1 &&
    JSON.stringify(webCall.tools[0].allowed_domains) === '["friedhats.com"]',
  'one basic search on Haiku, held to the roaster\'s site, and no opening pages',
)
check(promptOf(out.asked).includes(FACTS) && out.suggestion.online?.source === PAGE, 'and what it found reaches the recipe, with its page')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { coffee: 'Ethiopia Guji', roaster: 'Nobody Knows', roaster_site: '', terms: [] }, web: WEB, pages: [PAGE] })
check(asked.length === 0 && !('allowed_domains' in lookups[0].tools[0]), 'with no site known, no shop is asked and the search is not held')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { coffee: 'Ethiopia Guji', roaster: 'Friedhats', roaster_site: '', terms: [] }, web: WEB, pages: ['https://elsewhere.example/'] })
check(out.suggestion.online?.summary && out.suggestion.online.source === '', 'a link the search never returned is dropped, the find kept')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { coffee: 'Ethiopia Guji', roaster: 'Friedhats', roaster_site: '', terms: [] }, web: WEB, pages: [] })
check(!('online' in out.suggestion) && /Nothing was found/.test(promptOf(out.asked)), 'a find with no search behind it is not a find')
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: { coffee: 'Ethiopia Guji', roaster: 'Friedhats', roaster_site: '', terms: [] }, web: { ...WEB, shop: true }, pages: [PAGE] })
check(/shop's listing says/.test(promptOf(out.asked)), 'a shop\'s listing is passed on as one')

console.log('\nThe read step, for a phone that asks the shop itself')
/** A token the gateway would have verified, for one account. */
const tokenFor = (sub) => `x.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.y`
async function call(body, who = 'user-1') {
  sent = null
  calls = []
  reads = []
  asked = []
  lookups = []
  const res = await handler(
    new Request('http://fn.test/suggest-brew', {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenFor(who)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ context: { grinder: 'Comandante C40', grinder_scale: SCALE }, ...body }),
    }),
  )
  return { status: res.status, ...(await res.json()) }
}
const PHOTO_BODY = { method: 'pourover', image: 'aGVsbG8=', text: 'Unico' }
readAnswer = READ_OMBLIGON
shops = UNICO_SHOP
claims = 0
const step = await call({ ...PHOTO_BODY, step: 'read' })
check(step.status === 200 && step.identity?.site === 'unicoffee.co.il' && step.identity.name === 'Colombia El Diviso Ombligón', 'the read step says which coffee and where its shop is')
check(Array.isArray(step.identity.terms) && step.identity.terms[0] === 'Ombligón', 'with the words to ask the shop for')
check(claims === 1 && reads.length === 1 && calls.length === 0 && asked.length === 0, 'it claims the suggestion, reads on Haiku, and does nothing else')
check(typeof step.ticket === 'string' && step.ticket.length > 20, 'and hands back a ticket')

const phoneFind = { facts: 'Vanilla, marzipan, orange.', source: 'https://unicoffee.co.il/product/colombia-el-diviso-ombligon/' }
answer = { ...RECIPE, photo_shows: 'coffee_page', online: { found: true, summary: 'Unico says vanilla.' } }
out = await call({ ...PHOTO_BODY, ticket: step.ticket, identity: step.identity, shop_find: phoneFind })
check(out.status === 200 && claims === 1, 'the recipe request with the ticket is not claimed again')
check(reads.length === 0 && asked.length === 0 && lookups.length === 0, 'nothing is read, asked or searched again: the phone found it')
check(promptOf(sent && JSON.stringify(sent)).includes('Vanilla, marzipan, orange.') && out.suggestion.online?.source === phoneFind.source, 'the phone\'s find reaches the recipe, with its page')
out = await call({ ...PHOTO_BODY, ticket: step.ticket, identity: step.identity })
check(claims === 1 && reads.length === 0 && asked[0]?.site === 'unicoffee.co.il', 'without a find, the function asks the shop itself, from what was read')
out = await call({ ...PHOTO_BODY, ticket: step.ticket, identity: null })
check(reads.length === 0 && asked.length === 0 && lookups.length === 0 && /Nothing was found/.test(promptOf(JSON.stringify(sent))), 'read as no particular coffee: nothing looked up')
out = await call({ ...PHOTO_BODY, ticket: step.ticket, identity: step.identity, shop_find: { ...phoneFind, source: 'https://evil.example/x' } })
check(out.suggestion.online?.summary && out.suggestion.online.source === '', 'a find whose page is not on the roaster\'s site keeps its facts, not its link')

const before = claims
await call({ ...PHOTO_BODY, text: 'Something else', ticket: step.ticket, identity: step.identity })
check(claims === before + 1, 'a ticket for another photo or words is claimed as usual')
await call({ ...PHOTO_BODY, ticket: step.ticket, identity: step.identity }, 'user-2')
check(claims === before + 2, 'so is one brought by another account')
await call({ ...PHOTO_BODY, ticket: `${Date.now() - 11 * 60 * 1000}.${step.ticket.split('.')[1]}`, identity: step.identity })
check(claims === before + 3, 'and one that is too old, or forged')
await call({ ...PHOTO_BODY })
check(claims === before + 4 && reads.length === 1, 'a phone from before the read step: claimed, read and looked up in one request, as always')
allowance = claims
const limited = await call({ ...PHOTO_BODY, step: 'read' })
check(limited.status === 429 && reads.length === 0, 'at the limit, the read step is refused before anything is read')
allowance = Infinity
readAnswer = UNREAD
shops = {}
answer = RECIPE

console.log('\nNothing to find, and failures')
out = await look({ method: 'pourover', text: 'something fruity' })
check(reads.length === 1 && asked.length === 0 && lookups.length === 0 && /Nothing was found/.test(promptOf(out.asked)), 'no particular coffee: read, and nothing searched')
lookupFails = true
out = await look({ method: 'pourover', image: 'aGVsbG8=' }, { read: READ_OMBLIGON, shopList: UNICO_SHOP })
lookupFails = false
check(out.status === 200 && !('online' in out.suggestion), 'a lookup that fails costs the suggestion nothing: the recipe comes back without it')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, { ...RECIPE, online: { found: true, summary: 'Made up.' } })
check(!('online' in out.suggestion), 'and the recipe cannot claim a find the lookup did not make')

console.log('\nThe list of roasters\' sites')
const { listedSite } = await import('../supabase/functions/suggest-brew/roasters.ts')
check(listedSite('Unico') === 'unicoffee.co.il' && listedSite('יוניקו קפה') === 'unicoffee.co.il', 'Unico is found by its name in English or Hebrew')
check(listedSite('Onyx Coffee Lab') === 'onyxcoffeelab.com' && listedSite('Dak Coffee Roasters') === 'dakcoffeeroasters.com', 'and a roaster by the name its label gives, case aside')
check(listedSite('Heartland Coffee') === '' && listedSite('Originals Roastery') === '' && listedSite(null, '') === '', 'a name is matched whole, so Heartland is not Heart nor Originals Origin')

console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
