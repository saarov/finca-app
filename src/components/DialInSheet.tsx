import { useState } from 'react'
import { Sheet } from './Sheet'
import { Button } from './ui'
import { dialInFor, type DialInCase } from '../lib/dialIn'
import { METHODS, isMethodId, methodLabel } from '../lib/methods'
import type { GrindAdvice } from '../lib/grindAdvice'

/**
 * The Dial-In Assistant, in the two shapes the app needs.
 *
 * `DialInReference` is for the setup screen, where you are standing at the
 * grinder deciding on a number and have nothing to taste yet. It states the
 * rule and gets out of the way.
 *
 * `DialInAsk` is for the save screen, where you have just drunk the thing and
 * the useful question is the one you can actually answer — how did it taste?
 * It walks that back to a direction and sets the note for next time, so the
 * loop that already exists gets fed by someone who now knows why.
 *
 * Same knowledge, same visuals, two different moments. Splitting them was the
 * explicit call: a reference card on the save screen would make you translate
 * a taste into a direction yourself, and an interrogation at setup would ask
 * about a cup you have not brewed.
 */

/* -------------------------------------------------------------------------- */

/**
 * Coarse on the left, fine on the right, with this method's usual home marked.
 *
 * The ends are labelled with the symptom that sends you there rather than with
 * the direction itself. "Finer" on its own is a fact about the grinder; "for
 * sour, fast" is the fact you are holding when you come to look.
 */
function Spectrum({ method }: { method: string }) {
  const guide = dialInFor(method)
  const hint = isMethodId(method) ? METHODS[method].grindHint : null
  if (!guide) return null

  // Particles shrinking left to right. Purely illustrative — it is a picture
  // of what the words mean, so that "coarser" is not an abstraction the first
  // time someone reads it.
  const dots = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14
    return 8 - t * 5.5
  })

  return (
    <div className="rounded-lg bg-surface px-4 pb-3 pt-4 shadow-sm">
      <div className="flex items-end justify-between gap-2">
        {dots.map((size, i) => (
          <span
            key={i}
            className="shrink-0 rounded-full bg-muted/45"
            style={{ width: `${size}px`, height: `${size}px` }}
          />
        ))}
      </div>

      {/* The marker sits under the dots on its own track, so it can be placed
          as a percentage without disturbing their spacing.

          The tick and its label are placed separately, and the label shifts by
          its own position rather than always by half itself. Centring it on the
          mark works until the mark is near an end — French press sits at 8%, so
          a half-width shift hung "Coarse" off the left edge and left it out of
          line with the tick it belongs to. Sliding from left-aligned at 0 to
          right-aligned at 1 keeps the whole label on the card at every
          position. */}
      <div className="relative mt-2 h-5">
        <span
          className="absolute top-0 h-2 w-px -translate-x-1/2 bg-accent"
          style={{ left: `${guide.position * 100}%` }}
        />
        <span
          className="label absolute top-3 whitespace-nowrap text-accent"
          style={{
            left: `${guide.position * 100}%`,
            transform: `translateX(-${guide.position * 100}%)`,
          }}
        >
          {hint ?? methodLabel(method)}
        </span>
      </div>

      <div className="mt-3 flex items-start justify-between gap-4 border-t border-hairline pt-2.5">
        <span className="text-[0.75rem] leading-tight text-faint">
          <span className="label block text-muted">← Coarser</span>
          for bitter, slow
        </span>
        <span className="text-right text-[0.75rem] leading-tight text-faint">
          <span className="label block text-muted">Finer →</span>
          for sour, fast
        </span>
      </div>
    </div>
  )
}

/** The colour a direction carries everywhere in this app. */
function toneOf(advice: GrindAdvice) {
  return advice === 'perfect'
    ? { chip: 'bg-good-soft text-good', ring: 'border-good' }
    : { chip: 'bg-accent-soft text-accent', ring: 'border-accent' }
}

/** One symptom, its verdict, and the mechanism joining them. */
function CaseCard({ item }: { item: DialInCase }) {
  const tone = toneOf(item.advice)
  return (
    <div className="rounded-lg bg-surface p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[0.9375rem] font-medium leading-snug text-ink">{item.taste}</p>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[0.6875rem] font-medium ${tone.chip}`}>
          {label(item.advice)}
        </span>
      </div>
      {item.behaviour && <p className="mt-1 text-[0.8125rem] text-muted">{item.behaviour}</p>}
      <p className="mt-2 text-[0.8125rem] leading-relaxed text-faint">{item.because}</p>
    </div>
  )
}

function label(advice: GrindAdvice): string {
  return advice === 'finer' ? 'Finer' : advice === 'coarser' ? 'Coarser' : 'Hold'
}

/* -------------------------------------------------------------------------- */

/** Read-only: what the grind does and which way to move it. */
export function DialInReference({
  open,
  method,
  onClose,
}: {
  open: boolean
  method: string
  onClose: () => void
}) {
  const guide = dialInFor(method)
  if (!open || !guide) return null

  return (
    <Sheet open={open} title="Dial-in assistant" onClose={onClose}>
      <p className="mb-4 text-[0.875rem] leading-relaxed text-muted">
        Finer grounds hold the water longer and give up more; coarser grounds let it through and
        give up less. Everything below is that, applied to {methodLabel(method).toLowerCase()}.
      </p>

      <Spectrum method={method} />

      <div className="mt-4 space-y-2">
        {guide.cases.map((item) => (
          <CaseCard key={item.advice} item={item} />
        ))}
      </div>

      {guide.caveat && (
        <p className="mt-4 rounded-lg bg-accent-soft px-4 py-3 text-[0.8125rem] leading-relaxed text-accent">
          {guide.caveat}
        </p>
      )}

      <p className="mt-4 text-[0.8125rem] leading-relaxed text-faint">
        One step at a time, and only one thing per brew. Two changes at once and the next cup
        cannot tell you which of them worked.
      </p>
    </Sheet>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * Interactive: asks how it tasted, explains the verdict, then sets the note.
 *
 * The verdict is shown before it is applied rather than the tap doing both at
 * once. Being told "grind finer" teaches you nothing the second time; being
 * told why sour means finer is the thing you eventually stop needing to look
 * up, which is the point of the whole feature.
 */
export function DialInAsk({
  open,
  method,
  onClose,
  onPick,
}: {
  open: boolean
  method: string
  onClose: () => void
  onPick: (advice: GrindAdvice) => void
}) {
  const [picked, setPicked] = useState<DialInCase | null>(null)
  const guide = dialInFor(method)
  if (!open || !guide) return null

  const close = () => {
    setPicked(null)
    onClose()
  }

  return (
    <Sheet
      open={open}
      title={picked ? 'So, next time' : 'How did it taste?'}
      onClose={close}
      footer={
        picked ? (
          <div className="flex gap-2">
            <Button variant="quiet" onClick={() => setPicked(null)}>
              Back
            </Button>
            <Button
              variant="primary"
              full
              onClick={() => {
                onPick(picked.advice)
                close()
              }}
            >
              {picked.advice === 'perfect' ? 'Note it was spot on' : `Note: ${label(picked.advice).toLowerCase()}`}
            </Button>
          </div>
        ) : undefined
      }
    >
      {picked ? (
        <>
          <CaseCard item={picked} />
          <div className="mt-4">
            <Spectrum method={method} />
          </div>
          {guide.caveat && (
            <p className="mt-4 rounded-lg bg-accent-soft px-4 py-3 text-[0.8125rem] leading-relaxed text-accent">
              {guide.caveat}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="mb-4 text-[0.875rem] leading-relaxed text-muted">
            Pick whichever is closest. It sets the note this brew leaves for the next one.
          </p>
          <div className="space-y-2">
            {guide.cases.map((item) => (
              <button
                key={item.advice}
                type="button"
                onClick={() => setPicked(item)}
                className="press block w-full rounded-lg bg-surface p-4 text-left shadow-sm"
              >
                <p className="text-[0.9375rem] font-medium leading-snug text-ink">{item.taste}</p>
                {item.behaviour && (
                  <p className="mt-1 text-[0.8125rem] text-muted">{item.behaviour}</p>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </Sheet>
  )
}
