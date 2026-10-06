/**
 * Shared bits for the check scripts.
 *
 * Each script is otherwise standalone on purpose — it reads its own env and
 * launches its own browser, so any one of them can be run alone. Clearing up
 * is the exception: four scripts save brews, and four copies of the same
 * teardown is four places for it to rot.
 */

/**
 * Delete the newest `count` brews through the app's own multi-select.
 *
 * Through the UI rather than the database because it needs no service-role
 * key, and because a teardown that exercises a real feature is a teardown
 * that notices when that feature breaks.
 *
 * Newest first is the History default, and a script's own brews are the ones
 * it just saved, so the top of the list is exactly what it put there.
 *
 * Never throws. A failure to tidy up is not a failure of the thing under
 * test, and reporting it as one would send you looking in the wrong place.
 */
export async function removeNewestBrews(page, base, count = 1) {
  if (count < 1) return
  try {
    await page.goto(`${base}/history`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(900)

    await page.getByRole('button', { name: 'Select' }).click()
    await page.waitForTimeout(400)

    const rows = page.locator('button[aria-pressed]')
    for (let i = 0; i < count; i++) {
      await rows.nth(i).click()
      await page.waitForTimeout(200)
    }

    await page.getByRole('button', { name: new RegExp(`^Delete ${count} brews?$`) }).click()
    await page.waitForTimeout(300)
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await page.waitForTimeout(2000)
  } catch (e) {
    console.log(`  (could not clear up ${count} brew(s): ${e.message.split('\n')[0]})`)
  }
}

/**
 * Stand in for Supabase Realtime, so a check neither depends on it nor
 * touches it.
 *
 * The app holds a socket open while it is on screen and listens on one
 * private topic for the database saying a notice was sent or recalled
 * (src/lib/notices.ts). Left alone, every check script that signs in would
 * open that socket to the real project. This answers it instead: the socket
 * never leaves the browser.
 *
 * It speaks as much of the protocol as the client needs to believe it —
 * version 2.0.0, where every frame is `[join_ref, ref, topic, event,
 * payload]`: a join is accepted (or refused, with `refuse`), a leave and a
 * heartbeat are acknowledged, and `signal()` pushes a broadcast down every
 * open socket, which is all the database's trigger amounts to from the
 * phone's side.
 *
 * What it records is what the app asked for, which is the thing worth
 * asserting on: `joins` (each with its topic and the join payload, where
 * `config.private` and the access token are), and `leaves`.
 *
 * Call it before the page first loads.
 */
export async function fakeRealtime(page) {
  const sockets = new Set()
  const state = {
    joins: [],
    leaves: 0,
    /** Turn every join away, as Realtime does without the policy. */
    refuse: false,
    get open() {
      return sockets.size
    },
    signal(event = 'sent', topic = 'realtime:notices') {
      for (const ws of sockets) {
        ws.send(JSON.stringify([null, null, topic, 'broadcast', { type: 'broadcast', event, payload: {} }]))
      }
    },
  }

  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    sockets.add(ws)
    ws.onClose(() => sockets.delete(ws))
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') return
      let frame
      try {
        frame = JSON.parse(raw)
      } catch {
        return
      }
      const [joinRef, ref, topic, event, payload] = frame
      const reply = (status, response = {}) =>
        ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status, response }]))

      if (event === 'heartbeat') return reply('ok')
      if (event === 'phx_join') {
        state.joins.push({ topic, payload })
        return state.refuse
          ? reply('error', { reason: `Unauthorized: You do not have permissions to read from this Channel topic: ${topic}` })
          : reply('ok', { postgres_changes: [] })
      }
      if (event === 'phx_leave') {
        state.leaves++
        return reply('ok')
      }
      // `access_token` and anything else the client volunteers needs no answer.
    })
  })

  return state
}
