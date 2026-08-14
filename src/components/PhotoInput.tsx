import { useEffect, useRef, useState } from 'react'
import { IconCamera, IconClose, IconLibrary } from './Icons'

/**
 * Photo picker for a bag, offering the camera and the photo library as
 * separate choices.
 *
 * Two inputs rather than one: `capture="environment"` opens the rear camera
 * directly, but it also *suppresses* the library option, so an input carrying
 * it can never reach existing photos. The second input omits it and reaches
 * the gallery. On desktop both fall back to a file dialog.
 *
 * The File is held in memory and previewed through an object URL; the upload
 * happens on save, so an abandoned form leaves nothing in storage.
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
  const cameraRef = useRef<HTMLInputElement>(null)
  const libraryRef = useRef<HTMLInputElement>(null)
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

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    if (picked) onPick(picked)
    // Reset so picking the same file twice still fires a change event.
    e.target.value = ''
  }

  return (
    <div>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onChange}
      />
      <input ref={libraryRef} type="file" accept="image/*" className="hidden" onChange={onChange} />

      {shown ? (
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-lg bg-raised shadow-sm">
          <img src={shown} alt="Bag" className="h-full w-full object-cover" />
          <button
            type="button"
            aria-label="Remove photo"
            onClick={onClear}
            className="absolute right-2 top-2 rounded-full bg-black/55 p-1.5 text-white active:opacity-60"
          >
            <IconClose className="h-4 w-4" />
          </button>
          <div className="absolute inset-x-0 bottom-0 flex divide-x divide-white/25 bg-black/45 text-[0.8125rem] text-white">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 py-2 active:opacity-70"
            >
              <IconCamera className="h-4 w-4" />
              Camera
            </button>
            <button
              type="button"
              onClick={() => libraryRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 py-2 active:opacity-70"
            >
              <IconLibrary className="h-4 w-4" />
              Library
            </button>
          </div>
        </div>
      ) : (
        <div className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-hairline bg-surface px-3">
          <div className="flex w-full max-w-[150px] flex-col gap-2">
            <button
              type="button"
              onClick={() => cameraRef.current?.click()}
              className="press flex items-center justify-center gap-2 rounded-full border border-hairline bg-ground py-2.5 text-[0.8125rem] font-medium text-muted shadow-xs"
            >
              <IconCamera className="h-[18px] w-[18px]" />
              Take photo
            </button>
            <button
              type="button"
              onClick={() => libraryRef.current?.click()}
              className="press flex items-center justify-center gap-2 rounded-full border border-hairline bg-ground py-2.5 text-[0.8125rem] font-medium text-muted shadow-xs"
            >
              <IconLibrary className="h-[18px] w-[18px]" />
              Choose from library
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
