import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NOTE_GROUPS, isKnownNote, matchNotes, noteTint } from '../lib/tastingNotes'
import { IconCheck, IconClose } from './Icons'
import { Label, SmoothHeight } from './ui'

/**
 * Choosing what a brew tasted of.
 *
 * The old version put all five families on screen at once, every chip in the
 * same beige outline, and asked somebody holding a hot cup to scroll two and a
 * half screens to find "caramel". Three things were wrong with it and they
 * pulled against each other: it was too long, the vocabulary was too thin to
 * say what a coffee actually tasted of, and there was no way to add a word it
 * did not know except to write prose in a different box that nothing else in
 * the app can read.
 *
 * The resolution is that only one family is on screen at a time. That is what
 * lets the list get three times longer while the section gets shorter, and it
 * is the only reason a seventy-note vocabulary is affordable here at all.
 *
 * ## What is chosen sits above what is on offer
 *
 * The answer comes first and the menu second. On a form this long the chosen
 * notes would otherwise be scattered through seven families the user has to go
 * back and hunt through to check their own work, and switching family would
 * hide the very thing they just picked.
 *
 * ## Colour is on the chip before it is chosen
 *
 * The old chips only took their colour once selected, which meant the menu —
 * the part you actually have to read — was the part with no information in it.
 * Now the hue is the note's own, so the eye lands near the right chip before
 * the words are read, and selection is shown by filling that same colour in
 * rather than by introducing one.
 */
export function NotePicker({
  selected,
  onChange,
}: {
  selected: string[]
  onChange: (notes: string[]) => void
}) {
  const [family, setFamily] = useState(NOTE_GROUPS[0].id)
  const [typed, setTyped] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  /** Which sides of the family row have more beyond them. */
  const [more, setMore] = useState({ left: false, right: false })

  // Seven families do not fit across a phone — 445px of them into 375 on the
  // narrowest one still in use — and a row that is silently cut off at the
  // screen edge is a row whose last three families do not exist as far as
  // anybody can tell. Measured rather than assumed, because whether it
  // overflows depends on the device, the text size somebody has chosen, and
  // one day on a translation.
  const readEdges = () => {
    const el = railRef.current
    if (!el) return
    setMore({
      left: el.scrollLeft > 2,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    })
  }

  useLayoutEffect(() => {
    readEdges()
    const el = railRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(readEdges)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Bring the chosen family to the middle, so its neighbours come with it.
  // Setting scrollLeft rather than calling scrollIntoView: that would also be
  // free to scroll the sheet vertically, and moving the form out from under a
  // thumb that just tapped something is worse than not scrolling at all.
  useEffect(() => {
    const el = railRef.current
    const active = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !active) return
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({
      left: Math.max(0, active.offsetLeft - (el.clientWidth - active.offsetWidth) / 2),
      behavior: smooth ? 'smooth' : 'auto',
    })
  }, [family])

  const group = NOTE_GROUPS.find((g) => g.id === family) ?? NOTE_GROUPS[0]
  const toggle = (note: string) =>
    onChange(selected.includes(note) ? selected.filter((n) => n !== note) : [...selected, note])

  const suggestions = matchNotes(typed, selected)
  const trimmed = typed.trim()
  // Offer to keep a word of their own only when it is genuinely not ours and
  // not already down. Otherwise the field would invite people to create a
  // second, colourless "Caramel" sitting beside the real one.
  const canAddOwn =
    trimmed.length > 0 &&
    !selected.some((n) => n.toLowerCase() === trimmed.toLowerCase()) &&
    !suggestions.some((n) => n.toLowerCase() === trimmed.toLowerCase())

  const add = (note: string) => {
    if (!selected.includes(note)) onChange([...selected, note])
    setTyped('')
    inputRef.current?.focus()
  }

  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between border-b border-hairline pb-2">
        <Label>Tasting notes</Label>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="press -my-1 py-1 text-[0.6875rem] font-medium text-accent"
          >
            Clear {selected.length}
          </button>
        )}
      </div>

      {/* The row makes room rather than being given it. Choosing a first note,
          or a fourth that wraps onto a second line, moves everything below by
          a chip's height — done in one frame that reads as the form jumping
          under the thumb that just tapped. The margin lives inside so it
          collapses with the row instead of holding a gap open when empty.

          Each chip is keyed on its own name, so only a newly chosen one is
          mounted and only a newly chosen one animates. The ones already there
          stay still, which is the whole point: the eye should be drawn to the
          arrival, not to the row redrawing itself. */}
      <SmoothHeight>
        <div className={`flex flex-wrap gap-1.5 ${selected.length > 0 ? 'pb-4' : ''}`}>
          {selected.map((note) => {
            const tint = noteTint(note)
            return (
              <button
                key={note}
                type="button"
                onClick={() => toggle(note)}
                aria-label={`Remove ${note}`}
                className="note-in press flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[0.8125rem] font-medium"
                style={{
                  borderColor: tint,
                  color: tint,
                  backgroundColor: `color-mix(in oklab, ${tint} 14%, var(--surface))`,
                }}
              >
                {note}
                <IconClose className="h-3 w-3" strokeWidth={2.5} />
              </button>
            )
          })}
        </div>
      </SmoothHeight>

      {/* The families. Horizontally scrollable rather than wrapped to two rows:
          a wrapping row changes height when the labels change, and a control
          that resizes itself under a thumb is a control that gets mis-tapped.
          The active one is underlined rather than filled — seven filled pills
          would compete with the coloured chips they are there to introduce. */}
      <div
        ref={railRef}
        onScroll={readEdges}
        style={{
          // The fade is the affordance. Only on a side that has something
          // beyond it, so a row that happens to fit is not left looking like
          // its ends have been rubbed out.
          maskImage: `linear-gradient(to right, ${more.left ? 'transparent 0, black 28px' : 'black 0'}, ${
            more.right ? 'black calc(100% - 28px), transparent 100%' : 'black 100%'
          })`,
        }}
        className="-mx-6 mb-3 overflow-x-auto px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex w-max gap-1">
          {NOTE_GROUPS.map((g) => {
            const on = g.id === family
            const count = g.notes.filter((n) => selected.includes(n.name)).length
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setFamily(g.id)}
                aria-pressed={on}
                className={`press-subtle relative shrink-0 whitespace-nowrap px-2.5 py-2 text-[0.8125rem] transition-colors ${
                  on ? 'font-medium text-ink' : 'text-faint'
                }`}
              >
                {g.short}
                {count > 0 && <span className="tnum ml-1 text-[0.6875rem] text-accent">{count}</span>}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full transition-opacity"
                  style={{ backgroundColor: 'var(--ink)', opacity: on ? 1 : 0 }}
                />
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {group.notes.map(({ name }) => {
          const tint = noteTint(name)
          const on = selected.includes(name)
          return (
            <button
              key={name}
              type="button"
              onClick={() => toggle(name)}
              aria-pressed={on}
              className="press rounded-full border px-3.5 py-1.5 text-[0.8125rem] font-medium transition-colors"
              style={{
                borderColor: on ? tint : `color-mix(in oklab, ${tint} 34%, var(--hairline))`,
                color: tint,
                backgroundColor: on
                  ? `color-mix(in oklab, ${tint} 16%, var(--surface))`
                  : 'var(--surface)',
              }}
            >
              {name}
            </button>
          )
        })}
      </div>

      {/* A word of your own becomes a note, not a sentence.

          "Anything else" underneath is prose about the brew — what went wrong,
          what to try next — and nothing reads it back but a human. A tasting
          note is a token: it tints, it lists on the History row, and it is the
          thing you would want to search on one day. Somebody who tastes
          bubblegum should be able to say bubblegum and have it behave like
          every other note, rather than have it buried in a paragraph. */}
      <div className="mt-4">
        <div className="relative">
          <input
            ref={inputRef}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              // Enter inside a form would submit it, and this form's submit
              // saves the brew. Adding a note must never be one keystroke away
              // from filing it.
              e.preventDefault()
              if (suggestions.length > 0) add(suggestions[0])
              else if (canAddOwn) add(trimmed)
            }}
            placeholder="Something else you tasted"
            aria-label="Add a tasting note"
            enterKeyHint="done"
            className="w-full rounded-sm border border-hairline bg-surface px-4 py-2.5 text-[0.9375rem] text-ink shadow-xs transition-shadow placeholder:text-faint focus:shadow-sm"
          />
        </div>

        {/* Same treatment: this row appears and vanishes as somebody types, and
            it sits directly above the Save button. */}
        <SmoothHeight>
          <div
            className={`flex flex-wrap gap-1.5 ${
              suggestions.length > 0 || canAddOwn ? 'pt-2' : ''
            }`}
          >
            {suggestions.map((note) => {
              const tint = noteTint(note)
              return (
                <button
                  key={note}
                  type="button"
                  onClick={() => add(note)}
                  className="note-in press rounded-full border px-3.5 py-1.5 text-[0.8125rem] font-medium"
                  style={{
                    borderColor: `color-mix(in oklab, ${tint} 34%, var(--hairline))`,
                    color: tint,
                    backgroundColor: 'var(--surface)',
                  }}
                >
                  {note}
                </button>
              )
            })}
            {canAddOwn && (
              <button
                type="button"
                onClick={() => add(trimmed)}
                className="note-in press flex items-center gap-1.5 rounded-full border border-dashed border-accent px-3.5 py-1.5 text-[0.8125rem] font-medium text-accent"
              >
                <IconCheck className="h-3 w-3" strokeWidth={3} />
                Add “{trimmed}”
              </button>
            )}
          </div>
        </SmoothHeight>
      </div>
    </div>
  )
}

/** Whether a note was typed by hand, for anywhere that wants to say so. */
export function isOwnNote(note: string): boolean {
  return !isKnownNote(note)
}
