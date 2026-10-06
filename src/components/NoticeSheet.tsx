import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useBrewSession } from '../lib/brewSession'
import { current, dismissNotice, startNotices, useNotices, type Notice } from '../lib/notices'
import { Sheet, useOpenSheets } from './Sheet'
import { Button } from './ui'

/**
 * A message from the owner, as a sheet.
 *
 * `lib/notices.ts` knows what is waiting. This decides when to say it, and
 * the answer is "when it would not be in the way":
 *
 * - **Never over a brew.** From the moment the timer starts until the brew is
 *   saved or discarded, nothing appears — not while pouring, not while paused,
 *   not over the sheet where the brew is being logged. The phone goes on
 *   checking in throughout, so a notice sent to whoever is online still
 *   reaches someone at the kettle; it is only held until they are done. Then
 *   it waits a little longer, so "Brew saved" is read first and this is not
 *   what greets the last sip.
 * - **Never on top of another sheet.** The suggester, the dial-in assistant
 *   and the grinder picker are all things somebody is halfway through.
 * - **Never over a form.** Adding a coffee or editing a brew is typing, and a
 *   sheet that slides up under a thumb takes the next keystroke with it.
 *
 * Whatever lifts the hold — the save, the sheet closing, leaving the form —
 * re-runs the effect below, so a held notice appears then rather than at the
 * next check-in.
 *
 * It arrives a beat after it could, like the install and grinder sheets. On
 * a launch where the grinder sheet is due as well, whichever is ready first
 * opens and the other waits behind it: that sheet makes the same check
 * (GrinderHint.tsx). A longer beat here was tried as the whole answer and was
 * not one, because the grinder sheet's 900ms starts when its read comes back,
 * not at launch.
 *
 * ## Seen means dismissed
 *
 * The version pill records itself the moment it is shown, because it leaves
 * by itself after ten seconds and would otherwise return on every launch it
 * was missed. This does the opposite for the opposite reason: a sheet stays
 * until it is answered, so there is no "shown but missed" — only a page that
 * was closed or reloaded underneath it, and then it should come back. That
 * includes the one reload the app performs itself: an update taking over in
 * the first seconds of a launch can take this sheet with it, and it returns
 * on the new build a moment later.
 *
 * Dragging it away, tapping outside and Escape all count as an answer.
 *
 * More than one waiting are shown one at a time, oldest first.
 */

/** A beat after the screen settles, so it arrives rather than ambushes. */
const ARRIVE_MS = 1200
/** The toast that says the brew is saved stays for 1900; this lets it finish. */
const AFTER_BREW_MS = 2600
/** Adding or editing: `/beans/new`, `/beans/:id/edit`, `/history/:id/edit`. */
const TYPING = /\/(new|edit)$/

export function NoticeSheet() {
  const { user } = useAuth()
  const { timer } = useBrewSession()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const openSheets = useOpenSheets()
  const waiting = useNotices()
  const [showing, setShowing] = useState<Notice | null>(null)

  const userId = user?.id ?? null
  useEffect(() => {
    if (!userId) return
    return startNotices(userId)
  }, [userId])

  // Declared before the effect that shows a notice, so that on the commit
  // where a brew ends this has already set the pause the other one reads.
  const brewing = timer.started
  const wasBrewing = useRef(brewing)
  const quietUntil = useRef(0)
  useEffect(() => {
    if (wasBrewing.current && !brewing) quietUntil.current = Date.now() + AFTER_BREW_MS
    wasBrewing.current = brewing
  }, [brewing])

  const next = waiting.find(current) ?? null
  const held = brewing || openSheets > 0 || TYPING.test(pathname)

  useEffect(() => {
    if (showing || !next || held) return
    // Always a wait, never zero. A brew a reload interrupted is put back by
    // the session's own effect, which runs after this one, so for the first
    // commit the timer still reads idle; the wait is what gives `held` the
    // chance to turn true and cancel this before anything is shown.
    const wait = Math.max(ARRIVE_MS, quietUntil.current - Date.now())
    const timeout = window.setTimeout(() => {
      // Its hour may have run out while it waited behind a brew.
      if (current(next)) setShowing(next)
    }, wait)
    return () => window.clearTimeout(timeout)
  }, [showing, next, held])

  const dismiss = () => {
    if (showing) dismissNotice(showing.id)
    setShowing(null)
  }

  return (
    <Sheet open={showing !== null} title={showing?.title ?? ''} onClose={dismiss}>
      {showing && (
        <div className="space-y-5">
          <div className="space-y-3">
            {showing.body.split(/\n{2,}/).map((paragraph, i) => (
              <p key={i} className="whitespace-pre-line text-body leading-relaxed text-muted">
                {paragraph}
              </p>
            ))}
          </div>
          {showing.link ? (
            <div className="space-y-2.5">
              <Button
                variant="primary"
                full
                className="py-3.5"
                onClick={() => {
                  const to = showing.link
                  dismiss()
                  if (to) navigate(to)
                }}
              >
                {showing.linkLabel ?? 'Take a look'}
              </Button>
              {/* "Not now", as the grinder sheet says it, and not "Close": the
                  backdrop is already a button by that name, and two controls
                  with one name is one too many for a screen reader. */}
              <Button variant="quiet" full onClick={dismiss}>
                Not now
              </Button>
            </div>
          ) : (
            <Button variant="primary" full className="py-3.5" onClick={dismiss}>
              Got it
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}
