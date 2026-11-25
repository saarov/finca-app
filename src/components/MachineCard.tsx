import { useEffect } from 'react'
import { Chip, Spinner, Switch } from './ui'
import { useMachine } from '../lib/machineSession'
import { useBrewSession } from '../lib/brewSession'
import { BREW_TEMP_MAX_C, BREW_TEMP_MIN_C, PROGRAMS, PROGRAM_LABEL } from '../lib/machine/you'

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
 */
export function MachineCard() {
  const machine = useMachine()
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
            {PROGRAMS.map((program) => (
              <Chip
                choice
                key={program}
                selected={machine.program === program}
                onClick={() => machine.setProgram(program)}
              >
                {PROGRAM_LABEL[program]}
              </Chip>
            ))}
          </div>
        </div>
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
