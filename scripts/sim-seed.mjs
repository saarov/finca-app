/**
 * A way into the app for the iOS Simulator's Safari, which cannot be scripted.
 *
 * Playwright can write to storage before a page loads; the Simulator cannot,
 * and typing a password into it by hand for every look is slow. So this
 * writes one page, `.shots/seed.html`, that the dev server serves from its
 * own origin: opened in the Simulator it signs the e2e account in (with a
 * session fetched here, so no password is ever typed), dismisses the two
 * first-run sheets, puts a paused brew in storage and goes to the app.
 *
 *   node scripts/sim-seed.mjs
 *   then open  http://localhost:5173/.shots/seed.html?scene=scale&theme=dark
 *
 * Scenes: `plan` (timer only), `scale` (with a scale's curve), `crowded`
 * (five pours seconds apart), `over` (past the target), `clear` (no brew).
 *
 * The page holds a live session for the e2e account. `.shots/` is gitignored
 * and never built; delete the page when done all the same.
 *
 * What the Simulator settles and what it does not: it is real WebKit, so type,
 * SVG and CSS are Safari's. It has no Bluetooth, so the scale's face cannot
 * be reached in it, and it is not a phone on a counter.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const root = '/path/to/finca'
const read = async (file) =>
  Object.fromEntries(
    (await readFile(`${root}/${file}`, 'utf8'))
      .split('\n')
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()]),
  )
const env = await read('.env.local')
const e2e = await read('.e2e.local')

const response = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: e2e.E2E_EMAIL, password: e2e.E2E_PASSWORD }),
})
if (!response.ok) throw new Error(`Could not sign the e2e account in (${response.status})`)
const session = await response.json()
// supabase-js keeps its session under a key named for the project.
const ref = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0]

const page = `<!doctype html><meta charset="utf-8"><title>seed</title><script>
const q = new URLSearchParams(location.search)
const scene = q.get('scene') || 'scale'
localStorage.setItem('sb-${ref}-auth-token', ${JSON.stringify(JSON.stringify(session))})
localStorage.setItem('finca:installHintSeen', '1')
localStorage.setItem('finca:grinderHintSeen', '1')
localStorage.setItem('brew:theme', q.get('theme') || 'light')
localStorage.setItem('brew:planView', 'graph')
const st = (id, label, atS, waterPct) => ({ id, label, atS, waterPct })
const USUAL = [st('bloom', 'Bloom', 0, 0.125), st('pour1', 'First pour', 60, 0.6), st('pour2', 'Second pour', 100, 1), st('drawdown', 'Drawdown', 140, null)]
const CROWDED = [st('bloom', 'Bloom', 0, 0.125), st('pour1', 'First pour', 30, 0.3), st('pour2', 'Second pour', 35, 0.34), st('pour3', 'Third pour', 40, 0.6), st('pour4', 'Fourth pour', 45, 0.8), st('pour5', 'Fifth pour', 50, 1), st('drawdown', 'Drawdown', 120, null)]
// What a scale would have recorded pouring the plan by hand, in half-second steps.
function pourCurve(stages, totalG, untilS) {
  const g = []
  let level = 0
  for (let i = 0; i * 0.5 <= untilS; i++) {
    const s = i * 0.5
    let target = 0
    for (const x of stages) {
      if (x.waterPct === null || x.atS > s) continue
      const full = x.waterPct * totalG
      const into = Math.min(1, Math.max(0, (s - x.atS - 1.5) / Math.max(4, (full - target) / 9)))
      target = target + (full - target) * into
    }
    const pouring = target - level > 0.05
    level = Math.max(level, target)
    g.push(Math.round((level + (pouring ? Math.sin(i * 1.7) * 0.6 : 0)) * 10) / 10)
  }
  return g
}
const scenes = {
  plan: { stages: USUAL, targetS: 180, elapsedS: 80, curve: false },
  scale: { stages: USUAL, targetS: 180, elapsedS: 80, curve: true },
  crowded: { stages: CROWDED, targetS: 150, elapsedS: 43, curve: true },
  over: { stages: USUAL, targetS: 180, elapsedS: 205, curve: false },
}
const s = scenes[scene]
if (!s) {
  localStorage.removeItem('brew:session')
  localStorage.removeItem('scale:curve')
} else {
  const startedAt = Date.now() - 600000
  localStorage.setItem('brew:session', JSON.stringify({
    setup: { method: 'pourover', doseG: 15, ratio: 16, targetS: s.targetS, useTarget: true, tempC: null, grind: '', useStages: true, timedStages: true, linkPours: false, iced: false, icePct: 30, stages: s.stages, recipeId: null },
    // Paused, so the moment holds still.
    timer: { status: 'paused', startedAt, pausedTotal: 0, pausedAt: startedAt + s.elapsedS * 1000 },
    savedAt: Date.now(),
  }))
  if (s.curve) localStorage.setItem('scale:curve', JSON.stringify({ startedAt, g: pourCurve(s.stages, 240, s.elapsedS) }))
  else localStorage.removeItem('scale:curve')
}
location.replace('/')
</script>`

await mkdir(`${root}/.shots`, { recursive: true })
await writeFile(`${root}/.shots/seed.html`, page)
console.log('Open http://localhost:5173/.shots/seed.html?scene=scale in the Simulator. Scenes: plan, scale, crowded, over, clear.')
