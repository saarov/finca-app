/**
 * The grinder lookup, from the phone's side: the first suggestion says it is
 * looking the grinder up and keeps the answer the function sends back; the
 * next one sends that answer with it and goes straight to the recipe.
 *
 * `suggest-brew` is intercepted — the lookup itself (a web search on
 * Anthropic's side) is not what this checks, and a real call would spend the
 * allowance. The grind rules the function applies to the answer are tested
 * separately, against the function's own code.
 *
 * Writes nothing to the server.
 */
import { chromium, devices } from 'playwright'
import { readFile } from 'node:fs/promises'

const raw = await readFile(`/path/to/finca/${process.env.FINCA_ACCOUNT ?? '.e2e.local'}`, 'utf8')
const get = (k) => raw.match(new RegExp(`^${k}=(.*)$`, 'm'))[1].trim()
let failures = 0
const check = (ok, msg) => { if (!ok) failures++; console.log((ok ? '  ok   ' : '  FAIL ') + msg) }

const browser = await chromium.launch()
const page = await browser.newPage({ ...devices['iPhone 15 Pro'] })
page.on('console', (m) => m.type() === 'error' && console.log('  console: ' + m.text()))

await page.goto('http://localhost:5173', { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.setItem('finca:installHintSeen', '1'))
if (await page.getByPlaceholder('you@example.com').isVisible().catch(() => false)) {
  await page.getByPlaceholder('you@example.com').fill(get('E2E_EMAIL'))
  await page.locator('input[type="password"]').fill(get('E2E_PASSWORD'))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForSelector('text=Target time')
}
await page.evaluate(() => {
  localStorage.removeItem('brew:session')
  localStorage.removeItem('grinder:scale')
})
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })

const sent = []
await page.route('**/functions/v1/suggest-brew', async (route) => {
  const body = route.request().postDataJSON()
  sent.push(body)
  await new Promise((r) => setTimeout(r, 1500))
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({
      suggestion: {
        name: 'Test recipe', summary: 'Fixed.', grind_note: 'A starting point.', dose_g: 16, ratio: 16,
        target_s: 180, temp_c: 94, grind: '1.6.1', iced: false, ice_pct: null, pours: null,
        drawdown_at_s: null, stage_starts: null, shelf_coffee_id: null, label: null,
      },
      grinder_scale: {
        grinder: body.context.grinder ?? 'none', found: true, mechanism: 'rotation_dial',
        how: 'Rotations, dial number and step.', example: '1.6.1',
        ranges: { espresso: null, pourover: '1.5.0–2.0.0', aeropress: null, frenchpress: null },
        checked: new Date().toISOString().slice(0, 10),
      },
    }),
  })
})

const ask = async () => {
  await page.getByRole('button', { name: /Suggest a recipe/ }).first().click()
  await page.waitForTimeout(900)
  await page.locator('textarea').fill('A washed Ethiopian, light roast')
  await page.getByRole('button', { name: 'Suggest a recipe', exact: true }).last().click()
  await page.waitForTimeout(400)
  const status = await page.getByRole('status').textContent().catch(() => '')
  await page.waitForSelector('text=Suggested recipe', { timeout: 20000 })
  await page.getByRole('button', { name: 'Back' }).click().catch(() => {})
  await page.keyboard.press('Escape')
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' })
  return status
}

console.log('first suggestion:')
const first = await ask()
const hasGrinder = Boolean(sent[0]?.context?.grinder)
console.log(`       grinder in Settings: ${JSON.stringify(sent[0]?.context?.grinder ?? null)}`)
check(sent[0]?.context?.grinder_scale === null, 'sends no kept scale, as there is none')
if (hasGrinder) check(/Looking up how your grinder is set/.test(first), `the wait opens on the lookup ("${first.trim()}")`)
else check(!/Looking up/.test(first), 'no grinder set, so no lookup line')
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('grinder:scale') ?? 'null'))
check(kept?.mechanism === 'rotation_dial', 'keeps the scale the function sent back')

console.log('\nsecond suggestion:')
const second = await ask()
check(sent[1]?.context?.grinder_scale?.mechanism === 'rotation_dial', 'sends the kept scale along')
check(!/Looking up/.test(second), `goes straight to the recipe ("${second.trim()}")`)

await page.evaluate(() => {
  localStorage.removeItem('brew:session')
  localStorage.removeItem('grinder:scale')
})
await browser.close()
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
