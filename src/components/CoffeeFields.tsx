import { Field, TextInput } from './ui'
import { PhotoInput } from './PhotoInput'
import { PROCESSES, ROAST_LEVELS } from '../lib/tastingNotes'
import { createCoffee, updateCoffee } from '../lib/db'
import { deleteBagPhoto, uploadBagPhoto } from '../lib/storage'
import type { Coffee } from '../lib/types'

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
}: {
  draft: CoffeeDraft
  onChange: (patch: Partial<CoffeeDraft>) => void
  existingPhotoUrl?: string | null
  /** Hides the less-used fields, for the inline version inside the brew sheet. */
  compact?: boolean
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
