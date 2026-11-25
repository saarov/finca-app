import { Link } from 'react-router-dom'
import { useScale } from '../lib/scaleSession'
import { useMachine } from '../lib/machineSession'

/**
 * The scale and the espresso machine, at a glance: one small pill beside
 * Settings in the Brew tab's header, a dot for each, green while it is
 * connected and an empty ring while it is not, and one word for the whole:
 * "Connected", "Scale only", "Machine only", or "Not connected".
 *
 * The owner chose it over three others, side by side (2026-11-25): a pair of
 * glyphs with dots, which had to be decoded; a chip per device; and a line
 * under the title. It is the most compact of them, and a tap on it goes to
 * Settings, where both are managed. Exactly which is which is in its label,
 * for a screen reader and a long press alike.
 *
 * Only for what has been connected before, the same rule as the scale's
 * panel and the machine's card: somebody with neither sees no pill, and the
 * machine only counts in the iOS app. The machine is connected while its
 * socket is up, which is only with espresso on the tab (machineSession.tsx),
 * so on the pour-over tab the pill says "Scale only" by design, not by fault.
 */
export function ConnectionPill() {
  const scale = useScale()
  const machine = useMachine()
  const showScale = scale.status !== 'unavailable' && scale.device !== null
  const showMachine = machine.status !== 'unavailable' && machine.device !== null
  if (!showScale && !showMachine) return null

  const scaleOn = scale.status === 'on'
  const machineOn = machine.status === 'on'
  const machineName = machine.device?.name ?? 'Espresso machine'
  const shown = [showScale && scaleOn, showMachine && machineOn]
  const wanted = [showScale, showMachine]
  const onCount = shown.filter(Boolean).length
  const word =
    onCount === wanted.filter(Boolean).length
      ? 'Connected'
      : onCount === 0
        ? 'Not connected'
        : showScale && scaleOn
          ? 'Scale only'
          : 'Machine only'
  const label = [
    showScale && `Scale ${scaleOn ? 'connected' : 'not connected'}`,
    showMachine && `${machineName} ${machineOn ? 'connected' : 'not connected'}`,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <Link to="/settings" aria-label={label} title={label} className="press -my-1 block py-2.5">
      <span
        className={`flex items-center gap-2 rounded-full border border-hairline px-2.5 py-1 text-caption ${
          onCount > 0 ? 'text-muted' : 'text-faint'
        }`}
      >
        <span className="flex items-center gap-1" aria-hidden="true">
          {showScale && <Dot on={scaleOn} />}
          {showMachine && <Dot on={machineOn} />}
        </span>
        {/* On the narrowest phones, the dots alone, so the title keeps its room. */}
        <span className="max-[359px]:sr-only">{word}</span>
      </span>
    </Link>
  )
}

function Dot({ on }: { on: boolean }) {
  return (
    <span
      className={`h-[7px] w-[7px] shrink-0 rounded-full ${on ? 'bg-good' : 'border-[1.5px] border-faint'}`}
    />
  )
}
