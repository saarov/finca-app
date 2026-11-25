import { useEffect } from 'react'
import { Chip, Spinner, Switch } from './ui'
import { useMachine } from '../lib/machineSession'
import { useBrewSession } from '../lib/brewSession'
import { useScale } from '../lib/scaleSession'
import { BREW_TEMP_MAX_C, BREW_TEMP_MIN_C, PROGRAMS, PROGRAM_LABEL, waterForYield } from '../lib/machine/you'
import { targetWaterG } from '../lib/methods'

/**
 * The espresso machine on the Brew tab, before the shot: whether it is on and
 * hot, whether there is water, and which program Start will run.
 *
 * Only on the espresso tab, only in the iOS app, and only once a machine has
 * been connected in Settings, so it says nothing to anybody without one (the
 * same rule as the scale's panel). It sits with the recipe, above the face,
 * so the whole of it is in view at the top of the tab, and goes when the
 * shot starts: from then on the face says what matters, pressure beside the
 * clock. Kept short for the same reason: the program shares a row with its
 * label.
 *
 * The temperatures are the machine's own. The group is what the coffee
 * meets, so it leads, with its setpoint beside it while it is still coming
 * up; the boiler and the steam pressure are there for the milk. The group
 * and the tank come from the slower HTTP question (`key=150`), asked every
 * ten seconds while this card is on screen, the rest from the socket.
 *
 * When the recipe asks for a temperature the machine is not set to, the card
 * says so and offers to set it, and does nothing until asked. That is the
 * owner's rule, and the right one: a machine may be shared, its
 * temperature is everybody's, and a phone quietly changing it because of a
 * recipe nobody else can see would be a surprise at the next person's shot.
 * Half a degree either way is left alone; the setpoint moves in tenths and a
 * recipe's temperature is rarely that precise.
 *
 * Under each program, the water it stops at, as set on the machine. P1–P3
 * end themselves there, before or after the recipe's yield, whichever
 * comes first, so when the chosen one is short of the water the yield
 * takes, the card says so and what to do about it; Manual has no volume
 * and runs to the yield or to Stop.
 *
 * And what ends the shot: by weight (Finca stops it at the recipe's yield,
 * which needs the scale) or by volume (Finca leaves it to the program's own
 * water). The choice is here, beside the program it works with, and only
 * here: it used to be a switch in Settings, and two controls for one
 * setting is one too many. It is the phone's, like which scale it pairs with.
 */
export function MachineCard() {
  const machine = useMachine()
  const scale = useScale()
  const { setup } = useBrewSession()
  const { watch } = machine
  const live = machine.status === 'on'
  useEffect(() => (live ? watch() : undefined), [live, watch])

  const reading = machine.reading
  const info = machine.info
  const on = reading?.power === 'on' || reading?.power === 'eco'
  const groupC = info?.groupC ?? null
  const heating = groupC !== null && info?.groupSetC != null && groupC < info.groupSetC - 1
  const boilerC = reading?.boilerC ?? info?.boilerC ?? null
  const steamBar = reading?.steamBar ?? info?.steamBar ?? null
  const warnings = reading?.warnings ?? []
  const boilerSetC = info?.boilerSetC ?? null
  const boilerHeating = boilerC !== null && boilerSetC !== null && boilerC < boilerSetC - 1
  const yieldG = targetWaterG(setup.doseG, setup.ratio)
  const needMl = waterForYield(yieldG, setup.doseG)
  const chosenMl = machine.program === 'man' ? null : (machine.doses?.[machine.program] ?? null)
  const endsShort = machine.byWeight && chosenMl !== null && chosenMl < needMl - 2
  const scaleOn = scale.status === 'on'
  const manual = machine.program === 'man'
  // What the stop choice needs saying, if anything: weight with no scale to
  // read it, or volume on the one program that has none.
  const stopNote = machine.byWeight
    ? scaleOn
      ? null
      : manual
        ? 'Weight needs the scale connected. Until then, M runs until you tap Stop.'
        : `Weight needs the scale connected. Until then, ${PROGRAM_LABEL[machine.program]}'s volume ends the shot.`
    : manual
      ? 'M has no volume of its own: tap Stop to end the shot.'
      : null
  const wantedC = setup.tempC
  const askTemp =
    wantedC !== null &&
    boilerSetC !== null &&
    wantedC >= BREW_TEMP_MIN_C &&
    wantedC <= BREW_TEMP_MAX_C &&
    Math.abs(wantedC - boilerSetC) >= 0.5

  return (
    <section aria-label="Espresso machine" className="mt-4 rounded-lg bg-surface px-5 py-3 shadow-sm">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2">
          {live ? (
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="relative inline-flex h-2 w-2 rounded-full bg-good" />
            </span>
          ) : machine.status === 'connecting' ? (
            <Spinner className="h-3 w-3" />
          ) : (
            <span className="inline-flex h-2 w-2 rounded-full bg-faint" aria-hidden="true" />
          )}
          <span className="label truncate">{machine.device?.name ?? 'Espresso machine'}</span>
        </div>
        {live && reading && (
          <div className="flex items-center gap-3">
            <span className="text-caption text-muted">{on ? 'On' : 'Off'}</span>
            <Switch checked={on} label="Machine power" onChange={(next) => void machine.power(next)} />
          </div>
        )}
      </div>

      {live && reading && on && (
        <dl className="mt-1 grid grid-cols-3 gap-3">
          <Figure label="Group" value={groupC === null ? '—' : `${groupC.toFixed(1)}°`} note={heating ? `to ${info?.groupSetC?.toFixed(0)}°` : undefined} />
          <Figure
            label="Boiler"
            value={boilerC === null ? '—' : `${boilerC.toFixed(0)}°`}
            note={boilerHeating ? `to ${boilerSetC?.toFixed(0)}°` : undefined}
          />
          <Figure label="Steam" value={steamBar === null ? '—' : `${steamBar.toFixed(1)} bar`} />
        </dl>
      )}

      {live && reading && on && askTemp && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-sm bg-accent-soft px-3 py-2">
          <p className="min-w-0 text-caption leading-snug text-ink">
            The recipe says <span className="tnum font-medium">{formatC(wantedC)}</span>; the machine is set to{' '}
            <span className="tnum">{formatC(boilerSetC)}</span>.
          </p>
          <button
            type="button"
            onClick={() => void machine.setBrewTemp(wantedC)}
            disabled={machine.settingTemp}
            className="press -my-1 min-h-11 shrink-0 rounded-sm border border-hairline bg-surface px-3 text-caption font-semibold text-accent shadow-xs disabled:opacity-60"
          >
            {machine.settingTemp ? 'Setting…' : `Set to ${formatC(wantedC)}`}
          </button>
        </div>
      )}

      {live && reading && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          {/* Beside its label where four chips fit, under it on the narrowest phones. */}
          <span className="text-caption text-muted">Program</span>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Program">
            {PROGRAMS.map((program) => {
              const ml = program === 'man' ? null : (machine.doses?.[program] ?? null)
              return (
                <div key={program} className="flex flex-col items-center gap-1">
                  <Chip choice selected={machine.program === program} onClick={() => machine.setProgram(program)}>
                    {PROGRAM_LABEL[program]}
                  </Chip>
                  <span className="tnum text-micro text-muted">
                    {program === 'man' ? 'no limit' : ml === null ? '—' : `${ml} ml`}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {live && reading && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-caption text-muted">Stop by</span>
          <div className="flex gap-1.5" role="radiogroup" aria-label="Stop by">
            <Chip choice selected={machine.byWeight} onClick={() => machine.setByWeight(true)}>
              Weight
            </Chip>
            <Chip choice selected={!machine.byWeight} onClick={() => machine.setByWeight(false)}>
              Volume
            </Chip>
          </div>
        </div>
      )}

      {live && reading && stopNote && (
        <p className="mt-2 text-caption leading-relaxed text-muted">{stopNote}</p>
      )}

      {live && reading && endsShort && (
        <p className="mt-2 text-caption leading-relaxed text-ink">
          {PROGRAM_LABEL[machine.program]} stops at {chosenMl} ml, and {Math.round(yieldG)} g takes about {needMl} ml, so
          the shot may end short. Choose M, or give {PROGRAM_LABEL[machine.program]} more water on the machine.
        </p>
      )}

      {/* Why Start will not run the machine, when it will not; the brew can
          still be timed by hand. Polite, so it is heard when it changes. */}
      <p role="status" aria-live="polite" className="mt-2 text-caption leading-relaxed text-muted empty:hidden">
        {machine.status === 'idle'
          ? ''
          : machine.notReady
            ? `${machine.notReady}${machine.status === 'on' ? ' Start will only time the shot.' : ''}`
            : warnings[0] ?? (machine.error && machine.status === 'on' ? machine.error : '')}
      </p>
    </section>
  )
}

/** 94 °C, or 93.5 °C: a tenth only when there is one. */
function formatC(celsius: number): string {
  return `${Number.isInteger(celsius) ? celsius : celsius.toFixed(1)} °C`
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="tnum mt-0.5 text-lead text-ink">
        {value}
        {note && <span className="ml-1 text-caption text-muted">{note}</span>}
      </dd>
    </div>
  )
}
