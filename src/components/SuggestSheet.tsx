import { useEffect, useId, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { Facts } from './SetupCard'
import { Button, Chip, ErrorNote, Field, Photo, Spinner, Switch } from './ui'
import { ThinkingStatus } from './ThinkingStatus'
import { ThinkingBeam, prefetchBeam } from './ThinkingBeam'
import { prefetchOrb } from './WorkingOrb'
import { IconCamera, IconCheck, IconChevron, IconLibrary, IconSearch, IconSuggest } from './Icons'
import { emptyCoffeeDraft, persistCoffeeDraft } from './CoffeeFields'
import { CoffeeThumb } from './CoffeePicker'
import { CoverArt } from './CoverArt'
import { useBrewSession } from '../lib/brewSession'
import {
  CUPS,
  SuggestError,
  offersCups,
  suggestBrew,
  willLookUpGrinder,
  type Cup,
  type Suggestion,
} from '../lib/brewSuggest'
import { setupFacts } from '../lib/recipes'
import { createBag, listCoffees, listGrinders } from '../lib/db'
import { activeGrinders, grinderFor, grindersKnown, publishGrinders, useGrinders } from '../lib/grinders'
import { Link } from 'react-router-dom'
import { METHODS, methodLabel } from '../lib/methods'
import { formatOffRoast, todayISODate } from '../lib/format'
import { toast } from '../lib/toast'
import { useAsync } from '../lib/useAsync'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { activeBags, newestBag, type CoffeeWithBags } from '../lib/types'

/**
 * The recipe suggester: a photo of the bag, a coffee already in Beans, a few
 * words, or words on top of either, and back comes a recipe for the method
 * already chosen on the tab.
 *
 * A coffee from Beans stands in for the photo, not beside it: it is the same
 * question — which coffee is this — answered from what was saved, and its
 * own saved photo goes along to be read for whatever was never typed in.
 *
 * Two steps in one sheet. First what to go on; then what Claude made of it,
 * said in a sentence or two with the figures under it, and nothing set on
 * the tab until "Use this recipe" — the same rule as the label reader, which
 * fills a form for checking rather than saving a coffee. A suggestion lands
 * on the tab the way a saved recipe does, whole, and every figure can still
 * be adjusted there.
 *
 * For a pour-over the first step also asks which cup is wanted: clarity,
 * sweetness or body, or none, which leaves it to what suits the coffee. It
 * is asked before anything is sent so that one recipe is designed, not three
 * to choose between. Going back from the recipe keeps the choice, so trying
 * another cup is a tap and Suggest again.
 *
 * A photo of a bag that is not on the shelf yet ends with an offer to add
 * it, photo and all, from what the label said. Whoever photographed the bag
 * to get a recipe would otherwise photograph it a second time to add it —
 * and a coffee added here is also the one the finish sheet starts on.
 */
export function SuggestSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setup, applyRecipe } = useBrewSession()
  const [file, setFile] = useState<File | null>(null)
  const [coffee, setCoffee] = useState<CoffeeWithBags | null>(null)
  // The list of coffees to choose from, shown in place of the form.
  const [picking, setPicking] = useState(false)
  const [text, setText] = useState('')
  const [cup, setCup] = useState<Cup | null>(null)
  const [iced, setIced] = useState(false)
  const [busy, setBusy] = useState(false)
  // Decided as the request goes, since that is when the kept answer is read.
  const [lookingUp, setLookingUp] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  // Both of the working state's animations load on demand; asking as the
  // sheet opens means they are here by the time anything is sent.
  useEffect(() => {
    prefetchOrb()
    prefetchBeam()
  }, [])
  const [added, setAdded] = useState<string | null>(null)
  // "Not this coffee" on a shelf match: the brew goes back to starting on
  // the newest bag, and a photographed bag can be added as the new one it is.
  const [unmatched, setUnmatched] = useState(false)
  // A bag being added holds the recipe back, so the brew is not set up
  // pointing at a coffee that is a moment from existing.
  const [adding, setAdding] = useState(false)

  // Fresh every time it opens. A suggestion is for this brew; last time's
  // photo waiting in the sheet would be for the last bag.
  useEffect(() => {
    if (!open) return
    setFile(null)
    setCoffee(null)
    setPicking(false)
    setText('')
    setCup(null)
    // Starts the way the tab is: someone already brewing iced is most likely
    // asking for an iced recipe.
    setIced(setup.iced)
    setError(null)
    setSuggestion(null)
    setAdded(null)
    setUnmatched(false)
  }, [open])

  // Only coffees with a bag still open: the same rule as the finish sheet,
  // since a recipe for a coffee that is all drunk would be saved to nothing.
  const { data: coffees } = useAsync(() => (open ? listCoffees() : Promise.resolve(null)), [open])
  const offered = (coffees ?? []).filter((shelf) => activeBags(shelf.bags ?? []).length > 0)
  const photos = usePhotoUrls(offered.map((shelf) => shelf.photo_path))
  // Which grinder the recipe is for, and whether the wait will begin with
  // looking it up (and so says so).
  const grinders = useGrinders()
  const grinder = grinderFor(setup.method, grinders, setup.grinderId)

  const method = methodLabel(setup.method)
  const ready = Boolean(file || coffee || text.trim())

  const suggest = async () => {
    if (!ready || busy) return
    // Decided before the wait begins, so its first line is already the
    // right one, from the grinders already read.
    const lookup = willLookUpGrinder(grinder)
    setLookingUp(lookup)
    setBusy(true)
    setError(null)
    try {
      setSuggestion(
        await suggestBrew({
          method: setup.method,
          file,
          coffee,
          text,
          cup,
          iced,
          grinder,
          grinderCount: activeGrinders(grinders).length,
        }),
      )
      setUnmatched(false)
      // A first suggestion on a grinder looked it up and kept what it found
      // on the grinder's row; re-read, so Settings and the next wait know.
      if (lookup) {
        listGrinders().then(publishGrinders).catch(() => {})
      }
    } catch (e: unknown) {
      setError(e instanceof SuggestError ? e.message : 'Could not reach Claude. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  const use = () => {
    if (!suggestion) return
    const matched = unmatched ? null : suggestion.shelfCoffee
    applyRecipe({
      ...suggestion.setup,
      coffeeId: added ?? matched?.id ?? null,
      // Designed for the grinder this brew was on, so it stays on it.
      grinderId: setup.grinderId,
      suggestedName: suggestion.name,
    })
    toast(`“${suggestion.name}” is set`)
    onClose()
  }

  return (
    <Sheet
      open={open}
      title={
        suggestion
          ? 'Suggested recipe'
          : picking
            ? 'Choose from your Beans'
            : `Suggest a ${method.toLowerCase()} recipe`
      }
      onClose={onClose}
      dismissible={!busy}
      footer={
        picking ? (
          <Button full onClick={() => setPicking(false)} className="py-3.5">
            Back
          </Button>
        ) : suggestion ? (
          <div className="flex gap-2">
            <Button variant="quiet" onClick={() => setSuggestion(null)} disabled={adding}>
              Back
            </Button>
            <Button variant="primary" full onClick={use} disabled={adding} className="py-3.5">
              Use this recipe
            </Button>
          </div>
        ) : (
          <Button
            variant="primary"
            full
            onClick={suggest}
            // Busy is not disabled: a dimmed button reads as "you cannot do
            // this", when what is true is "this is happening". It keeps its
            // colour, trades the spark for a spinner, and ignores taps.
            disabled={!ready}
            aria-busy={busy}
            className="py-3.5"
          >
            {busy ? (
              <>
                <Spinner className="border-on-accent/40 border-t-on-accent" />
                Suggesting
              </>
            ) : (
              <>
                <IconSuggest className="h-[18px] w-[18px]" strokeWidth={1.8} />
                Suggest a recipe
              </>
            )}
          </Button>
        )
      }
    >
      {suggestion ? (
        <Result
          suggestion={unmatched ? { ...suggestion, shelfCoffee: null } : suggestion}
          onUnmatch={() => setUnmatched(true)}
          method={method}
          file={file}
          added={added}
          onAdded={setAdded}
          onAdding={setAdding}
        />
      ) : picking ? (
        <BeansList
          coffees={offered}
          photos={photos}
          selected={coffee}
          onChoose={(chosen) => {
            setCoffee(chosen)
            setFile(null)
            setPicking(false)
          }}
        />
      ) : (
        <Compose
          file={file}
          onFile={setFile}
          coffee={coffee}
          coffees={offered}
          photos={photos}
          onPick={() => setPicking(true)}
          onClearCoffee={() => setCoffee(null)}
          text={text}
          onText={setText}
          cup={offersCups(setup.method) ? cup : undefined}
          onCup={setCup}
          iced={METHODS[setup.method].supportsIce ? iced : undefined}
          onIced={setIced}
          busy={busy}
          lookingUp={lookingUp}
          noGrinder={grinders !== null && grindersKnown() && grinder === null}
          error={error}
          onSubmit={suggest}
        />
      )}
    </Sheet>
  )
}

/* -------------------------------------------------------------------------- */

type PhotoUrls = ReturnType<typeof usePhotoUrls>

function Compose({
  file,
  onFile,
  coffee,
  coffees,
  photos,
  onPick,
  onClearCoffee,
  text,
  onText,
  cup,
  onCup,
  iced,
  onIced,
  busy,
  lookingUp,
  noGrinder,
  error,
  onSubmit,
}: {
  file: File | null
  onFile: (file: File | null) => void
  coffee: CoffeeWithBags | null
  /** The coffees that can be chosen: those with a bag still open. */
  coffees: CoffeeWithBags[]
  photos: PhotoUrls
  onPick: () => void
  onClearCoffee: () => void
  text: string
  onText: (text: string) => void
  /** The cup chosen, null for none; undefined when this method has no cups to choose from. */
  cup: Cup | null | undefined
  onCup: (cup: Cup | null) => void
  /** The Iced button; undefined when this method is never brewed over ice. */
  iced: boolean | undefined
  onIced: (iced: boolean) => void
  busy: boolean
  lookingUp: boolean
  /** No grinder set up: the grind can only come back in words. */
  noGrinder: boolean
  error: string | null
  onSubmit: () => void
}) {
  return (
    // Room above the first card for its glow: the sheet scrolls, and a
    // scroller clips whatever hangs past its top edge, which cut the beam's
    // halo off flat under the title.
    <div className="space-y-4 pt-4">
      {/* Offered only before a photo is taken, since the two are different
          answers to the same question; and only when there is something to
          offer, so a shelf with nothing open never shows a row that leads to
          an empty list. */}
      {!file && !coffee && coffees.length > 0 && (
        <FromBeans coffees={coffees} photos={photos} onPick={onPick} disabled={busy} />
      )}
      {coffee ? (
        <ChosenCoffee
          coffee={coffee}
          photo={photos.urls.get(coffee.photo_path ?? '') ?? null}
          settled={photos.settled}
          onChange={onPick}
          onClear={onClearCoffee}
          busy={busy}
        />
      ) : (
        <BagPhoto file={file} onFile={onFile} busy={busy} />
      )}

      <div className="flex items-center gap-3 text-caption text-faint">
        <span className="h-px flex-1 bg-hairline" />
        {file || coffee ? 'anything to add?' : 'or describe it'}
        <span className="h-px flex-1 bg-hairline" />
      </div>

      <Field label={file || coffee ? 'Notes' : 'Describe it'}>
        {/* The beam goes round whichever of the two it is working from: the
            photo when there is one, the words when there are only words.
            Round the box alone, not the label with it. */}
        <ThinkingBeam active={busy && !file && !coffee} radius={14} className="rounded-sm">
          <textarea
            rows={3}
            value={text}
            maxLength={600}
            readOnly={busy}
            onChange={(e) => onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSubmit()
            }}
            className={`block w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 shadow-xs placeholder:text-faint ${busy ? 'text-muted' : 'text-ink'}`}
            placeholder={
              file || coffee
                ? 'Optional — “make it iced”, “for a big mug”.'
                : 'A washed Ethiopian, light roast, floral. Or: something sweet and heavy.'
            }
          />
        </ThinkingBeam>
      </Field>

      {cup !== undefined && (
        <CupChoice cup={cup} onCup={onCup} iced={iced} onIced={onIced} busy={busy} />
      )}

      {/* The explanation and the status share one space, stacked, so the
          sheet stays the height it was when the one gives way to the other. */}
      <div className="grid">
        <p
          aria-hidden={busy}
          className={`[grid-area:1/1] text-caption leading-relaxed text-muted transition-opacity duration-(--duration-quick) ${busy ? 'opacity-0' : ''}`}
        >
          Claude designs it from this and your recent brews, and works the grind out from the
          settings you have used before. Nothing changes until you choose to use it.
        </p>
        {busy && (
          <div className="note-in [grid-area:1/1] self-center">
            <ThinkingStatus source={coffee ? 'coffee' : file ? 'photo' : 'text'} lookup={lookingUp} />
          </div>
        )}
      </div>

      {/* The quiet half of the grinder reminder: the Brew tab asks once,
          and this is where not having one shows. */}
      {noGrinder && !busy && (
        <p className="text-caption leading-relaxed text-muted">
          No grinder set, so the grind comes back in words.{' '}
          <Link to="/settings#grinders" className="font-medium text-accent">
            Add yours
          </Link>{' '}
          for a setting on its own scale.
        </p>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
    </div>
  )
}

/**
 * Which cup the recipe should go for, for whoever has a view.
 *
 * Three chips and none of them on: saying nothing is an answer too, and it is
 * the one the sheet gave before this was here, a recipe for what suits the
 * coffee. Tapping the chosen one again takes it back. Filled when on, like
 * the method pills, since at most one can be.
 *
 * What a cup means is said beside the heading, for the one chosen, where a
 * line under the chips would have made the sheet a row taller for something
 * read once. The chips hold still as it changes.
 */
function CupChoice({
  cup,
  onCup,
  iced,
  onIced,
  busy,
}: {
  cup: Cup | null
  onCup: (cup: Cup | null) => void
  iced: boolean | undefined
  onIced: (iced: boolean) => void
  busy: boolean
}) {
  const heading = useId()
  return (
    <div>
      <div role="group" aria-labelledby={heading}>
        <div className="flex items-baseline justify-between gap-3">
          <span id={heading} className="label">
            Which cup?
          </span>
          <span className="text-caption text-muted" aria-live="polite">
            {CUPS.find((known) => known.id === cup)?.hint ?? 'Up to Claude'}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CUPS.map((known) => (
            <Chip
              key={known.id}
              choice
              selected={known.id === cup}
              // Not while a request is out: the recipe coming back was asked
              // for with the cup as it stood, and the chips should still say so.
              onClick={() => !busy && onCup(known.id === cup ? null : known.id)}
            >
              {known.label}
            </Chip>
          ))}
        </div>
      </div>
      {/* Iced is not a fourth cup but something any of them can be, so it is
          a switch on a line of its own rather than a chip in their row. It
          was a chip there first, after a hairline, and at phone width it
          wrapped onto a line by itself with the hairline left hanging. The
          water's blue, the colour the app gives ice everywhere. */}
      {iced !== undefined && (
        <div className="mt-3.5 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-body text-ink">Iced</div>
            <div className="text-caption text-muted">Brewed hot, straight onto ice in the carafe</div>
          </div>
          <Switch checked={iced} onChange={onIced} label="Iced" tone="water" disabled={busy} />
        </div>
      )}
    </div>
  )
}

/**
 * The bag photo, in the label reader's card shape: a tile that becomes the
 * photo, two lines, two buttons, one height whatever it holds.
 */
function BagPhoto({
  file,
  onFile,
  busy,
}: {
  file: File | null
  onFile: (file: File | null) => void
  busy: boolean
}) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const libraryRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    if (picked) onFile(picked)
    e.target.value = ''
  }

  return (
    <ThinkingBeam active={busy && Boolean(file)} radius={20} className="rounded-lg">
      {/* Two inputs for the same reason as PhotoInput's: `capture` opens the
          camera but hides the library. */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={onChange}
      />
      <input ref={libraryRef} type="file" accept="image/*" className="hidden" onChange={onChange} />

      <div className="rounded-lg bg-surface p-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <span className="relative flex h-[72px] w-[58px] shrink-0 items-center justify-center overflow-hidden rounded-sm bg-accent-soft text-accent">
            {preview ? (
              <>
                <img src={preview} alt="The bag" className="h-full w-full object-cover" />
                {busy && (
                  <span
                    aria-hidden="true"
                    className="reading-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2"
                  />
                )}
              </>
            ) : (
              <IconCamera className="h-6 w-6" strokeWidth={1.7} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lead font-medium leading-snug text-ink">
              {file ? 'Bag photo added' : 'Photo of the bag'}
            </div>
            {/* The details have to be legible for a photo to be worth
                sending; saying so before the photo is taken saves a retake. */}
            <p className="line-clamp-2 min-h-[2lh] text-caption leading-snug text-muted">
              The name, origin and tasting notes need to be readable in it.
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {file ? (
            <>
              <Button
                type="button"
                disabled={busy}
                onClick={() => cameraRef.current?.click()}
                className="px-3 text-small"
              >
                <IconCamera className="h-4 w-4" />
                Retake
              </Button>
              <Button type="button" disabled={busy} onClick={() => onFile(null)} className="px-3 text-small">
                Remove
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="primary"
                disabled={busy}
                onClick={() => cameraRef.current?.click()}
                className="px-3 text-small"
              >
                <IconCamera className="h-4 w-4" />
                Take photo
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => libraryRef.current?.click()}
                className="px-3 text-small"
              >
                <IconLibrary className="h-4 w-4" />
                Library
              </Button>
            </>
          )}
        </div>
      </div>
    </ThinkingBeam>
  )
}

/**
 * The way into Beans: a row above the photo card, with the first few of the
 * coffees it leads to fanned at its start so it reads as "your coffees" at a
 * glance rather than as one more instruction.
 */
function FromBeans({
  coffees,
  photos,
  onPick,
  disabled,
}: {
  coffees: CoffeeWithBags[]
  photos: PhotoUrls
  onPick: () => void
  disabled: boolean
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={disabled}
      className="press flex w-full items-center gap-3 rounded-lg bg-surface px-4 py-3 text-left shadow-sm"
    >
      <span aria-hidden="true" className="flex shrink-0 -space-x-3">
        {coffees.slice(0, 3).map((shelf) => (
          <CoffeeThumb
            key={shelf.id}
            coffee={shelf}
            photo={photos.urls.get(shelf.photo_path ?? '') ?? null}
            settled={photos.settled}
            className="h-9 w-9 ring-2 ring-surface"
          />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body font-medium leading-snug text-ink">From your Beans</span>
        <span className="block truncate text-caption leading-snug text-muted">
          Pick a coffee you have saved
        </span>
      </span>
      <IconChevron className="h-4 w-4 shrink-0 text-faint" strokeWidth={2} />
    </button>
  )
}

/**
 * The coffee chosen from Beans, in the photo card's place and its shape — a
 * tile, two lines, two buttons — so choosing one leaves the sheet the height
 * it was.
 */
function ChosenCoffee({
  coffee,
  photo,
  settled,
  onChange,
  onClear,
  busy,
}: {
  coffee: CoffeeWithBags
  photo: string | null
  settled: boolean
  onChange: () => void
  onClear: () => void
  busy: boolean
}) {
  const bag = newestBag(coffee.bags ?? [])
  return (
    <ThinkingBeam active={busy} radius={20} className="rounded-lg">
      <div className="rounded-lg bg-surface p-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <span className="relative flex h-[72px] w-[58px] shrink-0 overflow-hidden rounded-sm bg-raised">
            {photo ? (
              <>
                <Photo src={photo} path={coffee.photo_path} eager className="h-full w-full object-cover" />
                {busy && (
                  <span
                    aria-hidden="true"
                    className="reading-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2"
                  />
                )}
              </>
            ) : coffee.photo_path && !settled ? null : (
              <CoverArt coffee={coffee} thumb />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-lead font-medium leading-snug text-ink">{coffee.name}</div>
            <p className="line-clamp-2 min-h-[2lh] text-caption leading-snug text-muted">
              {[coffee.roaster, formatOffRoast(bag?.roast_date)].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button type="button" disabled={busy} onClick={onChange} className="px-3 text-small">
            Change
          </Button>
          <Button type="button" disabled={busy} onClick={onClear} className="px-3 text-small">
            Clear
          </Button>
        </div>
      </div>
    </ThinkingBeam>
  )
}

/** Every coffee with a bag open, newest first, the way Beans lists them. */
function BeansList({
  coffees,
  photos,
  selected,
  onChoose,
}: {
  coffees: CoffeeWithBags[]
  photos: PhotoUrls
  selected: CoffeeWithBags | null
  onChoose: (coffee: CoffeeWithBags) => void
}) {
  return (
    <div className="note-in space-y-2 pt-2">
      {coffees.map((shelf) => {
        const isSelected = shelf.id === selected?.id
        return (
          <button
            key={shelf.id}
            type="button"
            onClick={() => onChoose(shelf)}
            aria-pressed={isSelected}
            className={`press flex w-full items-center gap-3 rounded-sm border p-2.5 text-left shadow-xs ${
              isSelected ? 'border-accent bg-accent-soft' : 'border-hairline bg-surface'
            }`}
          >
            <CoffeeThumb
              coffee={shelf}
              photo={photos.urls.get(shelf.photo_path ?? '') ?? null}
              settled={photos.settled}
            />
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-body ${isSelected ? 'text-accent' : 'text-ink'}`}>
                {shelf.name}
              </span>
              <span className="block truncate text-caption text-muted">
                {[shelf.roaster, formatOffRoast(newestBag(shelf.bags ?? [])?.roast_date)]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * What Claude found about the coffee online, when it found something and
 * used it. Ahead of the recipe, because it is part of why the recipe is
 * what it is, and read before the figures it explains.
 *
 * Named by the site, not "the roaster's site": the function asks for the
 * roaster's page first, but a shop's listing is allowed when there is none,
 * and the card should say which it was. The link opens the page itself, in
 * a new tab, so the sheet and the recipe in it stay where they are.
 */
function OnlineFind({ online }: { online: NonNullable<Suggestion['online']> }) {
  const site = online.source ? new URL(online.source).hostname.replace(/^www\./, '') : null
  return (
    <div className="flex gap-3 rounded-lg bg-surface p-4 shadow-xs" role="note" aria-label="Found online">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
        <IconSearch className="h-[18px] w-[18px]" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-body font-medium text-ink">{site ? `Found on ${site}` : 'Found online'}</div>
        <p className="mt-0.5 text-caption leading-relaxed text-muted">{online.summary}</p>
        {online.source && (
          <a
            href={online.source}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex min-h-11 items-center text-caption font-medium text-accent"
          >
            Read the page
          </a>
        )}
      </div>
    </div>
  )
}

function Result({
  suggestion,
  onUnmatch,
  method,
  file,
  added,
  onAdded,
  onAdding,
}: {
  suggestion: Suggestion
  onUnmatch: () => void
  method: string
  file: File | null
  added: string | null
  onAdded: (coffeeId: string) => void
  onAdding: (adding: boolean) => void
}) {
  return (
    <div className="note-in space-y-4">
      <div>
        <span className="label">
          {method}
          {/* Only when the function says it designed for it; see `Suggestion.cup`. */}
          {suggestion.cup && ` · for ${CUPS.find((known) => known.id === suggestion.cup)?.label.toLowerCase()}`}
          {/* From the recipe itself, so it says iced only when it is. */}
          {suggestion.setup.iced && ' · iced'}
        </span>
        <h3 className="mt-1 text-title font-semibold leading-tight text-ink">{suggestion.name}</h3>
        {suggestion.summary && (
          <p className="mt-2 text-body leading-relaxed text-muted">{suggestion.summary}</p>
        )}
      </div>

      {suggestion.online && <OnlineFind online={suggestion.online} />}

      <div className="rounded-lg bg-surface shadow-xs">
        <div className="p-4">
          <span className="label">The recipe</span>
          <Facts
            facts={setupFacts(suggestion.setup, true).filter(
              // Said once, in its own row below, when there is one.
              (fact) => !(fact.key === 'grind' && suggestion.setup.grind),
            )}
            className="mt-1.5 text-body"
          />
        </div>
        {/* The grind set apart from the other figures, with where it came
            from: it is the one number that means nothing without knowing
            which grinder and which brew it was worked out from. */}
        {suggestion.setup.grind && (
          <div className="border-t border-hairline px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="label">Grind</span>
              <span className="tnum text-body font-medium text-ink">
                {grindText(suggestion.setup.grind)}
              </span>
            </div>
            {suggestion.grindNote && (
              <p className="mt-1 text-caption leading-relaxed text-muted">{suggestion.grindNote}</p>
            )}
          </div>
        )}
      </div>

      {suggestion.shelfCoffee && suggestion.chosen ? (
        <div className="flex items-start gap-2 text-caption leading-relaxed text-muted">
          <IconCheck className="mt-[3px] h-3.5 w-3.5 shrink-0 text-good" strokeWidth={2.2} />
          <p className="min-w-0 flex-1">
            For <span className="text-ink">{suggestion.shelfCoffee.name}</span> from your Beans.
            The brew will be saved to it.
          </p>
        </div>
      ) : suggestion.shelfCoffee ? (
        <div className="flex items-start gap-2 text-caption leading-relaxed text-muted">
          <IconCheck className="mt-[3px] h-3.5 w-3.5 shrink-0 text-good" strokeWidth={2.2} />
          <p className="min-w-0 flex-1">
            Matched to <span className="text-ink">{suggestion.shelfCoffee.name}</span> in your
            Beans. The brew will be saved to that bag.{' '}
            <button
              type="button"
              onClick={onUnmatch}
              className="press whitespace-nowrap font-medium text-accent"
            >
              Not this coffee
            </button>
          </p>
        </div>
      ) : (
        file &&
        suggestion.label && (
          <AddToBeans
            file={file}
            suggestion={suggestion}
            added={added}
            onAdded={onAdded}
            onAdding={onAdding}
          />
        )
      )}
    </div>
  )
}

/** "24" is a setting on a grinder; alone in a row it needs saying so. */
function grindText(grind: string): string {
  return /^\d+(\.\d+)?$/.test(grind) ? `Setting ${grind}` : grind
}

/**
 * The offer to put a photographed bag on the shelf, with what would be saved
 * spelled out above the button. Saved as it stands rather than through the
 * form: the fields are on the card to be read first, and anything the label
 * got wrong is one edit away on the coffee's page.
 */
function AddToBeans({
  file,
  suggestion,
  added,
  onAdded,
  onAdding,
}: {
  file: File
  suggestion: Suggestion
  added: string | null
  onAdded: (coffeeId: string) => void
  onAdding: (adding: boolean) => void
}) {
  const label = suggestion.label!
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const details = [label.roaster, label.region, label.process, label.roast_level && `${label.roast_level} roast`]
    .filter(Boolean)
    .join(' · ')
  const today = todayISODate()
  const roastDate = label.roast_date && label.roast_date <= today ? label.roast_date : null

  const add = async () => {
    setSaving(true)
    onAdding(true)
    setError(null)
    try {
      const coffee = await persistCoffeeDraft({
        ...emptyCoffeeDraft(),
        name: label.name ?? '',
        roaster: label.roaster ?? '',
        region: label.region ?? '',
        process: label.process ?? '',
        variety: label.variety ?? '',
        roast_level: label.roast_level ?? '',
        notes: label.notes ?? '',
        photoFile: file,
      })
      // Today when the label gives no roast date, the same default as the
      // new-coffee form's: it is a bag bought about now.
      await createBag({ coffee_id: coffee.id, roast_date: roastDate ?? today })
      onAdded(coffee.id)
      toast(`Added ${coffee.name} to Beans`)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not add that coffee.')
    } finally {
      setSaving(false)
      onAdding(false)
    }
  }

  return (
    <div className="rounded-lg border border-hairline p-4">
      <span className="label">{added ? 'In your Beans' : 'Not in your Beans yet'}</span>
      <div className="mt-1.5 truncate text-body font-medium text-ink">{label.name}</div>
      {details && <p className="mt-0.5 truncate text-caption text-muted">{details}</p>}
      {label.notes && <p className="mt-0.5 truncate text-caption text-muted">{label.notes}</p>}
      {added ? (
        <p className="note-in mt-3 flex items-center gap-2 text-caption text-muted">
          <IconCheck className="h-3.5 w-3.5 shrink-0 text-good" strokeWidth={2.2} />
          Added with this photo. The brew will start out logged against it.
        </p>
      ) : (
        <>
          <Button full onClick={add} disabled={saving} className="mt-3 text-small">
            {saving ? <Spinner /> : 'Add to Beans, with this photo'}
          </Button>
          {error && (
            <div className="mt-3">
              <ErrorNote>{error}</ErrorNote>
            </div>
          )}
        </>
      )}
    </div>
  )
}
