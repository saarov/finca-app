import { Field, TextInput } from './ui'
import { PhotoInput } from './PhotoInput'
import { PROCESSES, ROAST_LEVELS } from '../lib/tastingNotes'
import { createBag, updateBag } from '../lib/db'
import { deleteBagPhoto, uploadBagPhoto } from '../lib/storage'
import { todayISODate } from '../lib/format'
import type { Bag } from '../lib/types'

/**
 * The bag form, shared by the Beans tab and the inline "new bag" step inside
 * the post-brew sheet, so a bag created either way has identical fields.
 */

export interface BagDraft {
  name: string
  roaster: string
  region: string
  process: string
  variety: string
  roast_level: string
  roast_date: string
  notes: string
  photoFile: File | null
  /** Path of a photo already in storage, when editing. */
  photoPath: string | null
  removePhoto: boolean
}

export function emptyBagDraft(): BagDraft {
  return {
    name: '',
    roaster: '',
    region: '',
    process: '',
    variety: '',
    roast_level: '',
    roast_date: todayISODate(),
    notes: '',
    photoFile: null,
    photoPath: null,
    removePhoto: false,
  }
}

export function draftFromBag(bag: Bag): BagDraft {
  return {
    name: bag.name,
    roaster: bag.roaster ?? '',
    region: bag.region ?? '',
    process: bag.process ?? '',
    variety: bag.variety ?? '',
    roast_level: bag.roast_level ?? '',
    roast_date: bag.roast_date ?? '',
    notes: bag.notes ?? '',
    photoFile: null,
    photoPath: bag.photo_path,
    removePhoto: false,
  }
}

/** Uploads the photo if one was picked, then writes the row. */
export async function persistBagDraft(draft: BagDraft, existing?: Bag): Promise<Bag> {
  let photo_path = draft.photoPath

  if (draft.photoFile) {
    photo_path = await uploadBagPhoto(draft.photoFile)
  } else if (draft.removePhoto) {
    photo_path = null
  }

  const fields = {
    name: draft.name.trim(),
    roaster: draft.roaster.trim() || null,
    region: draft.region.trim() || null,
    process: draft.process.trim() || null,
    variety: draft.variety.trim() || null,
    roast_level: draft.roast_level.trim() || null,
    roast_date: draft.roast_date || null,
    notes: draft.notes.trim() || null,
    photo_path,
  }

  const saved = existing ? await updateBag(existing.id, fields) : await createBag(fields)

  // Only once the row points somewhere else is the old object safe to drop.
  const replaced = existing?.photo_path && existing.photo_path !== photo_path
  if (replaced) await deleteBagPhoto(existing.photo_path)

  return saved
}

export function BagFields({
  draft,
  onChange,
  existingPhotoUrl,
  compact = false,
}: {
  draft: BagDraft
  onChange: (patch: Partial<BagDraft>) => void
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
          <TextInput
            value={draft.roaster}
            onChange={(e) => onChange({ roaster: e.target.value })}
          />
        </Field>
        <Field label="Region">
          <TextInput value={draft.region} onChange={(e) => onChange({ region: e.target.value })} />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Roast date">
          <TextInput
            type="date"
            value={draft.roast_date}
            max={todayISODate()}
            onChange={(e) => onChange({ roast_date: e.target.value })}
          />
        </Field>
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
      </div>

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
