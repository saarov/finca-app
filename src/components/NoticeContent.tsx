import { Button } from './ui'

/**
 * What a notice says, and the one or two buttons under it.
 *
 * On its own so that it is drawn by one piece of code in the two places it
 * appears: in the sheet somebody is shown (NoticeSheet.tsx), and in the
 * preview the admin screen shows before sending one. A preview assembled
 * separately would be a picture of what the sheet looked like the day the
 * preview was written.
 *
 * The body is plain text and is set as text. A blank line starts a new
 * paragraph; a single line break is kept as one.
 */
export function NoticeContent({
  body,
  link,
  linkLabel,
  onFollow,
  onDismiss,
}: {
  body: string
  /** A path inside the app that the first button opens, or null for none. */
  link: string | null
  linkLabel: string | null
  onFollow: () => void
  onDismiss: () => void
}) {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        {body.split(/\n{2,}/).map((paragraph, i) => (
          <p key={i} className="whitespace-pre-line text-body leading-relaxed text-muted">
            {paragraph}
          </p>
        ))}
      </div>
      {link ? (
        <div className="space-y-2.5">
          <Button variant="primary" full className="py-3.5" onClick={onFollow}>
            {linkLabel ?? DEFAULT_LINK_LABEL}
          </Button>
          {/* "Not now", as the grinder sheet says it, and not "Close": the
              backdrop is already a button by that name, and two controls
              with one name is one too many for a screen reader. */}
          <Button variant="quiet" full onClick={onDismiss}>
            Not now
          </Button>
        </div>
      ) : (
        <Button variant="primary" full className="py-3.5" onClick={onDismiss}>
          Got it
        </Button>
      )}
    </div>
  )
}

/** What the button says when a notice has somewhere to go and no word for it. */
export const DEFAULT_LINK_LABEL = 'Take a look'
