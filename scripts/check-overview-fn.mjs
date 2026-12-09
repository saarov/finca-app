/**
 * The function's side of the brew overview: the reasons for each step.
 *
 * Runs the real `suggest-brew` handler in Node with Deno, Supabase and
 * Anthropic stood in for, the same way scripts/check-cups-fn.mjs does (see
 * there for how). Nothing leaves this Mac and nothing is spent.
 *
 * Three things matter here. A phone that does not ask for reasons gets the
 * request it always got. One that asks gets a tool that is still inside the
 * API's limits. And a reason that names nothing it rests on is not passed
 * on, whatever it says: that check is the whole of what "from valid sources"
 * means once the answer is back.
 *
 * It cannot say whether the API accepts the larger tool, or whether what
 * Claude writes is true to the reference. Only a deploy and real calls do.
 */
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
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

let answer = {}
let sent = null
const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, init) => {
  const to = String(url instanceof Request ? url.url : url)
  if (to.includes('/rpc/claim_label_scan')) return json(true)
  if (to.includes('/rest/v1/profiles')) return json([{ default_grinder: null, grind_format: 'numbers' }])
  if (to.startsWith('https://api.anthropic.com/')) {
    sent = JSON.parse(init.body)
    return json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'suggest_recipe', input: answer }] })
  }
  throw new Error(`unexpected request to ${to}`)
}

await import('../supabase/functions/suggest-brew/index.ts')

const COFFEE = { name: 'Ethiopia Guji', process: 'Washed', roast_level: 'Light', notes: 'Peach, jasmine' }
const RECIPE = {
  photo_shows: 'no_photo',
  verdict: 'ok',
  name: 'Clean Guji V60',
  summary: 'A light, clean cup.',
  dose_g: 15,
  ratio: 16.5,
  target_s: 170,
  temp_c: 93,
  grind: null,
  grind_general: 'Medium-fine',
  grind_texture: 'like table salt',
  grind_note: 'A starting point.',
  iced: false,
  ice_pct: null,
  pours: [
    { at_s: 0, water_g: 45, why: 'A long bloom lets the gas out so the rest extracts evenly.', basis: 'bloom' },
    { at_s: 45, water_g: 150, why: 'Trust me, this is how the champions do it.', basis: 'none' },
    { at_s: 85, water_g: 248, why: '', basis: 'pours' },
  ],
  drawdown_at_s: 115,
  reasons: {
    ratio: { why: 'More water to the gram keeps it light, sweet and tea-like.', basis: 'strength' },
    temp: { why: 'Below boiling, so the jasmine stays in the cup.', basis: 'temperature' },
    drawdown: { why: 'Roasters agree this is best.', basis: 'folklore' },
  },
  stage_starts: null,
  shelf_coffee_id: null,
  label: null,
}
const { reasons: _reasons, ...UNEXPLAINED } = RECIPE
const PLAIN = { ...UNEXPLAINED, pours: RECIPE.pours.map(({ at_s, water_g }) => ({ at_s, water_g })) }

async function suggest(body, claude) {
  answer = claude
  sent = null
  const res = await handler(
    new Request('http://fn.test/suggest-brew', {
      method: 'POST',
      headers: { Authorization: 'Bearer test', 'content-type': 'application/json' },
      body: JSON.stringify({ context: {}, ...body }),
    }),
  )
  return { status: res.status, ...(await res.json()), asked: sent && JSON.stringify(sent) }
}
const promptOf = (request) => JSON.parse(request).messages[0].content.at(-1).text
const schemaOf = (request) => JSON.parse(request).tools.at(-1).input_schema

function unions(schema) {
  if (!schema || typeof schema !== 'object') return 0
  return (Array.isArray(schema.anyOf) ? 1 : 0) + Object.values(schema).reduce((n, value) => n + unions(value), 0)
}
function loose(schema) {
  if (!schema || typeof schema !== 'object') return 0
  const open =
    schema.type === 'object' &&
    schema.properties &&
    (schema.additionalProperties !== false || Object.keys(schema.properties).some((key) => !schema.required?.includes(key)))
  return (open ? 1 : 0) + Object.values(schema).reduce((n, value) => n + loose(value), 0)
}

console.log('\nNot asked to explain')
const plain = await suggest({ method: 'pourover', saved_coffee: COFFEE }, PLAIN)
check(plain.status === 200 && !('reasons' in plain.suggestion), 'a recipe with no reasons, as always')
check(!/What each step does/.test(promptOf(plain.asked)), 'the request carries no reference')
check(!('reasons' in schemaOf(plain.asked).properties), 'and the tool has no reasons in it')

console.log('\nAsked to explain')
const out = await suggest({ method: 'pourover', saved_coffee: COFFEE, explain: true }, RECIPE)
const prompt = promptOf(out.asked)
const schema = schemaOf(out.asked)
check(prompt.startsWith(promptOf(plain.asked)) && /What each step does/.test(prompt) && /Why each step/.test(prompt), 'the same request, with the reference and its rules on the end')
for (const source of ['UC Davis Coffee Center', 'Hoffmann', 'Kasuya', 'Barista Hustle']) {
  check(prompt.includes(source), `the reference names ${source}`)
}
const fields = Object.keys(schema.properties)
check(fields.indexOf('reasons') === fields.indexOf('drawdown_at_s') + 1, 'the reasons are asked for straight after the plan they explain')
const pour = schema.properties.pours.anyOf[0].items
check(pour.required.join() === 'at_s,water_g,how,why,basis' && pour.properties.basis.enum.includes('none'), 'each pour is asked what the hands do, why, and what that rests on, with "none" allowed')
check(schema.properties.drawdown_how?.type === 'string' && schema.required.includes('drawdown_how'), 'and the drawdown what the hands do, as a plain string')
check(unions(schema) === 16 && loose(schema) === 0, `still sixteen nullable fields and none optional (${unions(schema)}, ${loose(schema)})`)

const [bloom, second, third] = out.suggestion.pours
check(bloom.why?.startsWith('A long bloom') && bloom.basis === 'bloom', 'a reason that names its line is passed on')
check(!('why' in second) && !('basis' in second), 'one that rests on nothing is dropped, whatever it says')
check(!('why' in third) && !('basis' in third), 'so is one with nothing said')
check(second.water_g === 150 && third.at_s === 85, 'the pours themselves are untouched')
check(
  out.suggestion.reasons?.ratio?.basis === 'strength' && out.suggestion.reasons?.temp?.basis === 'temperature',
  'the ratio and the temperature keep theirs',
)
check(!('drawdown' in out.suggestion.reasons), 'a basis that is not in the reference counts as none')

const bare = await suggest(
  { method: 'pourover', saved_coffee: COFFEE, explain: true },
  { ...RECIPE, pours: null, reasons: { ratio: { why: '', basis: 'none' }, temp: { why: '', basis: 'none' }, drawdown: { why: '', basis: 'none' } } },
)
check(bare.status === 200 && !('reasons' in bare.suggestion), 'with nothing worth saying, no reasons go at all')

console.log('\nWith a cup, and with another method')
const cup = await suggest({ method: 'pourover', saved_coffee: COFFEE, explain: true, cup: 'clarity' }, RECIPE)
check(/The cup they want/.test(promptOf(cup.asked)) && cup.suggestion.cup === 'clarity' && 'reasons' in cup.suggestion, 'a cup and the reasons go together')
for (const method of ['espresso', 'aeropress', 'frenchpress']) {
  const answerFor = { ...PLAIN, pours: null, drawdown_at_s: null }
  const without = await suggest({ method, saved_coffee: COFFEE }, answerFor)
  const withIt = await suggest({ method, saved_coffee: COFFEE, explain: true }, answerFor)
  check(withIt.asked === without.asked, `${method} has no overview: asking changes nothing`)
}
for (const explain of ['true', 1, null]) {
  const odd = await suggest({ method: 'pourover', saved_coffee: COFFEE, explain }, PLAIN)
  check(odd.asked === plain.asked, `explain: ${JSON.stringify(explain)} is not asking`)
}

console.log('\nThe ceiling on a filter temperature')
const hot = await suggest({ method: 'pourover', saved_coffee: COFFEE, explain: true }, { ...RECIPE, temp_c: 97 })
check(hot.suggestion.temp_c === 95, `a pour-over asked at 97 °C goes out at 95 (${hot.suggestion.temp_c})`)
check(!('temp' in hot.suggestion.reasons) && hot.suggestion.reasons.ratio?.basis === 'strength', 'its temperature reason goes with it, and the others stay')
check(out.suggestion.temp_c === 93, 'one at 93 is left as it was')
for (const method of ['aeropress', 'frenchpress']) {
  const r = await suggest({ method, saved_coffee: COFFEE }, { ...PLAIN, pours: null, drawdown_at_s: null, temp_c: 98 })
  check(r.suggestion.temp_c === 95, `${method} has the same ceiling`)
}
const shot = await suggest({ method: 'espresso', saved_coffee: COFFEE }, { ...PLAIN, pours: null, drawdown_at_s: null, temp_c: 96 })
check(shot.suggestion.temp_c === 96, 'espresso is the boiler, and left alone')
for (const phrase of ['Never above 95', '92 to 94', '87 to 90']) {
  check(prompt.includes(phrase), `the prompt says "${phrase}"`)
}
check(!/near boiling: 94 to 97/.test(prompt), 'and no longer "near boiling, 94 to 97"')

console.log(failures ? `\n${failures} failed` : '\nAll good')
process.exit(failures ? 1 : 0)
