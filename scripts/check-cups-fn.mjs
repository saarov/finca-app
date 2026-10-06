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
 * and what it does with an answer (which cups it passes on, and that each
 * one's grind is held to the grinder like the first). What it cannot: whether
 * the API accepts the schema, or what Claude actually answers. Only a deploy
 * and a real call say that.
 *
 * The count of nullable fields is the one to watch. Anthropic allows sixteen
 * across a request and the recipe tool is at sixteen (see cups.ts); this
 * fails the day someone adds a seventeenth.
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
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, init) => {
  const to = String(url instanceof Request ? url.url : url)
  if (to.includes('/rpc/claim_label_scan')) return json(true)
  if (to.includes('/rest/v1/profiles')) return json([{ default_grinder: 'Comandante C40', grind_format: 'numbers' }])
  if (to.startsWith('https://api.anthropic.com/')) {
    sent = JSON.parse(init.body)
    return json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'suggest_recipe', input: answer }] })
  }
  throw new Error(`unexpected request to ${to}`)
}

await import('../supabase/functions/suggest-brew/index.ts')

// A click grinder already looked up, sent the way a phone from before
// grinders were rows sends it, so no search is made and a setting has a scale
// to be held to: a whole number of clicks.
const SCALE = {
  grinder: 'Comandante C40',
  found: true,
  mechanism: 'clicks',
  how: 'Counted clicks from zero.',
  example: '24',
  ranges: { espresso: '8–12', pourover: '20–28', aeropress: '16–22', frenchpress: '28–34' },
  checked: new Date().toISOString().slice(0, 10),
}
const COFFEE = { name: 'Ethiopia Guji', roaster: 'Nahat', process: 'Washed', roast_level: 'Light', notes: 'Peach, jasmine' }

const recipe = (over = {}) => ({
  name: 'Bright Guji V60',
  summary: 'A clean cup that keeps the florals up front.',
  dose_g: 15,
  ratio: 16.5,
  target_s: 170,
  temp_c: 94,
  grind: '24',
  grind_general: 'Medium-fine',
  grind_texture: 'like table salt',
  grind_note: 'A usual V60 starting point on the Comandante C40.',
  pours: [
    { at_s: 0, water_g: 45 },
    { at_s: 40, water_g: 150 },
    { at_s: 80, water_g: 248 },
  ],
  drawdown_at_s: 115,
  ...over,
})
const main = (over = {}) => ({
  photo_shows: 'no_photo',
  verdict: 'ok',
  cup_asked: false,
  cup: 'clarity',
  ...recipe(),
  iced: false,
  ice_pct: null,
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
  other_cups: [
    { cup: 'sweetness', ...recipe({ name: 'Sweet Guji V60', ratio: 15.5, temp_c: 92, grind: '22' }) },
    { cup: 'body', ...recipe({ name: 'Round Guji V60', ratio: 15, temp_c: 91, grind: '20' }) },
  ],
  ...over,
})

async function suggest(body, claude) {
  answer = claude
  sent = null
  const res = await handler(
    new Request('http://fn.test/suggest-brew', {
      method: 'POST',
      headers: { Authorization: 'Bearer test', 'content-type': 'application/json' },
      body: JSON.stringify({ context: { grinder: 'Comandante C40', grinder_scale: SCALE }, ...body }),
    }),
  )
  return { status: res.status, ...(await res.json()) }
}

/** Every node in a schema, the root included. */
function* nodes(schema) {
  if (!schema || typeof schema !== 'object') return
  yield schema
  for (const value of Object.values(schema)) yield* nodes(value)
}
const unions = (schema) => [...nodes(schema)].filter((node) => Array.isArray(node.anyOf)).length
const looseObjects = (schema) =>
  [...nodes(schema)].filter(
    (node) =>
      node.type === 'object' &&
      node.properties &&
      (node.additionalProperties !== false ||
        Object.keys(node.properties).some((key) => !node.required?.includes(key))),
  ).length

console.log('\nWhat is sent for a pour-over')
let out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, main())
let tool = sent.tools.at(-1)
let fields = Object.keys(tool.input_schema.properties)
check(tool.strict === true && tool.name === 'suggest_recipe', 'the recipe tool, strict')
check(
  fields.indexOf('cup_asked') === fields.indexOf('verdict') + 1 && fields.indexOf('cup') === fields.indexOf('cup_asked') + 1,
  'whether a cup was asked for, and which this is, come straight after the verdict',
)
check(fields.at(-1) === 'other_cups', 'and the other cups after everything else')
check(unions(tool.input_schema) === 16, `sixteen nullable fields, the most the API allows (${unions(tool.input_schema)})`)
check(looseObjects(tool.input_schema) === 0, 'every field of every object required, none left open')
const other = tool.input_schema.properties.other_cups.items
check(
  unions(other) === 0 && JSON.stringify(other.properties.cup.enum) === '["clarity","sweetness","body"]',
  'another cup is one of the three, with nothing nullable in it',
)
const prompt = sent.messages[0].content.at(-1).text
check(prompt.includes('Which cup?') && !prompt.includes('{cups}'), 'the prompt says what the three cups are and when to offer them')

console.log('\nNothing said about the cup')
check(out.status === 200 && out.suggestion.cup === 'clarity', 'the recipe says which cup it is')
check(
  out.suggestion.other_cups?.map((cup) => cup.cup).join() === 'sweetness,body',
  'and the other two go to the phone with it',
)
check(!('cup_asked' in out.suggestion) && !('verdict' in out.suggestion), 'the question itself is not passed on')
check(
  out.suggestion.other_cups.every((cup) => !('grind_general' in cup) && !('grind_texture' in cup) && /^\d+$/.test(cup.grind)),
  'each with a setting on the grinder, settled like the first',
)

out = await suggest(
  { method: 'pourover', saved_coffee: COFFEE },
  main({ other_cups: [{ cup: 'sweetness', ...recipe({ grind: '1.6.1' }) }, { cup: 'body', ...recipe({ grind: '' }) }] }),
)
check(
  out.suggestion.other_cups.every((cup) => cup.grind === 'Medium-fine' && /general grind/.test(cup.grind_note)),
  'a setting that is not one on this grinder, or none at all, comes back in words there too',
)

console.log('\nA cup asked for')
out = await suggest({ method: 'pourover', text: 'A washed Guji. Something sweet and heavy.' }, main({ cup_asked: true, cup: 'sweetness' }))
check(out.status === 200 && !('cup' in out.suggestion) && !('other_cups' in out.suggestion), 'one recipe, whatever else came with the answer')
check(out.suggestion.name === 'Bright Guji V60' && out.suggestion.grind === '24', 'and that recipe untouched')

out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, main({ cup_asked: true }))
check(out.suggestion.other_cups?.length === 2, 'with nothing written, nobody asked: the choice is offered whatever the answer says')

out = await suggest({ method: 'pourover', saved_coffee: COFFEE, text: 'Make it iced.' }, main({ iced: true, ice_pct: 35 }))
check(out.suggestion.other_cups?.length === 2 && out.suggestion.iced === true, 'something practical ("make it iced") is not asking for a cup')

console.log('\nAn answer that does not add up')
out = await suggest(
  { method: 'pourover', saved_coffee: COFFEE },
  main({
    other_cups: [
      { cup: 'clarity', ...recipe() },
      { cup: 'body', ...recipe({ name: 'First body' }) },
      { cup: 'body', ...recipe({ name: 'Second body' }) },
      { cup: 'strength', ...recipe() },
      null,
    ],
  }),
)
check(
  out.suggestion.other_cups?.length === 1 && out.suggestion.other_cups[0].name === 'First body',
  'the main cup given again, a cup given twice and a cup that is not one are dropped',
)
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, main({ other_cups: [{ cup: 'clarity', ...recipe() }] }))
check(!('cup' in out.suggestion) && !('other_cups' in out.suggestion), 'with nothing left beside it, it is one recipe and no chooser')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, main({ other_cups: [] }))
check(out.status === 200 && !('cup' in out.suggestion), 'the same when none were given')
out = await suggest({ method: 'pourover', saved_coffee: COFFEE }, main({ verdict: 'too_little' }))
check(out.status === 422 && out.reason === 'too_little', 'a refusal is still a refusal')

console.log('\nThe other methods')
const { cup_asked: _asked, cup: _cup, other_cups: _others, ...plain } = main()
for (const method of ['espresso', 'aeropress', 'frenchpress']) {
  out = await suggest({ method, saved_coffee: COFFEE }, { ...plain, pours: null, drawdown_at_s: null })
  tool = sent.tools.at(-1)
  fields = Object.keys(tool.input_schema.properties)
  check(
    !fields.some((field) => /cup/.test(field)) &&
      unions(tool.input_schema) === 16 &&
      !sent.messages[0].content.at(-1).text.includes('Which cup?') &&
      out.status === 200 &&
      !('other_cups' in out.suggestion),
    `${method}: the tool and the prompt it always had, and one recipe`,
  )
}

console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
