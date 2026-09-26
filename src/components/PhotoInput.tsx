import { useEffect, useRef, useState } from 'react'
import { IconCamera, IconLibrary } from './Icons'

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
 * Full width, in both states, and never taller than it has to be. It used to
 * sit in a 150px column in the middle of the sheet, which is a width nothing
 * in it was built for: "Camera" and "Library" ran into their own icons, the
 * remove button was a third of the picture, and the strip under the photo
 * slid out of sight behind the Save button.
 *
 * Empty, it is one row — a prompt and a hint — over the two ways to add one.
 * A box the size of the picture that is not there yet reads as something
 * missing; a band reads as somewhere to put one.
 *
 * Chosen, the photo is a thumbnail with the actions beside it rather than a
 * full-size preview with the actions under it. This is the last thing on a
 * form, a nice thing to have and not the point: a 4:5 picture at full width
 * would make it the tallest thing in the sheet. The brew's own page is where
 * the photo is shown large.
 */
export interface PhotoCopy {
  emptyTitle: string
  emptyHint: string
  addedHint: string
  existingHint: string
}

const BREW_COPY: PhotoCopy = {
  emptyTitle: 'Add a photo',
  emptyHint: 'Optional — the cup, the bed, the view.',
  addedHint: 'Saved with the brew.',
  existingHint: 'Kept with this brew.',
}

export function PhotoInput({
  file,
  existingUrl,
  onPick,
  onClear,
  copy = BREW_COPY,
  scanning = false,
}: {
  file: File | null
  existingUrl?: string | null
  onPick: (file: File) => void
  onClear: () => void
  /**
   * The words, which depend on what the photo is of. A brew's photo is "the
   * cup, the bed, the view"; a coffee's is the bag, and the bag's photo is
   * also how the label reader is found, so it says so before there is one.
   */
  copy?: PhotoCopy
  /** The label reader is reading this photo: it wears the scan. */
  scanning?: boolean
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
        <div className="flex gap-4 rounded-lg bg-surface p-3 shadow-xs">
          <div className="relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-sm bg-raised">
            <img src={shown} alt="Selected photo" className="h-full w-full object-cover" />
            {scanning && <ScanOverlay />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
            <div>
              <div className="text-body font-medium text-ink">
                {previewUrl ? 'Photo added' : 'Photo'}
              </div>
              <div className="mt-0.5 text-caption leading-snug text-muted">
                {previewUrl ? copy.addedHint : copy.existingHint}
              </div>
            </div>
            {/* Replace from either source, or take it away. Icons for the two
                sources, which the empty state has already named; a word for
                the one that removes, so it cannot be mistaken for them. */}
            <div className="flex items-center gap-2">
              <IconAction label="Take a new photo" onClick={openCamera}>
                <IconCamera className="h-[18px] w-[18px]" />
              </IconAction>
              <IconAction label="Choose a different photo" onClick={openLibrary}>
                <IconLibrary className="h-[18px] w-[18px]" />
              </IconAction>
              <button
                type="button"
                onClick={onClear}
                className="press ml-auto flex min-h-11 items-center px-2 text-caption font-medium text-danger"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg bg-surface shadow-xs">
          <div className="flex items-center gap-3.5 px-4 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
              <IconCamera className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-body font-medium text-ink">{copy.emptyTitle}</span>
              <span className="block text-caption text-muted">{copy.emptyHint}</span>
            </span>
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
      className="press-subtle flex min-h-11 flex-1 items-center justify-center gap-2 py-3 text-small font-medium text-muted"
    >
      {icon}
      {label}
    </button>
  )
}

/** A round, outlined icon button: replacing the photo from one source. */
function IconAction({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="press flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-surface text-muted"
    >
      {children}
    </button>
  )
}

/**
 * The photo being read: the picture dims a little, a viewfinder's corners
 * close in on it, and a band of light passes down and back up the label for
 * as long as the reading takes.
 *
 * Drawn over the thumbnail rather than as a spinner beside it, because what
 * is being waited on is something happening *to this picture* — the scan
 * says what the wait is for, where a spinner only says there is one. It
 * loops rather than filling a bar: there is no progress to report, and a bar
 * that stalls at 90% while the answer is on its way is worse than none.
 *
 * Decoration only (aria-hidden); the button under it says "Reading the
 * label" in words, and with Reduce Motion the beam simply is not there.
 */
function ScanOverlay() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="scan-dim absolute inset-0 bg-black/25" />
      <div className="scan-beam absolute inset-x-0 top-0 h-2/5" />
      {(['left-1.5 top-1.5 border-l-2 border-t-2 rounded-tl-[5px]', 'right-1.5 top-1.5 border-r-2 border-t-2 rounded-tr-[5px]', 'left-1.5 bottom-1.5 border-l-2 border-b-2 rounded-bl-[5px]', 'right-1.5 bottom-1.5 border-r-2 border-b-2 rounded-br-[5px]'] as const).map((corner) => (
        <span key={corner} className={`scan-corner absolute h-3.5 w-3.5 border-white/90 ${corner}`} />
      ))}
    </div>
  )
}
