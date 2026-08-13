import { useEffect, useRef, useState } from 'react'
import { IconCamera, IconClose } from './Icons'

/**
 * Photo picker for a bag. `capture="environment"` makes a phone open the rear
 * camera directly; on desktop the same input falls back to a file dialog.
 *
 * Holds a File in memory and previews it via an object URL; the upload itself
 * happens on save so an abandoned form leaves nothing in storage.
 */
export function PhotoInput({
  file,
  existingUrl,
  onPick,
  onClear,
}: {
  file: File | null
  existingUrl?: string | null
  onPick: (file: File) => void
  onClear: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const shown = previewUrl ?? existingUrl ?? null

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) onPick(picked)
          // Reset so picking the same file twice still fires a change.
          e.target.value = ''
        }}
      />

      {shown ? (
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-sm border border-hairline bg-raised">
          <img src={shown} alt="Bag" className="h-full w-full object-cover" />
          <button
            type="button"
            aria-label="Remove photo"
            onClick={onClear}
            className="absolute right-2 top-2 rounded-full bg-black/55 p-1.5 text-white active:opacity-60"
          >
            <IconClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="absolute inset-x-0 bottom-0 bg-black/45 py-2 text-[0.8125rem] text-white active:opacity-70"
          >
            Replace photo
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-hairline bg-surface text-muted active:opacity-60"
        >
          <IconCamera className="h-7 w-7" />
          <span className="text-[0.8125rem]">Add a photo</span>
        </button>
      )}
    </div>
  )
}
