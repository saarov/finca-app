import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sheet, useOpenSheets } from './Sheet'
import { Button } from './ui'
import { activeGrinders, grindersKnown } from '../lib/grinders'
import type { Grinder } from '../lib/types'

/**
 * Shown once on the Brew tab to someone who has not told the app their
 * grinder, saying what it would get them.
 *
 * Without one, a suggested recipe can only give the grind in words —
 * "medium-fine, like table salt" — because a number means nothing until it
 * is a number on a particular grinder's scale. That is the whole of the
 * pitch, so it is the whole of the sheet. Once, and then only a quiet line in
 * the suggest sheet, where the gap actually shows: a reminder every visit
 * would be a tax on everyone who grinds by feel on purpose.
 *
 * Kept on the phone, like the install sheet's flag. Never over a brew in
 * progress, and never before the grinders have been read — an empty list
 * while the read is out is not the same as having none.
 *
 * And never on top of another sheet. A notice from the owner
 * (NoticeSheet.tsx) is due at about the same moment after a launch, and which
 * of the two is ready first depends on which read came back first. Whichever
 * it is, the other waits for it to be closed. Its own sheet counts once it is
 * open, which is harmless: by then the timer below has already fired.
 */
const SEEN_KEY = 'finca:grinderHintSeen'

export function GrinderHint({ grinders, brewing }: { grinders: Grinder[] | null; brewing: boolean }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const covered = useOpenSheets() > 0
  const missing = grinders !== null && grindersKnown() && activeGrinders(grinders).length === 0

  useEffect(() => {
    if (!missing || brewing || covered) return
    try {
      if (localStorage.getItem(SEEN_KEY)) return
    } catch {
      // Private mode: better shown each visit than never.
    }
    // A beat after the tab settles, so it arrives rather than ambushes.
    const timer = window.setTimeout(() => setOpen(true), 900)
    return () => window.clearTimeout(timer)
  }, [missing, brewing, covered])

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      /* nothing to be done */
    }
    setOpen(false)
  }

  return (
    <Sheet open={open} title="Which grinder do you use?" onClose={dismiss}>
      <div className="space-y-5">
        <p className="text-body leading-relaxed text-muted">
          Tell Finca your grinder and a suggested recipe comes with a setting on its own scale —
          like <span className="tnum text-ink">1.6.1</span> on a Chestnut or{' '}
          <span className="tnum text-ink">18</span> on a Niche — worked out from how it is
          adjusted and the brews you have made on it. Without one, the grind can only be given in
          words.
        </p>
        <p className="text-body leading-relaxed text-muted">
          Have more than one? Add each, and say which methods it is for.
        </p>
        <div className="space-y-2.5">
          <Button
            variant="primary"
            full
            className="py-3.5"
            onClick={() => {
              dismiss()
              navigate('/settings#grinders')
            }}
          >
            Add a grinder
          </Button>
          <Button variant="quiet" full onClick={dismiss}>
            Not now
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
