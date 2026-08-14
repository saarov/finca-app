import { useEffect, useState } from 'react'
import { Sheet } from '../components/Sheet'
import {
  Button,
  Chip,
  ErrorNote,
  Field,
  Label,
  OptionalStepper,
  Rating,
  Spinner,
  Stepper,
  TextInput,
} from '../components/ui'
import { IconBeans } from '../components/Icons'
import { PhotoInput } from '../components/PhotoInput'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { uploadBrewPhoto } from '../lib/storage'
import {
  BagFields,
  emptyBagDraft,
  persistBagDraft,
  type BagDraft,
} from '../components/BagFields'
import { useBrewSession } from '../lib/brewSession'
import { METHODS, iceSplit, targetWaterG } from '../lib/methods'
import { NOTE_GROUPS } from '../lib/tastingNotes'
import { createBrew, lastGrindForMethod, listBags } from '../lib/db'
import { formatElapsed, formatOffRoast, round } from '../lib/format'
import type { Bag } from '../lib/types'

/**
 * Everything that happens between stopping the timer and writing the row.
 *
 * The order below is the order the brief asked for: what came out, how hot,
 * how it was ground, which bag it came from, how it tasted, how good it was.
 */
export function BrewFinish({
  open,
  onClose,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const { setup, timer, clear } = useBrewSession()
  const def = METHODS[setup.method]
  const iced = setup.iced && def.supportsIce

  const [yieldG, setYieldG] = useState(0)
  const [tempC, setTempC] = useState<number | null>(setup.tempC)
  const [grind, setGrind] = useState(setup.grind)
  const [bags, setBags] = useState<Bag[] | null>(null)
  const [lastGrind, setLastGrind] = useState<string | null>(null)
  const [bagId, setBagId] = useState<string | null>(null)
  const [newBag, setNewBag] = useState<BagDraft | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [freeNotes, setFreeNotes] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const elapsedS = round(timer.elapsedMs / 1000, 1)

  // Seed from the recipe each time the sheet opens: the target is the best
  // first guess at what actually landed in the cup.
  useEffect(() => {
    if (!open) return
    // Seed with what was meant to go through the grounds, not the recipe
    // total: with ice in the vessel those are different numbers.
    setYieldG(iceSplit(targetWaterG(setup.doseG, setup.ratio), iced, setup.icePct).brewWaterG)
    setTempC(setup.tempC)
    setGrind(setup.grind)
    setError(null)
    lastGrindForMethod(setup.method).then(setLastGrind)
    listBags()
      .then((rows) => {
        setBags(rows)
        // Freshest roast first, so rows[0] is nearly always what is in the grinder.
        setBagId((prev) => prev ?? rows[0]?.id ?? null)
      })
      .catch(() => setBags([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const toggleNote = (note: string) =>
    setNotes((prev) => (prev.includes(note) ? prev.filter((n) => n !== note) : [...prev, note]))

  const canSave = !saving && (newBag === null || newBag.name.trim().length > 0)

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      let finalBagId = bagId
      if (newBag) {
        const created = await persistBagDraft(newBag)
        finalBagId = created.id
      }

      const photo_path = photo ? await uploadBrewPhoto(photo) : null

      await createBrew({
        bag_id: finalBagId,
        method: setup.method,
        dose_g: setup.doseG,
        yield_g: yieldG || null,
        water_temp_c: tempC,
        grind_setting: grind.trim() || null,
        grinder: null,
        target_time_s: setup.useTarget ? setup.targetS : null,
        actual_time_s: elapsedS,
        // Empty unless the brew was actually run staged, so the saved row is
        // an honest record of how it was made — and so repeating it comes
        // back in the same mode.
        stages: setup.useStages ? setup.stages : [],
        rating,
        tasting_notes: notes,
        notes: freeNotes.trim() || null,
        photo_path,
        is_iced: iced,
        ice_pct: iced ? setup.icePct : null,
        brewed_at: new Date().toISOString(),
      })

      // Reset the sheet's own state so the next brew starts clean.
      setNotes([])
      setFreeNotes('')
      setRating(null)
      setPhoto(null)
      setNewBag(null)
      clear()
      onSaved()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that brew.')
    } finally {
      setSaving(false)
    }
  }

  const overrun = setup.useTarget ? elapsedS - setup.targetS : null

  return (
    <Sheet
      open={open}
      title="Log this brew"
      onClose={onClose}
      dismissible={!saving}
      footer={
        <Button variant="primary" full disabled={!canSave} onClick={save} className="py-3.5">
          {saving ? <Spinner className="border-white/40 border-t-white" /> : 'Save brew'}
        </Button>
      }
    >
      <div className="space-y-7">
        <Summary
          method={def.label}
          elapsed={formatElapsed(timer.elapsedMs)}
          overrun={overrun}
          doseG={setup.doseG}
          yieldG={yieldG}
        />

        {iced && (
          <p className="-mb-2 rounded-sm border border-hairline bg-raised px-3 py-2 text-[0.8125rem] leading-relaxed text-muted">
            Iced at {Math.round(setup.icePct)}% — the figure below is the water poured over the
            grounds, not counting the ice.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label={def.yieldLabel}>
            <Stepper
              value={yieldG}
              onChange={setYieldG}
              step={def.yieldMode === 'weight' ? 0.5 : 5}
              min={0}
              max={2000}
              decimals={1}
              suffix="g"
            />
          </Field>
          <Field label="Water temp">
            <OptionalStepper
              value={tempC}
              onChange={setTempC}
              seed={def.suggestedTempC}
              step={1}
              min={60}
              max={100}
              suffix="°C"
            />
          </Field>
        </div>

        <Field label="Grind setting">
          <TextInput
            value={grind}
            placeholder={lastGrind ? `Last grind: ${lastGrind}` : def.grindHint}
            onChange={(e) => setGrind(e.target.value)}
          />
        </Field>

        <BagStep
          bags={bags}
          bagId={bagId}
          newBag={newBag}
          onSelect={(id) => {
            setBagId(id)
            setNewBag(null)
          }}
          onStartNew={() => {
            setNewBag(emptyBagDraft())
            setBagId(null)
          }}
          onCancelNew={() => setNewBag(null)}
          onPatchNew={(patch) => setNewBag((prev) => (prev ? { ...prev, ...patch } : prev))}
        />

        <NotesStep selected={notes} onToggle={toggleNote} />

        <Field label="Anything else">
          <textarea
            rows={2}
            value={freeNotes}
            onChange={(e) => setFreeNotes(e.target.value)}
            placeholder="Channelled a little; grind one finer next time."
            className="w-full resize-none rounded-sm border border-hairline bg-surface px-3 py-2.5 text-ink placeholder:text-faint"
          />
        </Field>

        <div>
          <div className="mb-3 border-b border-hairline pb-2">
            <Label>Overall</Label>
          </div>
          <Rating value={rating} onChange={setRating} size="lg" />
        </div>

        {/* Kept last and kept small: a nice thing to have, not the point. */}
        <div>
          <div className="mb-3 border-b border-hairline pb-2">
            <Label>Photo</Label>
          </div>
          <div className="mx-auto max-w-[150px]">
            <PhotoInput file={photo} onPick={setPhoto} onClear={() => setPhoto(null)} />
          </div>
        </div>

        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  )
}

/* -------------------------------------------------------------------------- */

function Summary({
  method,
  elapsed,
  overrun,
  doseG,
  yieldG,
}: {
  method: string
  elapsed: string
  overrun: number | null
  doseG: number
  yieldG: number
}) {
  const ratio = doseG > 0 && yieldG > 0 ? yieldG / doseG : null

  return (
    <div className="border-y border-hairline py-4 text-center">
      <div className="label">{method}</div>
      <div className="tnum mt-1.5 font-display text-[2.5rem] leading-none tracking-tight">
        {elapsed}
      </div>
      <div className="tnum mt-2 text-sm text-muted">
        {round(doseG, 1)} g in
        {ratio && ` · 1:${round(ratio, 1)}`}
        {overrun !== null && Math.abs(overrun) >= 0.1 && (
          <span className={overrun > 0 ? 'text-overrun' : ''}>
            {' '}
            · {overrun > 0 ? '+' : '−'}
            {Math.abs(overrun).toFixed(1)}s on target
          </span>
        )}
      </div>
    </div>
  )
}

function BagStep({
  bags,
  bagId,
  newBag,
  onSelect,
  onStartNew,
  onCancelNew,
  onPatchNew,
}: {
  bags: Bag[] | null
  bagId: string | null
  newBag: BagDraft | null
  onSelect: (id: string | null) => void
  onStartNew: () => void
  onCancelNew: () => void
  onPatchNew: (patch: Partial<BagDraft>) => void
}) {
  const options = bags ?? []
  const photos = usePhotoUrls(options.map((bag) => bag.photo_path))

  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between border-b border-hairline pb-2">
        <Label>Coffee</Label>
        {newBag ? (
          <button type="button" className="text-[0.8125rem] text-muted" onClick={onCancelNew}>
            Cancel
          </button>
        ) : (
          <button type="button" className="text-[0.8125rem] text-accent" onClick={onStartNew}>
            New bag
          </button>
        )}
      </div>

      {newBag ? (
        <BagFields draft={newBag} onChange={onPatchNew} compact />
      ) : bags === null ? (
        <div className="py-3 text-sm text-faint">Loading bags…</div>
      ) : options.length === 0 ? (
        <p className="py-2 text-sm text-muted">
          No coffees yet. Add one so this brew has somewhere to live.
        </p>
      ) : (
        <div className="space-y-2">
          {options.map((bag) => {
            const selected = bag.id === bagId
            const photo = photos.get(bag.photo_path ?? '') ?? null
            return (
              <button
                key={bag.id}
                type="button"
                onClick={() => onSelect(selected ? null : bag.id)}
                className={`flex w-full items-center gap-3 rounded-sm border p-2 text-left transition-colors ${
                  selected ? 'border-accent bg-accent-soft' : 'border-hairline bg-surface'
                }`}
              >
                <span className="h-11 w-11 shrink-0 overflow-hidden rounded-xs border border-hairline bg-raised">
                  {photo ? (
                    <img src={photo} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-faint">
                      <IconBeans className="h-5 w-5" />
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate text-[0.9375rem] ${
                      selected ? 'text-accent' : 'text-ink'
                    }`}
                  >
                    {bag.name}
                  </span>
                  <span className="block truncate text-[0.8125rem] text-faint">
                    {[bag.roaster, formatOffRoast(bag.roast_date)].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function NotesStep({
  selected,
  onToggle,
}: {
  selected: string[]
  onToggle: (note: string) => void
}) {
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between border-b border-hairline pb-2">
        <Label>Tasting notes</Label>
        {selected.length > 0 && (
          <span className="tnum text-[0.8125rem] text-faint">{selected.length} chosen</span>
        )}
      </div>

      <div className="space-y-4">
        {NOTE_GROUPS.map((group) => (
          <div key={group.id}>
            <div className="mb-2 text-[0.8125rem] text-faint">{group.label}</div>
            <div className="flex flex-wrap gap-1.5">
              {group.notes.map((note) => (
                <Chip
                  key={note}
                  size="sm"
                  selected={selected.includes(note)}
                  onClick={() => onToggle(note)}
                >
                  {note}
                </Chip>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
