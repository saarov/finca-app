import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

/**
 * A bottom sheet you can throw away.
 *
 * Drags follow the finger downward and rubber-band upward. Release either
 * carries the sheet the rest of the way out or brings it home, and both are
 * animated — unmounting with no exit is what reads as the sheet vanishing
 * rather than leaving.
 *
 * The tipping point is half the sheet's own height rather than a fixed
 * distance. On a sheet seven hundred pixels tall, a hundred-pixel threshold
 * sits so near the top that a drag which still feels exploratory has already
 * committed. A flick still dismisses from anywhere.
 *
 * The drag only engages from the grabber and header, never from the body:
 * the sheet is full of steppers and note chips, and one that closed whenever
 * a scroll started would be unusable.
 */

/**
 * Every sheet currently open, in the order they opened.
 *
 * A sheet can be opened from inside another — the dial-in assistant comes up
 * over the save sheet — and both of them listen for Escape on the window. One
 * keypress reaches both listeners, so without this the assistant took the save
 * sheet down with it and the brew being logged went with it. Escape belongs to
 * the sheet on top, and only to that one. No effect on a phone, which has no
 * Escape key, and every effect on a desktop and on the scripts that drive it.
 */
const openSheets: symbol[] = []

/**
 * How many sheets are open, for something that must not arrive on top of one.
 *
 * A notice from the owner (components/NoticeSheet.tsx) can turn up at any
 * moment, and the save sheet, the suggester and the dial-in assistant are all
 * things somebody is in the middle of. It waits for this to read zero. The
 * count includes the asker's own sheet once that is open, so it is a
 * question to ask before opening and not after.
 */
const sheetWatchers = new Set<() => void>()

function sheetsChanged(): void {
  for (const watcher of sheetWatchers) watcher()
}

function watchSheets(watcher: () => void): () => void {
  sheetWatchers.add(watcher)
  return () => {
    sheetWatchers.delete(watcher)
  }
}

export function useOpenSheets(): number {
  return useSyncExternalStore(watchSheets, () => openSheets.length)
}

/** Past this share of the sheet's height, releasing sends it the rest of the way. */
const DISMISS_FRACTION = 0.5
const DISMISS_VELOCITY = 0.5 // px per ms
const EXIT_MS = 280
const ENTER_MS = 420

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
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const keyboard = useKeyboardViewport(open, bodyRef)
  const [scrolled, setScrolled] = useState(false)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [closing, setClosing] = useState(false)

  /** How far the sheet had travelled when let go — see `transition` below. */
  const [returnFrom, setReturnFrom] = useState(0)
  /**
   * Whether the opening animation has already played. It is keyed off nothing
   * but the element, so leaving it applied made it re-run on every release:
   * the sheet dropped back off-screen and slid up again.
   */
  const [entered, setEntered] = useState(false)

  /** This sheet's place in `openSheets`. Stable for the life of the component. */
  const identity = useRef(Symbol('sheet'))

  const start = useRef({ y: 0, t: 0 })
  const last = useRef({ y: 0, t: 0 })
  /**
   * A sample from shortly before the last. Velocity has to come from the tail
   * of the gesture: averaged from the start, dragging down quickly and then
   * holding still still reads as a flick, which is the opposite of what
   * holding still asks for.
   */
  const previous = useRef({ y: 0, t: 0 })
  const closeTimer = useRef<number | undefined>(undefined)

  /** Carries the sheet out, then unmounts it. */
  const dismiss = () => {
    if (closeTimer.current !== undefined) return
    setDragging(false)
    setEntered(true)
    setClosing(true)
    setDragY(panelRef.current?.offsetHeight ?? window.innerHeight)
    closeTimer.current = window.setTimeout(onClose, EXIT_MS)
  }

  useEffect(() => {
    if (!open) return
    setDragY(0)
    setClosing(false)
    setEntered(false)
    closeTimer.current = undefined
    const done = window.setTimeout(() => setEntered(true), ENTER_MS + 40)

    const self = identity.current
    openSheets.push(self)
    sheetsChanged()

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !dismissible) return
      // Only the topmost sheet answers, so closing the one in front cannot
      // close whatever it was opened from.
      if (openSheets[openSheets.length - 1] !== self) return
      dismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(done)
      window.clearTimeout(closeTimer.current)
      closeTimer.current = undefined
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
      const at = openSheets.lastIndexOf(self)
      if (at !== -1) openSheets.splice(at, 1)
      sheetsChanged()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, dismissible])

  if (!open) return null

  const onPointerDown = (e: React.PointerEvent) => {
    if (!dismissible || closing) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { y: e.clientY, t: e.timeStamp }
    last.current = start.current
    previous.current = start.current
    setReturnFrom(0)
    // Grabbing it early takes it out of its entrance rather than fighting it.
    setEntered(true)
    setDragging(true)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return
    const delta = e.clientY - start.current.y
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
    const threshold = (panelRef.current?.offsetHeight ?? 600) * DISMISS_FRACTION

    if (dragY > threshold || velocity > DISMISS_VELOCITY) {
      dismiss()
      return
    }

    // Two frames, deliberately. Turning the transition back on and moving the
    // sheet home in the same commit leaves the browser nothing to interpolate
    // from — it sees only the final value with a duration attached, and jumps.
    setDragging(false)
    setReturnFrom(dragY)
    requestAnimationFrame(() => setDragY(0))
  }

  const height = panelRef.current?.offsetHeight ?? 600
  const backdrop = closing ? 0 : Math.max(0, 1 - dragY / (height * 0.9))

  const transition = dragging
    ? 'none'
    : closing
      ? `transform ${EXIT_MS}ms var(--ease-sheet)`
      : `transform ${Math.round(240 + Math.min(returnFrom, 400) * 0.6)}ms var(--ease-sheet)`

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      // Named by its title, so a screen reader announces which sheet opened.
      aria-label={title}
      // With a keyboard up, the overlay is the part of the screen the
      // keyboard has left, rather than the whole screen: see
      // `useKeyboardViewport`.
      style={keyboard ? { top: keyboard.top, height: keyboard.height, bottom: 'auto' } : undefined}
    >
      <button
        type="button"
        aria-label="Close"
        tabIndex={dismissible ? 0 : -1}
        onClick={() => dismissible && dismiss()}
        className="absolute inset-0 bg-black/40"
        style={{
          opacity: backdrop,
          transition: dragging ? 'none' : `opacity ${closing ? EXIT_MS : 260}ms var(--ease-sheet)`,
          animation: entered ? undefined : 'sheet-fade 260ms var(--ease-out) both',
        }}
      />

      <div
        ref={panelRef}
        className="relative flex max-h-[92dvh] flex-col rounded-t-xl bg-ground shadow-lg"
        style={{
          // A few pixels short of the visible height, so the sheet's top
          // corners still show and it still reads as a sheet.
          maxHeight: keyboard ? keyboard.height - 12 : undefined,
          transform: `translateY(${Math.max(0, dragY)}px)`,
          transition,
          animation: entered ? undefined : `sheet-in ${ENTER_MS}ms var(--ease-sheet) both`,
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
          {/* A hairline once the body has scrolled under the title, and none
              at rest — the same rule as the screen header. Without it a field
              scrolling up was sliced off mid-letter by nothing visible, which
              reads as a rendering fault rather than as content passing under
              an edge. */}
          <header
            className={`flex items-center justify-between gap-3 border-b px-6 pb-4 pt-2 transition-colors duration-(--duration-quick) ${
              scrolled ? 'border-hairline' : 'border-transparent'
            }`}
          >
            <h2 className="font-display text-title tracking-tight text-ink">{title}</h2>
          </header>
        </div>

        <div
          ref={bodyRef}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 2)}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6"
        >
          {children}
        </div>

        {footer && (
          <div className="safe-b shrink-0 border-t border-hairline bg-ground px-6 pb-3 pt-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * The part of the screen a keyboard has left, while one is up.
 *
 * iOS does not shrink the page for its keyboard: it slides the keyboard over
 * the bottom of it and shrinks only the *visual* viewport. A sheet is pinned
 * to the bottom of the page, so every field in its lower half — the brew
 * note, the grind, a new coffee's name — went under the keyboard the moment
 * it was tapped, and nothing scrolled, because as far as the page was
 * concerned the field was on screen.
 *
 * So while a keyboard is up the sheet is laid out in the visual viewport
 * instead: the overlay takes its top and height, the panel's cap follows, and
 * the sheet's bottom edge — the Save bar — sits on the keyboard. Then the
 * focused field is scrolled into the sheet's own view, once, as the keyboard
 * arrives.
 *
 * "A keyboard is up" is inferred: the visual viewport more than 120px shorter
 * than the layout one, at a scale of 1. Pinch zoom also shrinks the visual
 * viewport, and following that would have the sheet chase the zoom around.
 * Null the rest of the time, so a sheet with no keyboard is laid out exactly
 * as it always was.
 */
function useKeyboardViewport(
  active: boolean,
  bodyRef: { current: HTMLElement | null },
): { top: number; height: number } | null {
  const [viewport, setViewport] = useState<{ top: number; height: number } | null>(null)

  useEffect(() => {
    const vv = window.visualViewport
    if (!active || !vv) return
    let wasUp = false

    const read = () => {
      const up = Math.abs(vv.scale - 1) < 0.01 && vv.height < window.innerHeight - 120
      setViewport(up ? { top: vv.offsetTop, height: vv.height } : null)
      if (up && !wasUp) {
        // After the sheet has re-laid itself out at the new height. By hand,
        // on the sheet's own scroller, rather than scrollIntoView: that
        // scrolls every ancestor that can move, and on iOS the page behind
        // a fixed sheet can — so it dragged the whole sheet up the screen
        // along with the field.
        requestAnimationFrame(() => {
          const body = bodyRef.current
          const focused = document.activeElement
          if (!body || !(focused instanceof HTMLElement) || !body.contains(focused)) return
          const box = body.getBoundingClientRect()
          const field = focused.getBoundingClientRect()
          const margin = 16
          if (field.bottom > box.bottom - margin) body.scrollTop += field.bottom - box.bottom + margin
          else if (field.top < box.top + margin) body.scrollTop -= box.top + margin - field.top
        })
      }
      wasUp = up
    }

    read()
    vv.addEventListener('resize', read)
    vv.addEventListener('scroll', read)
    return () => {
      vv.removeEventListener('resize', read)
      vv.removeEventListener('scroll', read)
      setViewport(null)
    }
  }, [active, bodyRef])

  return viewport
}
