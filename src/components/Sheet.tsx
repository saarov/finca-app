import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * A bottom sheet you can throw away.
 *
 * Drags follow the finger downward and rubber-band upward, so the sheet has
 * a sense of weight rather than simply being a panel that appears. Release
 * dismisses on either distance or velocity — a short fast flick should close
 * it just as a slow long drag does.
 *
 * The drag only engages from the grabber and header, never from the body:
 * the sheet is full of steppers and note chips, and a sheet that closed
 * whenever a scroll started would be unusable.
 */

const DISMISS_DISTANCE = 120
const DISMISS_VELOCITY = 0.5 // px per ms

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
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  /**
   * How far the sheet had travelled when it was let go.
   *
   * Held separately because the return duration is read on the frame after
   * release, by which time dragY is already zero — scaling off dragY itself
   * silently pinned every return to the minimum.
   */
  const [returnFrom, setReturnFrom] = useState(0)
  /**
   * Whether the opening animation has already played.
   *
   * It is keyed off nothing but the element, so leaving it applied meant it
   * re-ran every time a drag ended: releasing the sheet sent it back down to
   * translateY(100%) and slid it up again, which is the lurch that reads as
   * a snap. It must run once, on open, and never again.
   */
  const [entered, setEntered] = useState(false)
  const start = useRef({ y: 0, t: 0 })
  const last = useRef({ y: 0, t: 0 })
  /**
   * A sample from shortly before the last one.
   *
   * Velocity has to be measured over the tail of the gesture, not its whole
   * length: drag down quickly, hold still, and let go, and an average taken
   * from the start still reads as a flick and throws the sheet away — the
   * opposite of what holding still asks for.
   */
  const previous = useRef({ y: 0, t: 0 })

  useEffect(() => {
    if (!open) return
    setDragY(0)
    setEntered(false)
    const done = window.setTimeout(() => setEntered(true), 460)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(done)
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, dismissible])

  if (!open) return null

  const onPointerDown = (e: React.PointerEvent) => {
    if (!dismissible) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setReturnFrom(0)
    // Grabbing it early takes it out of its entrance rather than fighting it.
    setEntered(true)
    start.current = { y: e.clientY, t: e.timeStamp }
    last.current = start.current
    previous.current = start.current
    setDragging(true)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return
    const delta = e.clientY - start.current.y
    // Keep the reference sample roughly 50ms behind the newest one.
    if (e.timeStamp - previous.current.t > 50) previous.current = last.current
    last.current = { y: e.clientY, t: e.timeStamp }
    // Pulling up meets resistance rather than a wall.
    setDragY(delta < 0 ? delta / 4 : delta)
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragging) return
    e.currentTarget.releasePointerCapture(e.pointerId)

    const elapsed = Math.max(1, last.current.t - previous.current.t)
    const velocity = (last.current.y - previous.current.y) / elapsed
    if (dragY > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) {
      setDragging(false)
      onClose()
      return
    }

    // Two frames, deliberately. Turning the transition back on and moving the
    // sheet home in the same commit leaves the browser nothing to interpolate
    // from — it sees only the final value with a duration attached, and jumps.
    // Restoring the transition first, then releasing the offset a frame later,
    // is what makes the sheet travel back rather than snap.
    setDragging(false)
    setReturnFrom(dragY)
    requestAnimationFrame(() => setDragY(0))
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Close"
        tabIndex={dismissible ? 0 : -1}
        onClick={() => dismissible && onClose()}
        className="absolute inset-0 bg-black/40 transition-opacity"
        style={{
          animation: 'sheet-fade 260ms var(--ease-out) both',
          // The backdrop thins as the sheet is pulled away.
          opacity: dragY > 0 ? Math.max(0, 1 - dragY / 400) : 1,
        }}
      />

      <div
        className="relative flex max-h-[92dvh] flex-col rounded-t-xl bg-ground shadow-lg"
        style={{
          transform: `translateY(${Math.max(0, dragY)}px)`,
          // Longer the further it has to come back, so a big drag does not
          // return at the same speed as a nudge.
          transition: dragging
            ? 'none'
            : `transform ${Math.round(240 + Math.min(returnFrom, DISMISS_DISTANCE) * 1.4)}ms var(--ease-sheet)`,
          animation: entered ? undefined : 'sheet-in 420ms var(--ease-sheet) both',
        }}
      >
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDragging(false)}
          style={{ touchAction: 'none' }}
          className={dismissible ? 'shrink-0 cursor-grab active:cursor-grabbing' : 'shrink-0'}
        >
          {dismissible && (
            <div className="flex justify-center pb-1 pt-3">
              <span className="h-1 w-9 rounded-full bg-hairline" />
            </div>
          )}
          <header className="flex items-center justify-between gap-3 px-6 pb-4 pt-2">
            <h2 className="font-display text-[1.375rem] tracking-tight text-ink">{title}</h2>
          </header>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6">{children}</div>

        {footer && (
          <div className="safe-b shrink-0 border-t border-hairline bg-ground px-6 pb-3 pt-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
