import type { ReactNode } from 'react'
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
  children: ReactNode
  padded?: boolean
}) {
  const navigate = useNavigate()

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[680px]">
      <header className="safe-t sticky top-0 z-20 bg-ground/85 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-6 pb-4 pt-4">
          {back && (
            <button
              type="button"
              aria-label="Back"
              onClick={() => (typeof back === 'string' ? navigate(back) : navigate(-1))}
              className="press -ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-xs"
            >
              <IconBack className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="flex items-baseline gap-2.5 truncate font-display text-[1.75rem] leading-tight tracking-tight text-ink">
              {title}
              {mark}
            </h1>
            {subtitle && <div className="mt-0.5 truncate text-[0.8125rem] text-muted">{subtitle}</div>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      </header>

      <main className={`${padded ? 'px-6' : ''} pb-[calc(env(safe-area-inset-bottom,0px)+6rem)] pt-5`}>
        {children}
      </main>
    </div>
  )
}
