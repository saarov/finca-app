import { useState } from 'react'
import { Sheet } from './Sheet'
import { IconCheck, IconChevron } from './Icons'
import { useBrewSession } from '../lib/brewSession'
import { activeGrinders, grinderFor } from '../lib/grinders'
import { methodLabel } from '../lib/methods'
import type { Grinder } from '../lib/types'

/**
 * Which grinder this brew is on, and a way to put it on another.
 *
 * A line at the foot of the recipe figures, only when there is a choice —
 * with one grinder it could only be that one, and saying so on every brew
 * would be a line to read past. The one the method normally uses comes
 * first in the list, marked as such; choosing another is for this brew only
 * (see `BrewSetup.grinderId`), which is why the sheet says so rather than
 * offering to reassign the grinder.
 */
export function GrinderChoice({
  grinders,
  disabled,
}: {
  grinders: Grinder[] | null
  /** While the clock runs, the grinder is history: shown, not changeable. */
  disabled: boolean
}) {
  const { setup, patchSetup } = useBrewSession()
  const [open, setOpen] = useState(false)
  const active = activeGrinders(grinders)
  if (active.length < 2) return null

  const usual = grinderFor(setup.method, grinders, null)
  const current = grinderFor(setup.method, grinders, setup.grinderId)
  const ordered = usual ? [usual, ...active.filter((g) => g.id !== usual.id)] : active

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className="press -my-1.5 -ml-1 mt-0.5 flex min-h-9 max-w-full items-center gap-1 rounded-sm px-1 py-1.5 text-caption text-muted disabled:pointer-events-none"
      >
        <span className="truncate">
          Ground on the <span className="font-medium text-ink">{current?.name}</span>
        </span>
        {!disabled && <IconChevron className="h-3 w-3 shrink-0 rotate-90 text-faint" strokeWidth={2} />}
      </button>

      <Sheet open={open} title="Grind on" onClose={() => setOpen(false)}>
        <div className="space-y-2 pb-2">
          {ordered.map((grinder) => {
            const selected = grinder.id === current?.id
            const isUsual = grinder.id === usual?.id
            return (
              <button
                key={grinder.id}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  // Back on the usual one is no override at all, so the
                  // session says "the method's own" again.
                  patchSetup({ grinderId: isUsual ? null : grinder.id })
                  setOpen(false)
                }}
                className={`press flex w-full items-center gap-3 rounded-sm border px-4 py-3 text-left shadow-xs ${
                  selected ? 'border-accent bg-accent-soft' : 'border-hairline bg-surface'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-body ${selected ? 'text-accent' : 'text-ink'}`}>
                    {grinder.name}
                  </span>
                  <span className="block truncate text-caption text-muted">
                    {isUsual
                      ? `Your ${methodLabel(setup.method).toLowerCase()} grinder`
                      : usedFor(grinder)}
                  </span>
                </span>
                {selected && <IconCheck className="h-4 w-4 shrink-0 text-accent" strokeWidth={2.2} />}
              </button>
            )
          })}
          <p className="px-1 pt-2 text-caption leading-relaxed text-muted">
            For this brew only. Which grinder each method uses is set in Settings.
          </p>
        </div>
      </Sheet>
    </>
  )
}

function usedFor(grinder: Grinder): string {
  if (grinder.methods.length === 0) return 'Not set for a method'
  return `For ${grinder.methods.map((m) => methodLabel(m)).join(', ')}`
}
