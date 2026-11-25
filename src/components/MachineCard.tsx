import { useEffect } from 'react'
import { Chip, Spinner, Switch } from './ui'
import { useMachine } from '../lib/machineSession'
import { PROGRAMS, PROGRAM_LABEL } from '../lib/machine/you'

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
 */
export function MachineCard() {
  const machine = useMachine()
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
          <Figure label="Boiler" value={boilerC === null ? '—' : `${boilerC.toFixed(0)}°`} />
          <Figure label="Steam" value={steamBar === null ? '—' : `${steamBar.toFixed(1)} bar`} />
        </dl>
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
