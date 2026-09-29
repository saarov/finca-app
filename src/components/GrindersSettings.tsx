import { useEffect, useState } from 'react'
import { Button, Chip, ErrorNote, Field, TextInput } from './ui'
import { IconChevron, IconPlus } from './Icons'
import { createGrinder, listGrinders, saveProfile, updateGrinder } from '../lib/db'
import { activeGrinders, grinderFor, publishGrinders, useGrinders } from '../lib/grinders'
import { METHOD_LIST, type MethodId } from '../lib/methods'
import type { Grinder } from '../lib/types'

/**
 * The grinders section of Settings: the list, and adding, renaming, assigning
 * and removing.
 *
 * A method belongs to one grinder at most. Choosing espresso for the Niche
 * takes it off whichever grinder had it, rather than leaving two grinders
 * both claiming espresso and the Brew tab silently picking the older — the
 * chips always show exactly what the Brew tab will do.
 *
 * Removing retires rather than deletes, so brews ground on it still say so.
 *
 * Every change also sets `profiles.default_grinder` to the grinder pour-over
 * would use. Phones on a version from before grinders read that field, and
 * so does suggest-brew when a phone sends no grinder; keeping it in step
 * means they get a sensible grinder instead of a stale or empty one.
 */
export function GrindersSettings() {
  const grinders = useGrinders()
  const active = activeGrinders(grinders)
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Arrived from the Brew tab's reminder: straight to the section — the
  // whole of it, heading included, which Settings marks with the id — with
  // the new-grinder form already open when there is nothing to show yet.
  useEffect(() => {
    if (window.location.hash !== '#grinders') return
    document.getElementById('grinders')?.scrollIntoView({ block: 'start' })
    if (grinders !== null && activeGrinders(grinders).length === 0) setEditing('new')
  }, [grinders === null]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Writes, then re-reads the list for every screen, and keeps the profile field in step. */
  const run = async (write: () => Promise<unknown>) => {
    setError(null)
    try {
      await write()
      const fresh = await listGrinders()
      publishGrinders(fresh)
      await saveProfile({ default_grinder: grinderFor('pourover', fresh, null)?.name ?? null }).catch(() => {})
      return true
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that.')
      return false
    }
  }

  /** Gives `method` to `owner` (or to nobody), taking it off whoever had it. */
  const assign = (owner: Grinder | null, method: MethodId, on: boolean) =>
    run(async () => {
      for (const grinder of active) {
        const has = grinder.methods.includes(method)
        const should = on && grinder.id === owner?.id
        if (has === should) continue
        await updateGrinder(grinder.id, {
          methods: should ? [...grinder.methods, method] : grinder.methods.filter((m) => m !== method),
        })
      }
    })

  return (
    <div>
      <div className="space-y-2">
        {grinders === null && <p className="py-2 text-caption text-faint">Loading grinders…</p>}
        {grinders !== null && active.length === 0 && editing !== 'new' && (
          <p className="text-caption leading-relaxed text-muted">
            None yet. Add the grinder you use and a suggested recipe gives the grind as a setting on
            its scale, not just in words.
          </p>
        )}

        {active.map((grinder) => (
          <GrinderRow
            key={grinder.id}
            grinder={grinder}
            open={editing === grinder.id}
            onToggle={() => setEditing(editing === grinder.id ? null : grinder.id)}
            onRename={(name) =>
              run(() =>
                // A new name may be a different model, so what was looked up
                // about the old one goes with it.
                updateGrinder(grinder.id, { name, scale: null }),
              )
            }
            onMethod={(method, on) => assign(on ? grinder : null, method, on)}
            onRemove={async () => {
              if (await run(() => updateGrinder(grinder.id, { retired_at: new Date().toISOString(), methods: [] }))) {
                setEditing(null)
              }
            }}
          />
        ))}

        {editing === 'new' ? (
          <NewGrinder
            // Offered the methods nobody grinds for yet: a first grinder gets
            // all four, a second starts empty and is given what it is for.
            unclaimed={METHOD_LIST.map((m) => m.id).filter((id) => !active.some((g) => g.methods.includes(id)))}
            onCancel={() => setEditing(null)}
            onAdd={async (name, methods) => {
              if (
                await run(async () => {
                  // Methods it takes are taken off the others first.
                  for (const grinder of active) {
                    const kept = grinder.methods.filter((m) => !(methods as string[]).includes(m))
                    if (kept.length !== grinder.methods.length) await updateGrinder(grinder.id, { methods: kept })
                  }
                  await createGrinder({ name, methods })
                })
              ) {
                setEditing(null)
              }
            }}
          />
        ) : (
          grinders !== null && (
            <Button full onClick={() => setEditing('new')} className="text-small">
              <IconPlus className="h-4 w-4" />
              {active.length === 0 ? 'Add your grinder' : 'Add another grinder'}
            </Button>
          )
        )}
      </div>
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </div>
  )
}

/** One grinder: what it is for and how it is set, and its editor when open. */
function GrinderRow({
  grinder,
  open,
  onToggle,
  onRename,
  onMethod,
  onRemove,
}: {
  grinder: Grinder
  open: boolean
  onToggle: () => void
  onRename: (name: string) => Promise<boolean>
  onMethod: (method: MethodId, on: boolean) => Promise<boolean>
  onRemove: () => Promise<void>
}) {
  const [name, setName] = useState(grinder.name)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => setName(grinder.name), [grinder.name])
  useEffect(() => {
    if (!open) setConfirming(false)
  }, [open])

  const methods = METHOD_LIST.filter((m) => grinder.methods.includes(m.id)).map((m) => m.label)

  return (
    <div className="overflow-hidden rounded-lg bg-surface shadow-xs">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="press-subtle flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium text-ink">{grinder.name}</span>
          <span className="block truncate text-caption text-muted">
            {methods.length ? methods.join(', ') : 'Not set for a method'}
          </span>
          <span className="block truncate text-caption text-faint">{scaleLine(grinder)}</span>
        </span>
        <IconChevron
          className={`h-4 w-4 shrink-0 text-faint transition-transform duration-(--duration-quick) ${open ? '-rotate-90' : 'rotate-90'}`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div className="note-in space-y-4 border-t border-hairline px-4 pb-4 pt-3.5">
          <Field label="Name">
            <TextInput
              value={name}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => {
                const next = name.trim()
                if (next && next !== grinder.name) void onRename(next)
                else setName(grinder.name)
              }}
            />
          </Field>
          <div>
            <span className="label">Used for</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {METHOD_LIST.map((method) => {
                const on = grinder.methods.includes(method.id)
                return (
                  <Chip choice key={method.id} selected={on} onClick={() => void onMethod(method.id, !on)}>
                    {method.label}
                  </Chip>
                )
              })}
            </div>
            <p className="mt-2 text-caption leading-relaxed text-muted">
              The Brew tab grinds these on the {grinder.name}. A method can only have one grinder,
              so choosing it here takes it off another.
            </p>
          </div>
          {confirming ? (
            <div className="rounded-sm border border-danger/35 p-3.5">
              <p className="text-small leading-relaxed text-muted">
                Remove the {grinder.name}? Brews ground on it keep its name.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Button onClick={() => setConfirming(false)}>Keep it</Button>
                <Button variant="danger" onClick={() => void onRemove()}>
                  Remove
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="quiet" full onClick={() => setConfirming(true)} className="text-small">
              Remove this grinder
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** The inline form for a new grinder. */
function NewGrinder({
  unclaimed,
  onCancel,
  onAdd,
}: {
  unclaimed: MethodId[]
  onCancel: () => void
  onAdd: (name: string, methods: MethodId[]) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [methods, setMethods] = useState<MethodId[]>(unclaimed)
  const [saving, setSaving] = useState(false)
  const ready = name.trim().length > 0 && !saving

  return (
    <div className="note-in space-y-4 rounded-lg bg-surface p-4 shadow-xs">
      <Field label="Grinder">
        <TextInput
          value={name}
          placeholder="e.g. Niche Zero, Comandante C40…"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <div>
        <span className="label">Used for</span>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {METHOD_LIST.map((method) => {
            const on = methods.includes(method.id)
            return (
              <Chip
                choice
                key={method.id}
                selected={on}
                onClick={() => setMethods(on ? methods.filter((m) => m !== method.id) : [...methods, method.id])}
              >
                {method.label}
              </Chip>
            )
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!ready}
          onClick={async () => {
            setSaving(true)
            await onAdd(name.trim(), methods)
            setSaving(false)
          }}
        >
          Add
        </Button>
      </div>
    </div>
  )
}

/** What the lookup found, in a line: the reason to trust the settings it gives. */
function scaleLine(grinder: Grinder): string {
  const scale = grinder.scale
  if (!scale) return 'Looked up with your next suggested recipe'
  if (!scale.found) return 'Could not find how it is adjusted — grinds come in words'
  const kind = {
    clicks: 'Counted in clicks',
    numbered_dial: 'Numbered dial',
    rotation_dial: 'Turns of a numbered dial',
    stepless: 'Stepless',
    unknown: '',
  }[scale.mechanism]
  return scale.example ? `${kind}, written like ${scale.example}` : kind
}
