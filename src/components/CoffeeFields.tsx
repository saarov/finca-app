import { useEffect, useState } from 'react'
import { ErrorNote, Field, TextInput } from './ui'
import { IconSearch } from './Icons'
import { PhotoInput } from './PhotoInput'
import { PROCESSES, ROAST_LEVELS } from '../lib/tastingNotes'
import { createCoffee, updateCoffee } from '../lib/db'
import { deleteBagPhoto, uploadBagPhoto } from '../lib/storage'
import type { Coffee } from '../lib/types'
import { LabelScanError, scanBagLabel, type LabelFields } from '../lib/labelScan'
import { useOnline } from '../lib/connection'
import { todayISODate } from '../lib/format'

/**
 * The coffee form — what the beans are, entered once.
 *
 * No roast date here: that belongs to a bag, one of which is created
 * alongside the coffee the first time and added on its own thereafter.
 *
 * Shared by the Beans tab and the inline "new coffee" step inside the
 * post-brew sheet, so a coffee added either way has identical fields.
 */

export interface CoffeeDraft {
  name: string
  roaster: string
  region: string
  process: string
  variety: string
  roast_level: string
  notes: string
  photoFile: File | null
  /** Path of a photo already in storage, when editing. */
  photoPath: string | null
  removePhoto: boolean
}

export function emptyCoffeeDraft(): CoffeeDraft {
  return {
    name: '',
    roaster: '',
    region: '',
    process: '',
    variety: '',
    roast_level: '',
    notes: '',
    photoFile: null,
    photoPath: null,
    removePhoto: false,
  }
}

export function draftFromCoffee(coffee: Coffee): CoffeeDraft {
  return {
    name: coffee.name,
    roaster: coffee.roaster ?? '',
    region: coffee.region ?? '',
    process: coffee.process ?? '',
    variety: coffee.variety ?? '',
    roast_level: coffee.roast_level ?? '',
    notes: coffee.notes ?? '',
    photoFile: null,
    photoPath: coffee.photo_path,
    removePhoto: false,
  }
}

export function coffeeFields(draft: CoffeeDraft, photo_path: string | null) {
  return {
    name: draft.name.trim(),
    roaster: draft.roaster.trim() || null,
    region: draft.region.trim() || null,
    process: draft.process.trim() || null,
    variety: draft.variety.trim() || null,
    roast_level: draft.roast_level.trim() || null,
    notes: draft.notes.trim() || null,
    photo_path,
  }
}

/** Uploads the photo if one was picked, then writes the row. */
export async function persistCoffeeDraft(
  draft: CoffeeDraft,
  existing?: Coffee,
): Promise<Coffee> {
  let photo_path = draft.photoPath

  if (draft.photoFile) photo_path = await uploadBagPhoto(draft.photoFile)
  else if (draft.removePhoto) photo_path = null

  const fields = coffeeFields(draft, photo_path)
  const saved = existing ? await updateCoffee(existing.id, fields) : await createCoffee(fields)

  // Only once the row points somewhere else is the old object safe to drop.
  if (existing?.photo_path && existing.photo_path !== photo_path) {
    await deleteBagPhoto(existing.photo_path)
  }

  return saved
}

export function CoffeeFields({
  draft,
  onChange,
  existingPhotoUrl,
  compact = false,
  roastDate,
  onRoastDate,
}: {
  draft: CoffeeDraft
  onChange: (patch: Partial<CoffeeDraft>) => void
  existingPhotoUrl?: string | null
  /** Hides the less-used fields, for the inline version inside the brew sheet. */
  compact?: boolean
  /**
   * The first bag's roast date, which lives beside this form rather than in
   * it. Passed so the label reader can fill it in too; left out when editing,
   * where there is no new bag to date.
   */
  roastDate?: string
  onRoastDate?: (date: string) => void
}) {
  return (
    <div className="space-y-4">
      <div className={compact ? 'mx-auto max-w-[180px]' : 'mx-auto max-w-[260px]'}>
        <PhotoInput
          file={draft.photoFile}
          existingUrl={draft.removePhoto ? null : existingPhotoUrl}
          onPick={(photoFile) => onChange({ photoFile, removePhoto: false })}
          onClear={() => onChange({ photoFile: null, removePhoto: true })}
        />
      </div>

      {draft.photoFile && (
        <LabelReader
          file={draft.photoFile}
          draft={draft}
          compact={compact}
          roastDate={roastDate}
          onChange={onChange}
          onRoastDate={onRoastDate}
        />
      )}

      <Field label="Coffee">
        <TextInput
          required
          value={draft.name}
          placeholder="Ethiopia Guji"
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Roaster">
          <TextInput value={draft.roaster} onChange={(e) => onChange({ roaster: e.target.value })} />
        </Field>
        <Field label="Region">
          <TextInput value={draft.region} onChange={(e) => onChange({ region: e.target.value })} />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Process">
          <select
            value={draft.process}
            onChange={(e) => onChange({ process: e.target.value })}
            className="w-full min-w-0 rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs"
          >
            <option value="">Not set</option>
            {PROCESSES.map((process) => (
              <option key={process} value={process}>
                {process}
              </option>
            ))}
          </select>
        </Field>
        {/* Three fixed levels, no free text: keeping the vocabulary closed is
            what will let beans be sorted and compared by roast later. */}
        <Field label="Roast level">
          <select
            value={draft.roast_level}
            onChange={(e) => onChange({ roast_level: e.target.value })}
            className="w-full min-w-0 rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs"
          >
            <option value="">Not set</option>
            {ROAST_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {!compact && (
        <>
          <Field label="Variety" hint="Optional — Heirloom, Gesha, Bourbon.">
            <TextInput
              value={draft.variety}
              onChange={(e) => onChange({ variety: e.target.value })}
            />
          </Field>

          <Field label="Notes">
            <textarea
              rows={3}
              value={draft.notes}
              onChange={(e) => onChange({ notes: e.target.value })}
              className="w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs placeholder:text-faint"
              placeholder="What the roaster says it tastes like, where it came from."
            />
          </Field>
        </>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * "Read the label": the bag's photo, sent off to have its label read into the
 * fields below.
 *
 * A button rather than something that runs by itself when a photo is picked.
 * Every scan costs a little on the owner's API account, a photo is often of
 * the beans in a cup rather than the label, and fields changing on their own
 * a few seconds after picking a picture would be a surprise mid-typing.
 *
 * Only for a photo picked just now, where the File is still in hand — not for
 * one already stored against a coffee being edited — and only with a
 * connection, since there is nothing it can do without one.
 *
 * It fills empty fields only. Anything already typed is the person's, and
 * the reader is a guess; where the two disagree the person wins. The one
 * exception is the roast date, which starts out as today by default rather
 * than empty, so today counts as unset. In the compact form (inside the brew
 * sheet) the hidden fields are left alone, so nothing is filled in where it
 * cannot be seen and checked.
 */
function LabelReader({
  file,
  draft,
  compact,
  roastDate,
  onChange,
  onRoastDate,
}: {
  file: File
  draft: CoffeeDraft
  compact: boolean
  roastDate?: string
  onChange: (patch: Partial<CoffeeDraft>) => void
  onRoastDate?: (date: string) => void
}) {
  const online = useOnline()
  const [state, setState] = useState<
    { kind: 'idle' } | { kind: 'reading' } | { kind: 'done'; filled: number } | { kind: 'error'; message: string }
  >({ kind: 'idle' })

  // A different photo is a fresh chance to read.
  useEffect(() => setState({ kind: 'idle' }), [file])

  const read = async () => {
    setState({ kind: 'reading' })
    try {
      const fields = await scanBagLabel(file)
      const patch: Partial<CoffeeDraft> = {}
      const keys: (keyof LabelFields & keyof CoffeeDraft)[] = compact
        ? ['name', 'roaster', 'region', 'process', 'roast_level']
        : ['name', 'roaster', 'region', 'process', 'roast_level', 'variety', 'notes']
      for (const key of keys) {
        const value = fields[key]
        if (value && !String(draft[key]).trim()) patch[key] = value
      }
      let filled = Object.keys(patch).length
      if (Object.keys(patch).length) onChange(patch)

      if (
        fields.roast_date &&
        onRoastDate &&
        (!roastDate || roastDate === todayISODate()) &&
        fields.roast_date <= todayISODate()
      ) {
        onRoastDate(fields.roast_date)
        filled += 1
      }
      setState({ kind: 'done', filled })
    } catch (e: unknown) {
      setState({
        kind: 'error',
        message:
          e instanceof LabelScanError ? e.message : 'Could not read the label just now. Fill it in by hand, or try again in a moment.',
      })
    }
  }

  if (state.kind === 'done') {
    return (
      <p role="status" className="text-center text-caption leading-relaxed text-muted">
        {state.filled === 0
          ? 'Nothing new on the label for the empty fields.'
          : `Filled in ${state.filled === 1 ? 'one field' : `${state.filled} fields`} from the label. Check them before saving.`}
      </p>
    )
  }

  if (!online && state.kind !== 'reading') return null

  return (
    <div className="space-y-3">
      <div className="flex justify-center">
        <button
          type="button"
          onClick={read}
          disabled={state.kind === 'reading'}
          className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-hairline bg-surface px-4 text-caption font-medium text-accent shadow-xs disabled:text-muted"
        >
          <IconSearch className="h-4 w-4" strokeWidth={1.8} />
          {state.kind === 'reading' ? 'Reading the label…' : 'Read the label'}
        </button>
      </div>
      {state.kind === 'error' && <ErrorNote>{state.message}</ErrorNote>}
    </div>
  )
}
