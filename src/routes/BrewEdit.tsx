import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import {
  Button,
  Chip,
  ErrorNote,
  Field,
  Label,
  Loading,
  OptionalStepper,
  Spinner,
  Stepper,
  TextInput,
} from '../components/ui'
import { PhotoInput } from '../components/PhotoInput'
import { RatingField } from '../components/RatingSlider'
import { CoffeePicker } from '../components/CoffeePicker'
import { GRIND_ADVICE, type GrindAdvice } from '../lib/grindAdvice'
import { getBrew, listCoffees, updateBrew } from '../lib/db'
import { toast } from '../lib/toast'
import { deleteBagPhoto, signedPhotoUrl, uploadBrewPhoto } from '../lib/storage'
import { METHODS, isMethodId, methodLabel } from '../lib/methods'
import { NOTE_GROUPS, noteTint } from '../lib/tastingNotes'
import { formatDate } from '../lib/format'
import type { BrewWithBag, CoffeeWithBags } from '../lib/types'

/**
 * Editing a logged brew.
 *
 * Covers what is worth correcting after the fact — what came out, how it was
 * ground, which coffee it was, how it tasted. The elapsed time is left alone:
 * it is a measurement the app took, not a judgement to revise.
 */
export function BrewEdit() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [brew, setBrew] = useState<BrewWithBag | null>(null)
  const [coffees, setCoffees] = useState<CoffeeWithBags[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [doseG, setDoseG] = useState(0)
  const [yieldG, setYieldG] = useState<number | null>(null)
  const [tempC, setTempC] = useState<number | null>(null)
  const [grind, setGrind] = useState('')
  const [advice, setAdvice] = useState<GrindAdvice | null>(null)
  const [bagId, setBagId] = useState<string | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [freeNotes, setFreeNotes] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)


  useEffect(() => {
    if (!id) return
    let active = true
    Promise.all([getBrew(id), listCoffees()])
      .then(async ([row, coffeeRows]) => {
        if (!active) return
        setBrew(row)
        setCoffees(coffeeRows)
        setDoseG(row.dose_g ?? 0)
        setYieldG(row.yield_g)
        setTempC(row.water_temp_c)
        setGrind(row.grind_setting ?? '')
        setAdvice((row.grind_advice as GrindAdvice | null) ?? null)
        setBagId(row.bag_id)
        setNotes(row.tasting_notes)
        setFreeNotes(row.notes ?? '')
        setRating(row.rating)
        setPhotoUrl(await signedPhotoUrl(row.photo_path))
      })
      .catch((e: unknown) =>
        active && setError(e instanceof Error ? e.message : 'Could not load that brew.'),
      )
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [id])

  const def = brew && isMethodId(brew.method) ? METHODS[brew.method] : null

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!brew) return
    setSaving(true)
    setError(null)
    try {
      let photo_path = brew.photo_path
      if (photo) photo_path = await uploadBrewPhoto(photo)
      else if (removePhoto) photo_path = null

      await updateBrew(brew.id, {
        bag_id: bagId,
        dose_g: doseG || null,
        yield_g: yieldG,
        water_temp_c: tempC,
        grind_setting: grind.trim() || null,
        grind_advice: advice,
        rating,
        tasting_notes: notes,
        notes: freeNotes.trim() || null,
        photo_path,
      })

      // Only once the row points elsewhere is the old object safe to drop.
      if (brew.photo_path && brew.photo_path !== photo_path) {
        await deleteBagPhoto(brew.photo_path)
      }

      toast('Changes saved')
      navigate(`/history/${brew.id}`, { replace: true })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that brew.')
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <Screen title="Edit brew" back>
        <Loading />
      </Screen>
    )
  }

  if (!brew) {
    return (
      <Screen title="Edit brew" back>
        <ErrorNote>{error ?? 'That brew no longer exists.'}</ErrorNote>
      </Screen>
    )
  }

  return (
    <Screen
      title={methodLabel(brew.method)}
      subtitle={formatDate(brew.brewed_at)}
      back={`/history/${brew.id}`}
    >
      <form onSubmit={onSubmit} className="space-y-7">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Dose">
            <Stepper
              value={doseG}
              onChange={setDoseG}
              step={def?.doseStep ?? 0.5}
              min={0}
              max={200}
              suffix="g"
            />
          </Field>
          <Field label={def?.yieldLabel ?? 'Yield'}>
            <OptionalStepper
              value={yieldG}
              onChange={setYieldG}
              seed={doseG * (def?.defaultRatio ?? 2)}
              step={def?.yieldMode === 'weight' ? 0.5 : 5}
              min={0}
              max={2000}
              decimals={1}
              suffix="g"
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Water temp">
            <OptionalStepper
              value={tempC}
              onChange={setTempC}
              seed={def?.suggestedTempC ?? 93}
              step={1}
              min={60}
              max={100}
              suffix="°C"
            />
          </Field>
          <Field label="Grind setting">
            <TextInput
              value={grind}
              placeholder={def?.grindHint}
              onChange={(e) => setGrind(e.target.value)}
            />
          </Field>
        </div>

        <div>
          <span className="label">Next time</span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GRIND_ADVICE.map((option) => (
              <Chip
                key={option.id}
                size="sm"
                tone={option.id === 'perfect' ? 'good' : 'accent'}
                selected={advice === option.id}
                onClick={() => setAdvice(advice === option.id ? null : option.id)}
              >
                {option.label}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-3 border-b border-hairline pb-2">
            <Label>Coffee</Label>
          </div>
          <CoffeePicker coffees={coffees} bagId={bagId} onSelect={setBagId} />
        </div>

        <div>
          <div className="mb-3 border-b border-hairline pb-2">
            <Label>Tasting notes</Label>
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
                      tint={noteTint(note)}
                      selected={notes.includes(note)}
                      onClick={() =>
                        setNotes((prev) =>
                          prev.includes(note) ? prev.filter((n) => n !== note) : [...prev, note],
                        )
                      }
                    >
                      {note}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <Field label="Notes">
          <textarea
            rows={3}
            value={freeNotes}
            onChange={(e) => setFreeNotes(e.target.value)}
            className="w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs placeholder:text-faint"
          />
        </Field>

        <RatingField value={rating} onChange={setRating} />

        <div>
          <div className="mb-3 border-b border-hairline pb-2">
            <Label>Photo</Label>
          </div>
          <div className="mx-auto max-w-[150px]">
            <PhotoInput
              file={photo}
              existingUrl={removePhoto ? null : photoUrl}
              onPick={(picked) => {
                setPhoto(picked)
                setRemovePhoto(false)
              }}
              onClear={() => {
                setPhoto(null)
                setRemovePhoto(true)
              }}
            />
          </div>
        </div>

        {error && <ErrorNote>{error}</ErrorNote>}

        <Button type="submit" variant="primary" full disabled={saving} className="py-3.5">
          {saving ? <Spinner className="border-white/40 border-t-white" /> : 'Save changes'}
        </Button>
      </form>
    </Screen>
  )
}
