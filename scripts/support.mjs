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
