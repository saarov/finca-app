import { useEffect, useRef, useState } from 'react'
import { IconCamera, IconClose, IconLibrary } from './Icons'

/**
 * Photo picker, offering the camera and the photo library as separate choices.
 *
 * Two inputs rather than one: `capture="environment"` opens the rear camera
 * directly, but it also *suppresses* the library option, so an input carrying
 * it can never reach existing photos. The second input omits it and reaches
 * the gallery. On desktop both fall back to a file dialog.
 *
 * The File is held in memory and previewed through an object URL; the upload
 * happens on save, so an abandoned form leaves nothing in storage.
 *
 * The empty state is deliberately short rather than the photo's own 4:5. A box
 * the size of the picture that isn't there yet reads as something missing; a
 * band reads as somewhere to put one.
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

  const openCamera = () => cameraRef.current?.click()
  const openLibrary = () => libraryRef.current?.click()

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
        <div className="overflow-hidden rounded-lg bg-surface shadow-sm">
          <div className="relative aspect-[4/5] w-full bg-raised">
            <img src={shown} alt="Selected photo" className="h-full w-full object-cover" />
            {/* Light rather than the usual black scrim: the app is bone and
                paper everywhere else, and a black disc on top of a photo is
                the one thing here that looked borrowed from another app. */}
            <button
              type="button"
              aria-label="Remove photo"
              onClick={onClear}
              // The ring is what keeps it findable on a pale photo, where the
              // disc alone is nearly the same colour as what is behind it.
              className="press absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-ink shadow-sm ring-1 ring-black/10 backdrop-blur-md"
            >
              <IconClose className="h-4 w-4" />
            </button>
          </div>

          {/* Actions sit under the picture, not over it. Nothing is hidden and
              the photo is the only thing in its own frame. */}
          <div className="flex divide-x divide-hairline border-t border-hairline">
            <PhotoAction icon={<IconCamera className="h-4 w-4" />} label="Camera" onClick={openCamera} />
            <PhotoAction icon={<IconLibrary className="h-4 w-4" />} label="Library" onClick={openLibrary} />
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-hairline bg-surface shadow-xs">
          <div className="flex flex-col items-center gap-1 px-4 pb-4 pt-7">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
              <IconCamera className="h-5 w-5" />
            </span>
            <span className="mt-2 text-[0.9375rem] text-ink">Add a photo</span>
            <span className="text-[0.8125rem] text-faint">Optional</span>
          </div>
          <div className="flex divide-x divide-hairline border-t border-hairline">
            <PhotoAction icon={<IconCamera className="h-4 w-4" />} label="Camera" onClick={openCamera} />
            <PhotoAction icon={<IconLibrary className="h-4 w-4" />} label="Library" onClick={openLibrary} />
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * One half of the action strip. Labels are single words on purpose — the old
 * "Choose from library" wrapped to two lines and left the pair ragged.
 */
function PhotoAction({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press-subtle flex flex-1 items-center justify-center gap-2 py-3 text-[0.875rem] font-medium text-muted"
    >
      {icon}
      {label}
    </button>
  )
}
