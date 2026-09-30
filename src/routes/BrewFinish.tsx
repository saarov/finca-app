import { useEffect, useState } from 'react'
import { Sheet } from '../components/Sheet'
import { GrindInput } from '../components/GrindInput'
import {
  Button,
  Chip,
  Collapse,
  DurationStepper,
  ErrorNote,
  Field,
  OptionalStepper,
  SectionHeading,
  Spinner,
  Stepper,
  TextInput,
} from '../components/ui'
import { IconChevron, IconHistory } from '../components/Icons'
import { NotePicker } from '../components/NotePicker'
import { RatingField } from '../components/Rating'
import { PhotoInput } from '../components/PhotoInput'
import { uploadBrewPhoto } from '../lib/storage'
import {
  CoffeeFields,
  coffeeFields,
  emptyCoffeeDraft,
  persistCoffeeDraft,
  type CoffeeDraft,
} from '../components/CoffeeFields'
import { CoffeePicker } from '../components/CoffeePicker'
import { useBrewSession } from '../lib/brewSession'
import { METHODS, iceSplit, stripStageTimes, targetWaterG } from '../lib/methods'
import { createBag, createBrew, lastGrindForMethod, listCoffees, type LastGrind } from '../lib/db'
import { activeGrinders, grinderFor, useGrinders } from '../lib/grinders'
import { enqueue, isNetworkError, newBrewId } from '../lib/queue'
import { markFresh } from '../lib/freshBrew'
import { toast } from '../lib/toast'
import { offerShare } from '../lib/shareOffer'
import { compressImage } from '../lib/storage'
import { GRIND_ADVICE, adviceShort, type GrindAdvice } from '../lib/grindAdvice'
import { DialInAsk } from '../components/DialInSheet'
import { clampRoastDate, formatElapsed, formatOffTarget, round, todayISODate } from '../lib/format'
import { newestBag, type CoffeeWithBags } from '../lib/types'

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
  const [coffees, setCoffees] = useState<CoffeeWithBags[] | null>(null)
  const [lastGrind, setLastGrind] = useState<LastGrind | null>(null)
  const [bagId, setBagId] = useState<string | null>(null)
  const [newCoffee, setNewCoffee] = useState<CoffeeDraft | null>(null)
  const [newRoastDate, setNewRoastDate] = useState(todayISODate)
  const [dateGlow, setDateGlow] = useState(0)
  // A fresh bag of a coffee already on the list — a second purchase of the
  // same beans, which until now could only be recorded from the Beans tab.
  const [newBag, setNewBag] = useState<{ coffeeId: string; roastDate: string } | null>(null)
  const [notes, setNotes] = useState<string[]>([])
  const [freeNotes, setFreeNotes] = useState('')
  const [rating, setRating] = useState<number | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)
  const [advice, setAdvice] = useState<GrindAdvice | null>(null)
  const [dialIn, setDialIn] = useState(false)
  // Null means "whatever the timer said". Kept as an override rather than a
  // seeded copy so the card still follows the timer until the moment the user
  // disagrees with it, and so backing out is a return to the reading rather
  // than a second guess at it.
  const [timeOverride, setTimeOverride] = useState<number | null>(null)
  // Fixed for the life of the sheet so a queued brew and its queued bag agree.
  const [newCoffeeId] = useState(newBrewId)
  const [newBagId] = useState(newBrewId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const timedS = round(timer.elapsedMs / 1000, 1)
  const elapsedS = timeOverride ?? timedS

  // Seed from the recipe each time the sheet opens: the target is the best
  // first guess at what actually landed in the cup.
  useEffect(() => {
    if (!open) return
    // Seed with what was meant to go through the grounds, not the recipe
    // total: with ice in the vessel those are different numbers.
    setYieldG(iceSplit(targetWaterG(setup.doseG, setup.ratio), iced, setup.icePct).brewWaterG)
    setTempC(setup.tempC)
    setGrind(setup.grind)
    setTimeOverride(null)
    setNewBag(null)
    setError(null)
    listCoffees()
      .then((rows) => {
        setCoffees(rows)
        // Default to the freshest bag of the coffee a suggested recipe was
        // made for, if there was one; otherwise of the most recently added
        // coffee, which is nearly always what is in the grinder.
        const suggested = rows.find((row) => row.id === setup.coffeeId)
        setBagId(
          (prev) =>
            prev ??
            (suggested && newestBag(suggested.bags)?.id) ??
            newestBag(rows[0]?.bags ?? [])?.id ??
            null,
        )
      })
      .catch(() => setCoffees([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Which grinder this brew was ground on: the one the Brew tab showed. The
  // grind is a setting on its scale, so "last time" is looked up on it too —
  // once the grinders are known, which may be a moment after the sheet opens.
  const grinders = useGrinders()
  const grinder = grinderFor(setup.method, grinders, setup.grinderId)
  const grinderId = grinder?.id ?? null
  const namedGrinder = activeGrinders(grinders).length > 1 ? grinder?.name : undefined
  useEffect(() => {
    if (!open || grinders === null) return
    lastGrindForMethod(setup.method, grinderId).then(setLastGrind)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grinderId, grinders === null])

  const canSave = !saving && (newCoffee === null || newCoffee.name.trim().length > 0)

  const save = async () => {
    setSaving(true)
    setError(null)

    // Generated here rather than by the database, so that a save which is
    // queued and replayed later cannot land twice.
    const brewId = newBrewId()
    const row = {
      id: brewId,
      method: setup.method,
      dose_g: setup.doseG,
      yield_g: yieldG || null,
      water_temp_c: tempC,
      grind_setting: grind.trim() || null,
      grind_advice: advice,
      grinder: null,
      grinder_id: grinderId,
      target_time_s: setup.useTarget ? setup.targetS : null,
      actual_time_s: elapsedS,
      // Empty unless the brew was actually run staged, so the saved row is
      // an honest record of how it was made — and so repeating it comes
      // back in the same mode. Run by the scale alone, the plan is saved
      // without the clock it never counted against.
      stages: setup.useStages
        ? setup.timedStages
          ? setup.stages
          : stripStageTimes(setup.stages)
        : [],
      rating,
      tasting_notes: notes,
      notes: freeNotes.trim() || null,
      photo_path: null as string | null,
      is_iced: iced,
      ice_pct: iced ? setup.icePct : null,
      brewed_at: new Date().toISOString(),
    }

    const finish = () => {
      setNotes([])
      setFreeNotes('')
      setRating(null)
      setPhoto(null)
      setAdvice(null)
      setTimeOverride(null)
      setNewBag(null)
      setNewCoffee(null)
      clear()
      // History greets it with a wash when it next opens. Queued saves too:
      // the row is in the list either way, from the read cache or the queue.
      markFresh(brewId)
      onSaved()
    }

    try {
      let finalBagId = bagId
      if (newCoffee) {
        const coffee = await persistCoffeeDraft(newCoffee)
        const bag = await createBag({ coffee_id: coffee.id, roast_date: newRoastDate || null })
        finalBagId = bag.id
      } else if (newBag) {
        const bag = await createBag({
          coffee_id: newBag.coffeeId,
          roast_date: newBag.roastDate || null,
        })
        finalBagId = bag.id
      }

      const photo_path = photo ? await uploadBrewPhoto(photo) : null
      await createBrew({ ...row, bag_id: finalBagId, photo_path })
      toast('Brew saved')
      // Only on this path. A queued brew has no row on the server yet, so a
      // share screen opened against it would read as a brew that does not
      // exist — offline the app says the one true thing it can, which is that
      // the brew is safe.
      offerShare(brewId)
      finish()
    } catch (e: unknown) {
      if (!isNetworkError(e)) {
        setError(e instanceof Error ? e.message : 'Could not save that brew.')
        setSaving(false)
        return
      }

      // The connection failed, not the data. Hold it locally rather than
      // making four minutes of work disappear.
      try {
        await enqueue({
          id: brewId,
          brew: { ...row, bag_id: newCoffee || newBag ? newBagId : bagId },
          coffee: newCoffee ? { id: newCoffeeId, ...coffeeFields(newCoffee, null) } : undefined,
          bag: newCoffee
            ? { id: newBagId, coffee_id: newCoffeeId, roast_date: newRoastDate || null }
            : newBag
              ? { id: newBagId, coffee_id: newBag.coffeeId, roast_date: newBag.roastDate || null }
              : undefined,
          // Compress now: the queue should hold what would have been sent,
          // not a 4MB original waiting to be processed on some later run.
          coffeePhoto: newCoffee?.photoFile ? await compressImage(newCoffee.photoFile) : undefined,
          brewPhoto: photo ? await compressImage(photo) : undefined,
        })
        toast('Saved on this device')
        finish()
      } catch {
        setError('No connection, and this device would not let the brew be held locally.')
        setSaving(false)
      }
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
          {saving ? <Spinner className="border-on-accent/40 border-t-on-accent" /> : 'Save brew'}
        </Button>
      }
    >
      {/* Sections sit 40px apart and the fields inside one sit close. The
          sheet used to space everything 28px from everything else, so the
          temperature was as far from the water beside it as the coffee was
          from the grind — a long list with nothing grouped, where the eye had
          to read every label to find out where one question ended. */}
      <div className="space-y-10">
        <div>
          <Summary
            method={def.label}
            elapsed={formatElapsed(elapsedS * 1000)}
            overrun={overrun}
            doseG={setup.doseG}
            yieldG={yieldG}
          />
          <TimeFix
            seconds={elapsedS}
            timedS={timedS}
            onChange={setTimeOverride}
            onReset={() => setTimeOverride(null)}
          />
        </div>

        {/* What went into the cup: the water, and the grind. One group, so
            the fields in it are fields rather than sections, and carry field
            labels rather than the ruled headings below. */}
        <div className="space-y-5">
          <div>
            {/* Grouped with the fields it qualifies rather than floated above
                them on a negative margin, which crowded the labels. */}
            {iced && (
              <p className="mb-3 rounded-lg bg-raised px-4 py-3 text-caption leading-relaxed text-muted">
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
          </div>

          <div>
            {/* Sits with the field it is about. At the top of the sheet it was
                a note about grind hovering over the water figures, which read
                as belonging to them. */}
            {lastGrind?.advice && (
              <p
                className={`mb-3 rounded-lg px-4 py-3 text-caption leading-relaxed ${
                  lastGrind.advice === 'perfect'
                    ? 'bg-good-soft text-good'
                    : 'bg-accent-soft text-accent'
                }`}
              >
                Last time: {adviceShort(lastGrind.advice)} from {lastGrind.setting}.
              </p>
            )}

            {/* The grinder named beside the field only when there is a choice
                of them: with one, it could only be that one. */}
            <Field label="Grind setting" trailing={namedGrinder}>
              <GrindInput
                grinder={grinder}
                value={grind}
                placeholder={lastGrind ? `Last grind: ${lastGrind.setting}` : def.grindHint}
                onValue={setGrind}
              />
            </Field>

            {/* Optional, and left blank by default: most brews have nothing to
                say here, and a forced choice would make the note meaningless. */}
            <div className="mt-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="label">Next time</span>
                {/* The chips ask which way to move the grinder, which is a
                    question you can only answer if you already know the rule.
                    This is the way in for anyone who does not: it asks what the
                    cup tasted like instead, and picks the chip from the answer. */}
                <button
                  type="button"
                  onClick={() => setDialIn(true)}
                  className="press -my-1 py-1 text-micro font-medium text-accent"
                >
                  Dial-in assistant
                </button>
              </div>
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

              <DialInAsk
                open={dialIn}
                method={setup.method}
                onClose={() => setDialIn(false)}
                onPick={setAdvice}
              />
            </div>
          </div>
        </div>

        <div>
          <SectionHeading
            action={
              newCoffee ? (
                <button
                  type="button"
                  className="press -my-1 py-1 text-caption font-medium text-muted"
                  onClick={() => setNewCoffee(null)}
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  className="press -my-1 py-1 text-caption font-medium text-accent"
                  onClick={() => {
                    setNewCoffee(emptyCoffeeDraft())
                    setNewBag(null)
                    setBagId(null)
                  }}
                >
                  New coffee
                </button>
              )
            }
          >
            Coffee
          </SectionHeading>

          {newCoffee ? (
            <div className="space-y-4">
              <CoffeeFields
                draft={newCoffee}
                compact
                onChange={(patch) => setNewCoffee((prev) => (prev ? { ...prev, ...patch } : prev))}
                roastDate={newRoastDate}
                onRoastDate={(date, fromLabel) => {
                  setNewRoastDate(clampRoastDate(date))
                  if (fromLabel) setDateGlow((n) => n + 1)
                }}
              />
              <Field label="Roast date">
                <TextInput
                  // Remounted with a glow when the label reader fills it, like the
                  // fields above it.
                  key={dateGlow}
                  className={dateGlow ? 'field-fill' : ''}
                  type="date"
                  value={newRoastDate}
                  max={todayISODate()}
                  onChange={(e) => setNewRoastDate(clampRoastDate(e.target.value))}
                />
              </Field>
            </div>
          ) : (
            <CoffeePicker
              coffees={coffees}
              bagId={bagId}
              onSelect={setBagId}
              newBag={newBag}
              onNewBag={setNewBag}
              hideFinished
            />
          )}
        </div>

        <NotePicker selected={notes} onChange={setNotes} />

        {/* Straight after the notes: how it tasted, then how good it was, the
            order the brief asked for. The free note used to sit between the
            two, splitting a judgement from the words it was a judgement of. */}
        <RatingField value={rating} onChange={setRating} />

        <div>
          <SectionHeading>Anything else</SectionHeading>
          <textarea
            rows={2}
            aria-label="Anything else"
            value={freeNotes}
            onChange={(e) => setFreeNotes(e.target.value)}
            placeholder="Channelled a little; grind one finer next time."
            className="w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs placeholder:text-faint"
          />
        </div>

        {/* Kept last and kept small: a nice thing to have, not the point. */}
        <div>
          <SectionHeading>Photo</SectionHeading>
          <PhotoInput file={photo} onPick={setPhoto} onClear={() => setPhoto(null)} />
        </div>

        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * A way out of a timer that was left running.
 *
 * By the time this sheet is open the brew is over, so the figure on the card
 * is a record rather than a reading — and a record that is wrong should be
 * correctable before it is written down for good. Nothing later in the app
 * can edit it.
 *
 * Folded away by default. Almost every brew is timed correctly, and a field
 * asking for a number the user just watched being counted would read as the
 * app doubting its own timer.
 */
function TimeFix({
  seconds,
  timedS,
  onChange,
  onReset,
}: {
  seconds: number
  /** What the timer itself read, for the way back. */
  timedS: number
  onChange: (seconds: number) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const corrected = seconds !== timedS

  return (
    <div className="mt-2">
      {/* Built on the chip: a hairline pill on the surface is what everything
          else pressable in the app looks like, and plain coloured text sitting
          under a card reads as a caption on it rather than as a control.

          The label does not change when the panel opens. A button that turns
          into "Done" the moment it is pressed leaves nothing on screen saying
          what the field below it is for; the chevron carries the open state
          instead. */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`press mx-auto flex items-center gap-2 rounded-full border py-1.5 pl-3 pr-2.5 text-caption font-medium transition-colors ${
          corrected
            ? 'border-accent bg-accent-soft text-accent'
            : 'border-hairline bg-surface text-muted shadow-xs'
        }`}
      >
        <IconHistory className="h-4 w-4 shrink-0" />
        {corrected ? 'Time corrected — change it' : 'Forgot to stop the timer?'}
        <IconChevron
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-(--duration-quick) ease-[var(--ease-out)] ${
            open ? 'rotate-90' : ''
          }`}
        />
      </button>

      <Collapse open={open}>
        <div className="pt-2">
          <Field label="Actual brew time" hint="This is the time that gets saved.">
            <DurationStepper
              value={Math.round(seconds)}
              onChange={onChange}
              step={5}
              min={1}
              max={7200}
            />
          </Field>
          {corrected && (
            <button
              type="button"
              onClick={onReset}
              className="mt-2.5 block text-caption text-accent"
            >
              Back to {formatElapsed(timedS * 1000)} from the timer
            </button>
          )}
        </div>
      </Collapse>
    </div>
  )
}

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
    <div className="rounded-lg bg-surface py-5 text-center shadow-sm">
      <div className="label">{method}</div>
      <div className="tnum mt-1.5 font-display text-hero leading-none tracking-tight">
        {elapsed}
      </div>
      <div className="tnum mt-2 text-sm text-muted">
        {round(doseG, 1)} g in
        {ratio && ` · 1:${round(ratio, 1)}`}
        {overrun !== null && Math.abs(overrun) >= 0.1 && (
          <span className={overrun > 0 ? 'text-overrun' : ''}> · {formatOffTarget(overrun)}</span>
        )}
      </div>
    </div>
  )
}

