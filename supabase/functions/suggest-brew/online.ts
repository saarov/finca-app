/**
 * The coffee, looked up on the roaster's own site while the recipe is
 * designed.
 *
 * A bag says what fits on a bag, and what was saved about a coffee is what
 * somebody bothered to type. The roaster's page for it usually says more:
 * the process in detail, the variety, the altitude, how dark it went, and
 * often how the roaster brews it themselves. So the recipe call may search
 * the web, up to three times, and is asked to look on the roaster's site
 * first and to use what it finds — and then to say what it found, in
 * `online`, so the sheet can tell the person the recipe leans on it.
 *
 * In the recipe call, not a call of its own before it like the grinder's.
 * The grinder is known before anything is asked; the coffee is often not,
 * since for a photo its roaster is only known once the label has been read,
 * and that happens inside this call. One call also means one wait.
 *
 * Not kept. A grinder's scale is looked up once and kept on its row; a
 * coffee could be too, on the shelf, and would save the search next time,
 * but that is a column and a decision of its own. For now it is looked up
 * each time it is asked about.
 *
 * What is trusted: the label and what they saved win where a page disagrees,
 * and only this exact coffee counts (not a different lot or a similar one).
 * The link is the one thing that is checked rather than asked for: it is
 * kept only if it is one of the pages the searches really returned
 * (`sources` from callTool), so a remembered or made-up address never
 * reaches the phone. A find with no such link is still passed on, without
 * one; a find with no search behind it at all is not a find.
 *
 * `online` is a required object of a boolean and two strings, none of them
 * nullable, so the tool stays at its sixteen union-typed fields (see
 * cups.ts); "nothing found" is false and two empty strings.
 */

/** How many searches one suggestion may make. */
export const SEARCHES = 3

export const ONLINE_PROPERTY = {
  type: 'object',
  description:
    'What you found online about this exact coffee and used in the recipe. found false, with summary and source both "", if you did not search, found nothing about this coffee, or found only a different lot or a similar coffee.',
  properties: {
    found: { type: 'boolean' },
    summary: {
      type: 'string',
      description:
        'One or two short sentences to them ("you"), at most 220 characters: what the page told you that the label or their notes did not, and how it changed the recipe. "" when found is false. No markdown, no URL.',
    },
    source: {
      type: 'string',
      description: 'The URL of the page it came from, exactly as the search returned it. "" when found is false.',
    },
  },
  required: ['found', 'summary', 'source'],
}

export const ONLINE_PROMPT = `

Looking it up:
- When the photo, the coffee they chose or their words name a particular coffee, search the web for it before designing: the roaster's own page for that coffee first, and a shop or importer listing for it only if the roaster has none. Look for what the label or their notes leave out — process, variety, altitude, roast level, tasting notes — and any brewing advice the roaster gives. Up to ${SEARCHES} searches. Do not search when there is no particular coffee to find (a style of cup, a bare origin).
- Only this exact coffee counts. A different lot, year or roaster's version of it is not it.
- Where a page and the label or what they saved disagree, trust the label and what they saved.
- A coffee you could not place from what they gave counts as enough to go on once a search finds its page.
- Use what you find in the recipe, and fill "online": what you found and how it shaped the recipe, and the page's URL.`

/**
 * `online` as it may go to the phone: a find with its summary, and its link
 * only when the searches really returned it; otherwise nothing at all.
 */
export function settleOnline(suggestion: Record<string, unknown>, sources: string[]): void {
  const raw = suggestion.online as { found?: unknown; summary?: unknown; source?: unknown } | undefined
  delete suggestion.online
  if (!raw || raw.found !== true || sources.length === 0) return
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 300) : ''
  if (!summary) return
  const source = typeof raw.source === 'string' ? raw.source.trim() : ''
  const searched = new Set(sources.map(normal))
  suggestion.online = { summary, source: source && searched.has(normal(source)) ? source : '' }
}

/** A URL compared without its fragment or a trailing slash, which a quote can add or drop. */
function normal(url: string): string {
  return url.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()
}
