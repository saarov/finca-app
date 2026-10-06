import type { ReactNode } from 'react'

/** A word beside an address: "Ours", "Admin", "Unconfirmed". */
export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="shrink-0 rounded-full border border-hairline px-2 py-0.5 text-micro font-medium text-muted">
      {children}
    </span>
  )
}

/**
 * In the app right now.
 *
 * Still, where the Brew tab's scale dot breathes. That one says a live link
 * is up and would be noticed going down; this is a fact about a moment a few
 * seconds ago, on a list of them, and a column of pulsing dots would be the
 * loudest thing on a screen whose job is to be read.
 */
export function OnlineDot() {
  return (
    <span className="flex shrink-0 items-center" title="In the app now">
      <span className="h-2 w-2 rounded-full bg-good" aria-hidden="true" />
      <span className="sr-only">In the app now</span>
    </span>
  )
}

/** A set of chips with a name: the label a `Field` gives a single control. */
export function ChoiceGroup({
  label,
  hint,
  children,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="label mb-2">{label}</legend>
      <div className="flex flex-wrap gap-1.5">{children}</div>
      {hint && <p className="mt-2.5 text-caption leading-relaxed text-muted">{hint}</p>}
    </fieldset>
  )
}
