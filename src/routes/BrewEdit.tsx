import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { GrindInput } from '../components/GrindInput'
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
} from '../components/ui'
import { PhotoInput } from '../components/PhotoInput'
import { NotePicker } from '../components/NotePicker'
import { RatingField } from '../components/Rating'
import { CoffeePicker } from '../components/CoffeePicker'
import { GRIND_ADVICE, type GrindAdvice } from '../lib/grindAdvice'
import { getBrew, listCoffees, updateBrew } from '../lib/db'
import { toast } from '../lib/toast'
import { deleteBagPhoto, signedPhotoUrl, uploadBrewPhoto } from '../lib/storage'
import { METHODS, isMethodId, methodLabel } from '../lib/methods'
import { formatDate } from '../lib/format'
import type { BrewWithBag, CoffeeWithBags, Grinder } from '../lib/types'
import { useGrinders } from '../lib/grinders'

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
  const [grinderId, setGrinderId] = useState<string | null>(null)
  const grinders = useGrinders()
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
        setGrinderId(row.grinder_id)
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
        grinder_id: grinderId,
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
            <GrindInput
              grinder={grinders?.find((g) => g.id === grinderId) ?? null}
              value={grind}
              placeholder={def?.grindHint}
              onValue={setGrind}
            />
          </Field>
        </div>

        {/* Only with a choice to make. The brew's own grinder is offered even
            if it has since been removed, so opening an old brew never
            quietly moves it to another. */}
        {editableGrinders(grinders, grinderId).length > 1 && (
          <div>
            <span className="label">Ground on</span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {editableGrinders(grinders, grinderId).map((grinder) => (
                <Chip
                  choice
                  key={grinder.id}
                  selected={grinder.id === grinderId}
                  onClick={() => setGrinderId(grinder.id)}
                >
                  {grinder.name}
                </Chip>
              ))}
            </div>
          </div>
        )}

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

        <NotePicker selected={notes} onChange={setNotes} />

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
          <div>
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
          {saving ? <Spinner className="border-on-accent/40 border-t-on-accent" /> : 'Save changes'}
        </Button>
      </form>
    </Screen>
  )
}

/** The grinders a brew can be moved to: those in use, and its own. */
function editableGrinders(grinders: Grinder[] | null, own: string | null): Grinder[] {
  return (grinders ?? []).filter((grinder) => !grinder.retired_at || grinder.id === own)
}
