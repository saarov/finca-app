import { useToast } from '../lib/toast'

/**
 * The confirmation itself: a tick that draws itself, then the word.
 *
 * Sits above the tab bar rather than over the content, and never takes
 * pointer events — it reports, it does not ask.
 */
export function Toaster() {
  const toast = useToast()
  if (!toast) return null

  return (
    <div
      key={toast.shownAt}
      role="status"
      aria-live="polite"
      className="toast-in pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] z-40 flex justify-center px-6"
    >
      {/* The pill inverts with the theme, so the tick cannot use --good: that
          token tracks the page, and here it would land dark-on-dark. A single
          mid green reads against both faces of --ink. */}
      <div className="flex items-center gap-2.5 rounded-full bg-ink px-4 py-2.5 shadow-lg">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="none" stroke="#5faa58" strokeWidth="2" opacity=".4" />
          <path
            className="toast-tick"
            d="M7 12.4 10.6 16 17 8.8"
            fill="none"
            stroke="#5faa58"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="text-[0.9375rem] font-medium text-ground">{toast.message}</span>
      </div>
    </div>
  )
}
