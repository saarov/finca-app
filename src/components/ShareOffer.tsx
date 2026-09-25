import { useNavigate } from 'react-router-dom'
import { clearShareOffer, useShareOffer } from '../lib/shareOffer'
import { IconChevron, IconClose } from './Icons'

/**
 * "Share this brew", offered after a save and left there until answered.
 *
 * It sits in App's fixed stack under the toast, so the two are read in the
 * order they happen: the brew is saved, and then — separately — here is
 * something you could do with it. Keeping them as one line was the other
 * option and it was wrong twice over. "Brew saved — share?" makes a
 * confirmation ask a question, so it can no longer leave on its own; and it
 * makes the offer arrive with the same urgency as the news, which is not how
 * either of them is meant to be read.
 *
 * Unlike everything else in that stack it takes a tap, hence
 * `pointer-events-auto` against the stack's `none` — twice, because the row
 * carries two separate answers and Dismiss must not be a smaller target than
 * the thing it declines.
 */
export function ShareOffer() {
  const navigate = useNavigate()
  const brewId = useShareOffer()
  if (!brewId) return null

  return (
    <div className="pointer-events-auto w-full max-w-[420px]">
      <div
        style={{ animation: 'toast-in var(--duration-base) var(--ease-spring) both' }}
        className="flex items-stretch gap-1 rounded-lg border border-hairline bg-surface p-1 shadow-lg"
      >
        <button
          type="button"
          onClick={() => navigate(`/history/${brewId}/share`)}
          className="press flex flex-1 items-center gap-3 rounded-md py-2 pl-3 pr-1 text-left"
        >
          {/* The mark, not the dripper: this is Finca offering to make
              something, rather than a label for the brewing method. */}
          <svg viewBox="0 0 64 64" className="h-6 w-6 shrink-0 text-accent" aria-hidden="true">
            <g transform="translate(32 32) scale(0.70) translate(-32 -32) translate(5.0 -0.95)">
              <path
                fillRule="evenodd"
                fill="currentColor"
                d="M13.7 9.7L42.6 9.7L43 10.6L41.7 14.7L42.2 15.8L50.7 16.2L52.2 16.9L54.6 19.8L59 35.1L59 37.5L58.1 39.9L56.4 41.6L49.6 45.1L46.7 51.2L42.8 54.1L12.4 54.3L9.8 53.4L5.7 48.6L5 44.7L13.1 20L13.1 17.8L12.2 16L8.5 13.8L7.9 12.8L11.1 10.6L13.7 9.7Z M41.9 19.3L49.6 19.3L51.6 21.3L55.9 36.8L54.6 38.8L49 41.8L47.9 40.5L41.5 21.1L41.9 19.3Z"
              />
            </g>
          </svg>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold leading-tight text-ink">
              Share this brew
            </span>
            <span className="block text-caption leading-tight text-muted">
              A story, or a card
            </span>
          </span>
          <IconChevron className="h-4 w-4 shrink-0 text-accent" />
        </button>

        <span className="my-1.5 w-px shrink-0 bg-hairline" aria-hidden="true" />

        <button
          type="button"
          onClick={clearShareOffer}
          aria-label="Dismiss"
          className="press flex w-11 shrink-0 items-center justify-center rounded-md text-faint"
        >
          <IconClose className="h-4 w-4" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  )
}
