import { useEffect, type ReactNode } from 'react'
import { IconClose } from './Icons'

/**
 * A bottom sheet. Used for the post-brew flow, where the brew is still live in
 * the background and the screen underneath should not be torn down.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
  footer,
  dismissible = true,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  dismissible?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, dismissible])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Close"
        tabIndex={dismissible ? 0 : -1}
        onClick={() => dismissible && onClose()}
        className="absolute inset-0 bg-black/35"
      />

      <div className="relative flex max-h-[92dvh] flex-col rounded-t-lg border-t border-hairline bg-ground">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-4">
          <h2 className="font-display text-xl tracking-tight text-ink">{title}</h2>
          {dismissible && (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="-mr-2 p-2 text-muted active:opacity-50"
            >
              <IconClose className="h-5 w-5" />
            </button>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>

        {footer && (
          <div className="safe-b shrink-0 border-t border-hairline bg-ground px-5 pb-3 pt-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
