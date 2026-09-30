import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { Button, ErrorNote, Label, Loading, Spinner } from '../components/ui'
import { getBrew } from '../lib/db'
import { signedPhotoUrl } from '../lib/storage'
import { useAsync } from '../lib/useAsync'
import { clearShareOffer } from '../lib/shareOffer'
import {
  renderShare,
  shareFilename,
  shareVariants,
  type ShareFormat,
  type ShareVariant,
} from '../lib/shareCard'

/**
 * Turning a saved brew into a picture.
 *
 * ## Two formats, because they are two different things
 *
 * A story is 9:16 and fills a phone; a card is 4:5 and is a post. They are not
 * two sizes of one design — the story gives the photograph two thirds of the
 * frame and sets the numbers on top of it, and the card is a page of paper with
 * the photograph behind it. Choosing between them is the first thing this
 * screen asks, and everything below follows from the answer.
 *
 * ## The thumbnails are drawn, not shrunk
 *
 * Each is the same drawing at a fifth of the size. Rendering four
 * full-resolution stories and letting the browser scale them down is four
 * two-megapixel canvases nobody looks at closely, on the device least able to
 * afford them.
 *
 * ## Everything is drawn on demand and then kept
 *
 * Both the thumbnails and the full-size picture are cached by variant id, so
 * switching back and forth costs nothing and the picture handed to the share
 * sheet is the one already on screen rather than a second render of it.
 */
export function BrewShare() {
  const { id } = useParams<{ id: string }>()
  const { data: brew, loading, error } = useAsync(() => getBrew(id!), [id])

  const [brewPhoto, setBrewPhoto] = useState<string | null>(null)
  const [bagPhoto, setBagPhoto] = useState<string | null>(null)
  const [photosReady, setPhotosReady] = useState(false)

  const [format, setFormat] = useState<ShareFormat>('story')
  /**
   * Which variant is chosen, kept per format rather than as one value.
   *
   * Looking at the card and coming back should return the story you were on.
   * A single value cannot do that — switching format makes the current choice
   * invalid, so it has to be replaced, and the old one is gone by the time you
   * switch back.
   */
  const [chosenBy, setChosenBy] = useState<Partial<Record<ShareFormat, string>>>({})
  const chosen = chosenBy[format] ?? null
  const setChosen = (id: string) => setChosenBy((prev) => ({ ...prev, [format]: id }))
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<string | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  /** Object URLs live as long as the screen; revoked together on the way out. */
  const urls = useRef<string[]>([])
  const blobs = useRef<Map<string, Blob>>(new Map())

  // Taking the offer answers it. Coming here from the History list rather than
  // from the save leaves nothing to clear, which is why this is unconditional
  // rather than guarded on there being an offer.
  useEffect(() => clearShareOffer(), [])

  useEffect(() => {
    return () => {
      for (const url of urls.current) URL.revokeObjectURL(url)
    }
  }, [])

  useEffect(() => {
    if (!brew) return
    let active = true
    Promise.all([signedPhotoUrl(brew.photo_path), signedPhotoUrl(brew.bag?.coffee?.photo_path)])
      .then(([b, c]) => {
        if (!active) return
        setBrewPhoto(b)
        setBagPhoto(c)
        setPhotosReady(true)
      })
      .catch(() => active && setPhotosReady(true))
    return () => {
      active = false
    }
  }, [brew])

  const variants = useMemo(
    () => shareVariants({ brewPhoto: !!brewPhoto, bagPhoto: !!bagPhoto }),
    [brewPhoto, bagPhoto],
  )
  const forFormat = useMemo(() => variants.filter((v) => v.format === format), [variants, format])

  // The first of this format, until something else is picked. The photo
  // variants arrive a beat after the screen does — the signed URLs have to come
  // back first — so this runs again when they do, and it must not overwrite a
  // choice already made in the meantime.
  useEffect(() => {
    if (forFormat.length === 0) return
    setChosenBy((prev) =>
      prev[format] && forFormat.some((v) => v.id === prev[format])
        ? prev
        : { ...prev, [format]: forFormat[0].id },
    )
  }, [forFormat, format])

  const photoFor = useCallback(
    (variant: ShareVariant) =>
      variant.ground === 'brew' ? brewPhoto : variant.ground === 'bag' ? bagPhoto : null,
    [brewPhoto, bagPhoto],
  )

  const keep = (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    urls.current.push(url)
    return url
  }

  // Thumbnails, once the photographs are known. Drawn one after another rather
  // than all at once: four canvases competing for the main thread is how a
  // screen that opens instantly comes to feel like one that does not.
  useEffect(() => {
    if (!brew || !photosReady) return
    let active = true
    ;(async () => {
      for (const variant of variants) {
        if (!active) return
        try {
          const blob = await renderShare(brew, variant, photoFor(variant), 0.2)
          if (!active) return
          setThumbs((prev) => (prev[variant.id] ? prev : { ...prev, [variant.id]: keep(blob) }))
        } catch {
          // A thumbnail that will not draw is not worth an error on screen;
          // the tile stays blank and the full-size render reports for itself.
        }
      }
    })()
    return () => {
      active = false
    }
  }, [brew, photosReady, variants, photoFor])

  // The picture itself.
  useEffect(() => {
    if (!brew || !photosReady || !chosen) return
    const variant = variants.find((v) => v.id === chosen)
    if (!variant) return

    const cached = blobs.current.get(variant.id)
    if (cached) {
      setPreview(URL.createObjectURL(cached))
      return
    }

    let active = true
    setDrawing(true)
    setFailure(null)
    renderShare(brew, variant, photoFor(variant), 1)
      .then((blob) => {
        if (!active) return
        blobs.current.set(variant.id, blob)
        setPreview(keep(blob))
        setDrawing(false)
      })
      .catch((e: unknown) => {
        if (!active) return
        setFailure(e instanceof Error ? e.message : 'Could not draw that picture.')
        setDrawing(false)
      })
    return () => {
      active = false
    }
  }, [brew, photosReady, chosen, variants, photoFor])

  if (loading) {
    return (
      <Screen title="Share" back>
        <Loading />
      </Screen>
    )
  }
  if (!brew) {
    return (
      <Screen title="Share" back>
        <ErrorNote>{error ?? 'That brew no longer exists.'}</ErrorNote>
      </Screen>
    )
  }

  const variant = variants.find((v) => v.id === chosen) ?? null
  const blob = variant ? blobs.current.get(variant.id) ?? null : null

  const send = async () => {
    if (!blob) return
    const file = new File([blob], shareFilename(brew), { type: 'image/png' })
    // `canShare` has to be asked about the actual file: a browser can have the
    // share API and still refuse attachments, and calling `share` on one of
    // those throws rather than falling back.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
      } catch {
        // A cancelled share sheet rejects exactly like a failed one, and
        // "Could not share" after somebody chose not to share is a lie.
      }
      return
    }
    download(file)
  }

  const download = (file: File) => {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    // Left to the next tick: revoking it synchronously beats the click.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  const canSend = !!blob && !drawing
  const sharesFiles = typeof navigator.canShare === 'function'

  return (
    <Screen title="Share" subtitle={brew.bag?.coffee?.name ?? undefined} back>
      {/* Story or card. A segmented control rather than two buttons, because
          these are two views of one thing and only one can be true. */}
      <div
        role="group"
        aria-label="Picture shape"
        className="flex gap-1 rounded-sm bg-raised p-1"
      >
        {(
          [
            ['story', 'Story', '9:16 · full screen'],
            ['card', 'Card', '4:5 · a post'],
          ] as const
        ).map(([value, label, hint]) => {
          const on = format === value
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => setFormat(value)}
              // Filled when chosen, like every other one-of-a-set choice in
              // the app (the method, the theme); it was a white thumb on a
              // grey track here, a third way of saying "selected".
              className={`press flex-1 rounded-xs py-2 transition-colors ${
                on ? 'bg-accent-fill text-on-accent shadow-sm' : 'text-muted'
              }`}
            >
              <span className="block text-small font-semibold">{label}</span>
              <span className={`block text-micro ${on ? 'text-on-accent' : 'text-muted'}`}>
                {hint}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-4">
        <Label>{forFormat.length === 1 ? 'One to choose from' : `${count(forFormat.length)} to choose from`}</Label>
      </div>

      {/* The tiles. A sticker previews on the ground it is *for* — the light
          one on a light chequer, the dark one on a dark one. Shown on the
          wrong ground a transparent picture looks like an empty tile, which is
          the one thing a picker may not do. */}
      <div className="-mx-6 mt-2 overflow-x-auto px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-2.5">
          {forFormat.map((v) => {
            const on = v.id === chosen
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={on}
                onClick={() => setChosen(v.id)}
                className="press w-[62px] shrink-0 text-left"
              >
                <span
                  className={`block overflow-hidden rounded-xs border-2 transition-colors ${
                    on ? 'border-accent' : 'border-transparent'
                  }`}
                >
                  <Chequer kind={v.preview}>
                    <span
                      className="block w-full"
                      style={{ aspectRatio: v.format === 'story' ? '9 / 16' : '4 / 5' }}
                    >
                      {thumbs[v.id] && (
                        <img src={thumbs[v.id]} alt="" className="block h-full w-full object-cover" />
                      )}
                    </span>
                  </Chequer>
                </span>
                <span
                  className={`mt-1.5 block text-center text-micro leading-tight ${
                    on ? 'font-semibold text-ink' : 'text-muted'
                  }`}
                >
                  {v.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* The picture, at the shape it will actually be — and capped in height
          rather than filled to the column, because a 9:16 picture drawn at the
          full width of a phone is taller than the phone, and a preview you
          have to scroll to see the bottom of is not a preview. The button
          under it has to be reachable in the same glance. */}
      <div className="mt-3.5 flex justify-center">
        <Chequer kind={variant?.transparent ? 'light' : 'none'} rounded fit>
          {preview && !drawing ? (
            <img
              src={preview}
              alt="The picture that will be shared"
              className="block max-w-full"
              style={{ maxHeight: PREVIEW_MAX }}
            />
          ) : (
            <div
              className="flex items-center justify-center"
              style={{ aspectRatio: format === 'story' ? '9 / 16' : '4 / 5', height: PREVIEW_MAX }}
            >
              <Spinner className="text-faint" />
            </div>
          )}
        </Chequer>
      </div>

      {failure && (
        <div className="mt-3">
          <ErrorNote>{failure}</ErrorNote>
        </div>
      )}

      <div className="mt-4">
        <Button variant="primary" full className="py-3.5" disabled={!canSend} onClick={send}>
          {sharesFiles ? 'Share…' : 'Save image'}
        </Button>
        <p className="mt-3 text-center text-caption text-muted">
          {sharesFiles
            ? 'Opens the share sheet — Instagram, Messages, or Save Image.'
            : 'Saves the picture to this device.'}
        </p>
      </div>
    </Screen>
  )
}

/**
 * How tall the picture is allowed to be on screen.
 *
 * A 9:16 story drawn at the full width of a phone is taller than the phone, so
 * without a cap the preview runs off the bottom and the button that sends it
 * sits below the fold. Capping the height and letting the width follow means
 * the whole picture and the one action are in the same glance, which is the
 * only arrangement in which a preview is doing its job.
 */
const PREVIEW_MAX = '36vh'

function count(n: number): string {
  return ['no', 'one', 'two', 'three', 'four', 'five'][n] ?? String(n)
}

/**
 * The chequer behind a picture with no background of its own.
 *
 * It is not decoration: a transparent PNG shown on a plain surface looks like
 * a picture with a white background, and somebody would post it expecting one.
 * Light and dark chequers because the two stickers are for opposite grounds
 * and each has to be previewed on the one it was drawn for.
 */
function Chequer({
  kind,
  rounded = false,
  fit = false,
  children,
}: {
  kind: 'light' | 'dark' | 'none'
  rounded?: boolean
  /** Hug the picture rather than the column, so the chequer is its shape. */
  fit?: boolean
  children: React.ReactNode
}) {
  const light = kind === 'light'
  const squares = light ? '#e6dfd3' : '#332d28'
  const ground = light ? '#fffdf9' : '#1d1a17'
  return (
    <span
      className={`block max-w-full overflow-hidden ${fit ? 'w-fit' : ''} ${
        rounded ? 'rounded-md shadow-sm' : ''
      }`}
      style={
        kind === 'none'
          ? { backgroundColor: 'var(--raised)' }
          : {
              backgroundColor: ground,
              backgroundImage: `linear-gradient(45deg, ${squares} 25%, transparent 25%, transparent 75%, ${squares} 75%), linear-gradient(45deg, ${squares} 25%, transparent 25%, transparent 75%, ${squares} 75%)`,
              backgroundSize: '18px 18px',
              backgroundPosition: '0 0, 9px 9px',
            }
      }
    >
      {children}
    </span>
  )
}
