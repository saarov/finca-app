import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconBack } from './Icons'

/**
 * Every screen shares this frame: a sticky hairline header, a centred column
 * capped for large displays, and bottom padding that clears the tab bar.
 */
export function Screen({
  title,
  subtitle,
  action,
  back,
  mark,
  backdrop,
  lead,
  children,
  padded = true,
}: {
  title: string
  subtitle?: ReactNode
  action?: ReactNode
  /** Shows a back chevron; `true` goes up one entry in history. */
  back?: boolean | string
  /** Sits after the title — the app mark, on the screen that carries the name. */
  mark?: ReactNode
  /**
   * A picture behind the top of the page, edge to edge, with the header and
   * `lead` over it.
   */
  backdrop?: ReactNode
  /** The text at the foot of the picture. Only shown with a `backdrop`. */
  lead?: ReactNode
  children: ReactNode
  padded?: boolean
}) {
  const navigate = useNavigate()
  const scrolled = useScrolled()
  const picture = useRef<HTMLElement>(null)
  const overPicture = useOver(picture, Boolean(backdrop))

  return (
    <div className={`mx-auto min-h-dvh w-full max-w-[680px]`}>
      {/* The hairline under the header appears only once something has
          scrolled beneath it. At rest the header is part of the page; once
          content slides under the blur it becomes a bar, and a bar needs an
          edge — without one, a stage name half-hidden behind the wordmark
          read as a rendering fault rather than as scrolled content. */}
      <header
        data-theme={overPicture ? 'dark' : undefined}
        className={`safe-bar-t sticky top-0 z-20 border-b transition-colors duration-(--duration-quick) ${
          backdrop && !scrolled ? 'bg-transparent' : 'bg-ground/85 backdrop-blur-xl'
        } ${scrolled ? 'border-hairline' : 'border-transparent'}`}
      >
        <div className="flex items-center gap-3 px-6 pb-4 pt-4">
          {back && (
            <button
              type="button"
              aria-label="Back"
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
              className="press -ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-xs"
            >
              <IconBack className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="flex items-baseline gap-2.5 truncate font-display text-screen leading-tight tracking-tight text-ink">
              {title}
              {mark}
            </h1>
            {subtitle && <div className="mt-0.5 truncate text-caption text-muted">{subtitle}</div>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      </header>

      {/* Always in the dark theme's colours, whichever the app is in. The text
          needs a fade under it, and in the light theme's cream that fade was
          fog over the picture; shortening it only moved the fog. Dark, it is
          shadow. The page then begins on a rounded edge, which the foot of the
          fade is coloured to show up (`--backdrop-foot` in theme.css).

          The picture reaches up behind the header, which is why its top is
          the header's height above the section. No z-index or `isolate` here:
          a stacking context round a screen traps its sheets under the tab bar
          (see `route-in` in theme.css). */}
      {backdrop && (
        <section ref={picture} data-theme="dark" className="relative px-6 pb-11 pt-65">
          <div className="pointer-events-none absolute inset-x-0 bottom-0 -top-[calc(var(--safe-bar-t)+6rem)] overflow-hidden bg-ground">
            {backdrop}
            <div className="absolute inset-x-0 top-0 h-36 bg-linear-to-b from-ground/85 via-ground/55 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 h-60 bg-linear-to-b from-transparent via-(--backdrop-foot)/75 via-55% to-(--backdrop-foot) to-88%" />
          </div>
          <div className="relative">{lead}</div>
        </section>
      )}

      <main className={`${backdrop ? 'relative -mt-6 rounded-t-[1.5rem] bg-ground shadow-[inset_0_1px_0_var(--backdrop-edge)]' : ''} ${padded ? 'px-6' : ''} pb-[calc(var(--safe-bar-b)+6rem)] pt-5`}>
        {children}
      </main>
    </div>
  )
}

/** Whether the page has scrolled away from the top. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY > 2)
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 2)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [])
  return scrolled
}

/**
 * Whether the header still has the picture under it, so it keeps the picture's
 * colours until the page's own ground reaches it.
 */
function useOver(ref: RefObject<HTMLElement | null>, on: boolean): boolean {
  const [over, setOver] = useState(on)
  useEffect(() => {
    const check = () => setOver(on && (ref.current?.getBoundingClientRect().bottom ?? 0) > 72)
    check()
    window.addEventListener('scroll', check, { passive: true })
    return () => window.removeEventListener('scroll', check)
  }, [ref, on])
  return over
}
