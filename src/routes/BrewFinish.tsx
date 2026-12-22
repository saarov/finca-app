import { useEffect, useRef, useState, type ReactNode } from 'react'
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
  QuestionHeading,
  Spinner,
  Stepper,
  TextInput,
} from '../components/ui'
import {
  IconBeans,
  IconCamera,
  IconChevron,
  IconHistory,
  IconPlus,
} from '../components/Icons'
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
import { CoffeePicker, CoffeeThumb } from '../components/CoffeePicker'
import { usePhotoUrls } from '../lib/usePhotoUrls'
import { useBrewSession } from '../lib/brewSession'
import { useScale } from '../lib/scaleSession'
import { useMachine } from '../lib/machineSession'
import { finalGrams, withMachine } from '../lib/scale/curve'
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
import {
  clampRoastDate,
  formatElapsed,
  formatOffRoast,
  formatOffTarget,
  round,
  todayISODate,
} from '../lib/format'
import { newestBag, type CoffeeWithBags } from '../lib/types'

/**
 * Everything that happens between stopping the timer and writing the row.
 *
 * What is already known comes first, as a receipt: how long, which coffee,
 * and the recipe's water, temperature and grind, each a tap from being
 * changed. Then the questions only the person holding the cup can answer —
 * how good it was, what to change next time, what it tasted of — and the two
 * optional extras. See the note at the top of the render for why.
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
  const scale = useScale()
  const machine = useMachine()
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
  const [coffeeOpen, setCoffeeOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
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
    //
    // Unless a scale watched the brew, in which case it knows what actually
    // went in — the water poured, or the shot in the cup, which is what this
    // figure means for each method. Only when it recorded this brew, though:
    // a scale that is merely connected may be reading a bag of beans on the
    // far side of the counter. Live reading first, since the last drops land
    // after Stop; the curve's last reading if the scale has gone since.
    //
    // Stopped by the scale, the live reading is the server with the dripper
    // gone, so the weight it had settled at just before is what went through.
    const watched = scale.curve()
    const measured = watched
      ? (scale.autoStopped?.plateauG ?? (scale.status === 'on' ? scale.grams : null) ?? finalGrams(watched))
      : null
    setYieldG(
      measured !== null && measured > 0
        ? Math.round(measured * 10) / 10
        : iceSplit(targetWaterG(setup.doseG, setup.ratio), iced, setup.icePct).brewWaterG,
    )
    setTempC(setup.tempC)
    setGrind(setup.grind)
    setTimeOverride(null)
    setNewBag(null)
    setError(null)
    setDetailsOpen(false)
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
    // The scale's curve, with the machine's pressure and flow laid in when
    // the machine pulled this shot.
    const weightCurve = withMachine(scale.curve(), machine.trace())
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
      // Only present when there is one. A brew without a scale sends no key at
      // all, so it saves whether or not the column has reached the database
      // yet — see the weight curve block in schema.sql.
      ...(weightCurve ? { weight_curve: weightCurve } : {}),
      // The recipe as set, beside the brew as poured. With a scale connected
      // the yield above is what the scale read, a few grams off the plan, and
      // a repeat that took its ratio from that came back on a recipe nobody
      // chose — every pour's weight moved with it, and Claude's notes, which
      // are keyed on the ratio, were put away as stale. The guide goes along
      // so the repeat can show them again.
      ratio: setup.ratio,
      ...(setup.guide ? { guide: setup.guide } : {}),
      ...(setup.suggestedName ? { suggested_name: setup.suggestedName } : {}),
      // Which recipe it began as, so the recipe's page can say how it goes.
      ...(setup.recipeId ? { recipe_id: setup.recipeId } : {}),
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

  // Which coffee and bag the receipt names. A bag being opened has no id yet,
  // so its coffee is found by the coffee id it carries.
  const chosenCoffee =
    (coffees ?? []).find((coffee) =>
      newBag ? coffee.id === newBag.coffeeId : coffee.bags?.some((bag) => bag.id === bagId),
    ) ?? null
  const chosenBag = chosenCoffee?.bags?.find((bag) => bag.id === bagId) ?? null

  // A draft with no name is not a coffee. Closing the picker on one — the
  // "New coffee" tab tapped by mistake, say — drops it rather than leaving
  // Save disabled behind a sheet that is no longer on screen.
  const closeCoffee = () => {
    setCoffeeOpen(false)
    if (newCoffee && !newCoffee.name.trim()) setNewCoffee(null)
  }

  return (
    <>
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
        {/* Taste first.

            The sheet used to be the brew's paperwork in the order it happened
            — water, temperature, grind, coffee, notes, rating, photo — each
            given the same weight and the same ruled heading, two screens
            long. But nearly all of that is already known by the time the
            timer stops: the recipe set the water, the temperature and the
            grind, and the coffee is the one on the counter. The only things
            the sheet truly has to ask are the ones nobody else can answer,
            and those were at the bottom.

            So the known things become one receipt at the top, every line of
            it a tap away from being changed, and everything under it is a
            question. A typical save is now a score, a note or two, and Save,
            without scrolling. */}
        <div className="space-y-9">
          {/* One group, so the notice sits a short step above the receipt it
              is about rather than the sheet's full gap away. It was pulled in
              with a negative bottom margin, which replaced the gap the list
              puts on the bottom of each item (Tailwind 4's space-y), and the
              receipt slid up over it. */}
          <div className="space-y-3">
            {/* Said, because nobody pressed Stop: the scale did, and it can be
                wrong. Keep brewing takes it back as if it never happened, the
                same as putting the dripper back on. */}
            {scale.autoStopped && (
              <div className="flex items-center gap-3 rounded-sm bg-raised px-4 py-2.5">
                <p className="min-w-0 flex-1 text-caption leading-snug text-muted">
                  The scale stopped the clock when the dripper came off.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    scale.keepBrewing()
                    onClose()
                  }}
                  className="press -my-2 flex min-h-11 shrink-0 items-center text-caption font-medium text-accent"
                >
                  Keep brewing
                </button>
              </div>
            )}
            <section className="overflow-hidden rounded-lg bg-surface shadow-sm">
              <TimeRow
                method={def.label}
                iced={iced}
                seconds={elapsedS}
                timedS={timedS}
                overrun={overrun}
                doseG={setup.doseG}
                yieldG={yieldG}
                onChange={setTimeOverride}
                onReset={() => setTimeOverride(null)}
              />

              <div className="mx-4 border-t border-hairline" />

              <CoffeeRow
                coffees={coffees}
                coffee={chosenCoffee}
                bagRoastDate={newBag ? newBag.roastDate : (chosenBag?.roast_date ?? null)}
                openingBag={newBag !== null}
                draft={newCoffee}
                draftRoastDate={newRoastDate}
                onOpen={() => {
                  // An empty shelf has nothing to pick from: go straight to
                  // adding the coffee.
                  if (coffees !== null && coffees.length === 0 && !newCoffee) {
                    setNewCoffee(emptyCoffeeDraft())
                  }
                  setCoffeeOpen(true)
                }}
              />

              <div className="mx-4 border-t border-hairline" />

              <RecipeRow
                open={detailsOpen}
                onToggle={() => setDetailsOpen((v) => !v)}
                yieldG={yieldG}
                yieldWord={def.yieldMode === 'weight' ? 'out' : 'water'}
                tempC={tempC}
                grind={grind}
              >
                {iced && (
                  <p className="rounded-sm bg-raised px-3.5 py-2.5 text-caption leading-relaxed text-muted">
                    Iced at {Math.round(setup.icePct)}% — the water figure is what went over the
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
                {/* The grinder named beside the field only when there is a
                    choice of them: with one, it could only be that one. */}
                <Field label="Grind setting" trailing={namedGrinder}>
                  <GrindInput
                    grinder={grinder}
                    value={grind}
                    placeholder={lastGrind ? `Last grind: ${lastGrind.setting}` : def.grindHint}
                    onValue={setGrind}
                  />
                </Field>
              </RecipeRow>
            </section>
          </div>

          <RatingField value={rating} onChange={setRating} question="How was it?" />

          <section>
            <QuestionHeading
              action={
                // The chips ask which way to move the grinder, which is a
                // question you can only answer if you already know the rule.
                // This is the way in for anyone who does not: it asks what the
                // cup tasted like instead, and picks the chip from the answer.
                <button
                  type="button"
                  onClick={() => setDialIn(true)}
                  className="press -my-1 py-1 text-caption font-medium text-accent"
                >
                  Help me decide
                </button>
              }
            >
              Next time
            </QuestionHeading>
            {/* What was said last time is what this brew was meant to fix, so
                it belongs beside the question of whether it did. */}
            {lastGrind?.advice && (
              <p className="-mt-1.5 mb-3 text-caption text-muted">
                Last time you said {adviceShort(lastGrind.advice)} from {lastGrind.setting}.
              </p>
            )}
            {/* Optional, and left blank by default: most brews have nothing to
                say here, and a forced choice would make the note meaningless.
                Three equal columns rather than three pills of their own
                widths, so the row reads as one choice between three. */}
            <div className="grid grid-cols-3 gap-2">
              {GRIND_ADVICE.map((option) => {
                const on = advice === option.id
                const good = option.id === 'perfect'
                return (
                  // Not the Chip: its padding is sized for a pill that takes
                  // the width it needs, and "Grind coarser" in a third of a
                  // phone wrapped onto two lines inside it.
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAdvice(on ? null : option.id)}
                    className={`press min-h-11 whitespace-nowrap rounded-full border px-2 text-small font-medium transition-colors ${
                      on
                        ? good
                          ? 'border-good bg-good-soft text-good'
                          : 'border-accent bg-accent-soft text-accent'
                        : 'border-hairline bg-surface text-muted shadow-xs'
                    }`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
            <DialInAsk
              open={dialIn}
              method={setup.method}
              onClose={() => setDialIn(false)}
              onPick={setAdvice}
            />
          </section>

          <NotePicker selected={notes} onChange={setNotes} question="What did you taste?" />

          <Extras
            note={freeNotes}
            onNote={setFreeNotes}
            photo={photo}
            onPhoto={setPhoto}
          />

          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      </Sheet>

      {/* Beside the save sheet rather than inside it. A sheet slides on a
          transform, and a fixed element inside a transformed one is fixed to
          it rather than to the screen — this would open inside the first
          sheet's box instead of over it. */}
      <Sheet
        open={coffeeOpen}
        title="Which coffee?"
        onClose={closeCoffee}
        footer={
          <Button variant="primary" full onClick={closeCoffee} className="py-3.5">
            Done
          </Button>
        }
      >
        <div className="mb-5 grid grid-cols-2 gap-2">
          <Chip
            choice
            selected={newCoffee === null}
            onClick={() => setNewCoffee(null)}
          >
            From your beans
          </Chip>
          <Chip
            choice
            selected={newCoffee !== null}
            onClick={() => {
              if (newCoffee) return
              setNewCoffee(emptyCoffeeDraft())
              setNewBag(null)
              setBagId(null)
            }}
          >
            New coffee
          </Chip>
        </div>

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
      </Sheet>
    </>
  )
}

/* -------------------------------------------------------------------------- */

/**
 * The receipt's first line: how long it took, and a way to say otherwise.
 *
 * By the time this sheet is open the brew is over, so the figure is a record
 * rather than a reading — and a record that is wrong should be correctable
 * before it is written down for good. Nothing later in the app can edit it.
 *
 * Folded away by default. Almost every brew is timed correctly, and a field
 * asking for a number the user just watched being counted would read as the
 * app doubting its own timer.
 */
function TimeRow({
  method,
  iced,
  seconds,
  timedS,
  overrun,
  doseG,
  yieldG,
  onChange,
  onReset,
}: {
  method: string
  iced: boolean
  seconds: number
  /** What the timer itself read, for the way back. */
  timedS: number
  overrun: number | null
  doseG: number
  yieldG: number
  onChange: (seconds: number) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const corrected = seconds !== timedS
  const ratio = doseG > 0 && yieldG > 0 ? yieldG / doseG : null

  return (
    <div className="px-4 pb-4 pt-3.5">
      {/* The control shares the method's line rather than the figures',
          so the figures get the card's whole width: beside them it pushed
          "2:58 under target" onto a second line. */}
      <div className="flex items-center justify-between gap-3">
        <div className="label">
          {method}
          {iced && ' · Iced'}
        </div>

        {/* The label does not change when the panel opens. A button that
            turns into "Done" the moment it is pressed leaves nothing saying
            what the field below it is for; the chevron carries that. */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={corrected ? 'Time corrected — change it' : 'Forgot to stop the timer? Fix the time'}
          className={`press -mr-1 flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-2.5 pr-2 text-caption font-medium transition-colors ${
            corrected
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-hairline bg-ground text-muted'
          }`}
        >
          <IconHistory className="h-4 w-4 shrink-0" />
          {corrected ? 'Corrected' : 'Fix time'}
          <IconChevron
            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-(--duration-quick) ease-[var(--ease-out)] ${
              open ? 'rotate-90' : ''
            }`}
          />
        </button>
      </div>

      <div className="tnum mt-1 font-display text-hero leading-none tracking-tight">
        {formatElapsed(seconds * 1000)}
      </div>
      <div className="tnum mt-2 text-small text-muted">
        {round(doseG, 1)} g in
        {ratio && ` · 1:${round(ratio, 1)}`}
        {overrun !== null && Math.abs(overrun) >= 0.1 && (
          <span className={overrun > 0 ? 'text-overrun' : ''}> · {formatOffTarget(overrun)}</span>
        )}
      </div>

      <Collapse open={open}>
        <div className="pt-4">
          <Field label="Actual brew time" hint="Forgot to stop the timer? This is the time that gets saved.">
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

/**
 * The receipt's coffee line. The whole shelf used to be listed here, in the
 * middle of the form, for a question that is answered correctly by default
 * nearly every time — so now it is one row naming the answer, and the shelf
 * is a sheet away for the times it is wrong.
 */
function CoffeeRow({
  coffees,
  coffee,
  bagRoastDate,
  openingBag,
  draft,
  draftRoastDate,
  onOpen,
}: {
  coffees: CoffeeWithBags[] | null
  coffee: CoffeeWithBags | null
  bagRoastDate: string | null
  openingBag: boolean
  draft: CoffeeDraft | null
  draftRoastDate: string
  onOpen: () => void
}) {
  const { urls, settled } = usePhotoUrls([coffee?.photo_path])
  const photo = urls.get(coffee?.photo_path ?? '') ?? null

  let title: string
  let detail: string
  if (draft) {
    title = draft.name.trim() || 'New coffee'
    detail = `New bag · ${formatOffRoast(draftRoastDate)}`
  } else if (coffee) {
    title = coffee.name
    detail = [coffee.roaster, `${openingBag ? 'New bag · ' : ''}${formatOffRoast(bagRoastDate)}`]
      .filter(Boolean)
      .join(' · ')
  } else {
    title = coffees === null ? 'Finding your coffees…' : 'Which coffee?'
    detail = 'So this brew sits with its beans'
  }
  const empty = !draft && !coffee

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={coffees === null}
      // Says what tapping does as well as what it shows: read aloud, a row
      // that is only a coffee's name gives no hint it opens anything.
      aria-label={`${title}. ${detail}. Choose the coffee`}
      className="press-subtle flex w-full items-center gap-3 px-4 py-3 text-left"
    >
      {coffee && !draft ? (
        <CoffeeThumb coffee={coffee} photo={photo} settled={settled} className="h-11 w-11" />
      ) : (
        <span
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xs ${
            empty ? 'bg-accent-soft text-accent' : 'bg-raised text-muted'
          }`}
        >
          {empty ? <IconPlus className="h-5 w-5" /> : <IconBeans className="h-5 w-5" />}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-body ${empty ? 'text-accent' : 'text-ink'}`}>
          {title}
        </span>
        <span className="block truncate text-caption text-muted">{detail}</span>
      </span>
      <IconChevron className="h-4 w-4 shrink-0 text-faint" />
    </button>
  )
}

/**
 * The receipt's recipe line: what went in, as one sentence of figures, opening
 * into the fields that change them. The recipe set all of it before the timer
 * started, so most brews never open this.
 */
function RecipeRow({
  open,
  onToggle,
  yieldG,
  yieldWord,
  tempC,
  grind,
  children,
}: {
  open: boolean
  onToggle: () => void
  yieldG: number
  yieldWord: string
  tempC: number | null
  grind: string
  children: ReactNode
}) {
  const unset = (text: string) => <span className="text-faint">{text}</span>
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="press-subtle flex w-full items-center gap-3 px-4 py-3.5 text-left"
      >
        <span className="tnum min-w-0 flex-1 truncate text-body text-ink">
          {yieldG > 0 ? `${round(yieldG, 1)} g ${yieldWord}` : unset(`no ${yieldWord}`)}
          <span className="text-faint"> · </span>
          {tempC !== null ? `${tempC}°C` : unset('no temp')}
          <span className="text-faint"> · </span>
          {grind.trim() ? `grind ${grind.trim()}` : unset('no grind')}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-caption font-medium text-accent">
          {open ? 'Done' : 'Adjust'}
          <IconChevron
            className={`h-3.5 w-3.5 transition-transform duration-(--duration-quick) ease-[var(--ease-out)] ${
              open ? '-rotate-90' : 'rotate-90'
            }`}
          />
        </span>
      </button>
      <Collapse open={open}>
        <div className="space-y-4 px-4 pb-4 pt-1">{children}</div>
      </Collapse>
    </div>
  )
}

/**
 * The two optional things: a note, always there to type into, and a photo
 * behind a small door.
 *
 * The note used to be a door too, and opening it was the most fiddly thing on
 * the sheet: the door vanished under the thumb, the box mounted and took
 * focus, the sheet scrolled to it, and then the keyboard arrived and scrolled
 * again — two scrolls fighting over one tap. A box that is simply there has
 * none of that: tapping it is tapping a text field, and the only scroll is
 * the one the keyboard makes. It costs two lines of height, which is less
 * than the door it replaces plus the jump.
 *
 * The photo stays a door. An empty photo card is the height of a thumbnail
 * and says nothing a button does not.
 */
function Extras({
  note,
  onNote,
  photo,
  onPhoto,
}: {
  note: string
  onNote: (note: string) => void
  photo: File | null
  onPhoto: (file: File | null) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <section>
      <QuestionHeading>Anything else?</QuestionHeading>

      {/* One file input with no `capture`: iOS then offers the camera and
          the library itself, in its own menu, which is one tap fewer than
          asking first which of the two to open. */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) onPhoto(picked)
          e.target.value = ''
        }}
      />

      <div className="space-y-3">
        <textarea
          rows={2}
          aria-label="Anything else"
          value={note}
          onChange={(e) => onNote(e.target.value)}
          placeholder="Channelled a little; grind one finer next time."
          className="block w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs placeholder:text-faint"
        />

        {photo ? (
          <PhotoInput file={photo} onPick={onPhoto} onClear={() => onPhoto(null)} />
        ) : (
          <ExtraDoor
            icon={<IconCamera className="h-4 w-4" />}
            onClick={() => fileRef.current?.click()}
          >
            Add a photo
          </ExtraDoor>
        )}
      </div>
    </section>
  )
}

function ExtraDoor({
  icon,
  onClick,
  children,
}: {
  icon: ReactNode
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-sm border border-dashed border-hairline text-small font-medium text-muted"
    >
      {icon}
      {children}
    </button>
  )
}
