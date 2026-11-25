import { useState } from 'react'
import { Button, Field, Row, Switch, TextInput } from './ui'
import { useMachine } from '../lib/machineSession'
import { useScale } from '../lib/scaleSession'
import { nativeApp } from '../lib/native'

/**
 * The espresso machine, in Settings: where it is found by its address, and
 * forgotten.
 *
 * Only the iOS app can talk to it (see `lib/machineSession.tsx` for why), and
 * Settings only shows this section there; an app built before the plugin
 * existed gets a sentence saying to run it from Xcode again. There is no
 * search for the machine: the module is not known to announce itself, and an
 * address typed once is what Sanremo's own setup asks for too. The machine
 * keeps it as long as the router does, which is why the tip under the field
 * says to fix it there.
 */
export function MachineSettings() {
  const machine = useMachine()
  const scale = useScale()
  const [address, setAddress] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  if (machine.status === 'unavailable') {
    return (
      <p className="text-caption leading-relaxed text-muted">
        {nativeApp()
          ? 'This copy of the Finca app is older than its espresso machine support. Run it from Xcode again to add it.'
          : 'A browser isn’t allowed to talk to the machine. It needs the Finca iPhone app, on the same Wi-Fi.'}
      </p>
    )
  }

  if (!machine.device) {
    const submit = async () => {
      setConnecting(true)
      setProblem(null)
      const failed = await machine.connect(address)
      setConnecting(false)
      if (failed) setProblem(failed)
      else setAddress('')
    }
    return (
      <>
        <p className="mb-3 text-caption leading-relaxed text-muted">
          Connect a Sanremo YOU and the espresso tab shows its pressure as the shot pulls, starts
          the shot, and with a scale stops it at your yield.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <Field
            label="Machine’s address"
            hint="On the machine’s Wi-Fi screen, or in your router’s list of devices. Give it a fixed address in the router and it stays found."
          >
            <TextInput
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="192.168.1.40"
              inputMode="decimal"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </Field>
          <Button type="submit" full className="mt-3" disabled={connecting || !address.trim()}>
            {connecting ? 'Connecting…' : 'Connect'}
          </Button>
        </form>
        {problem && <p className="mt-2 text-caption leading-relaxed text-muted">{problem}</p>}
      </>
    )
  }

  const on = machine.status === 'on'
  return (
    <>
      <div className="rounded-lg bg-surface px-5 shadow-sm">
        <Row label="Machine" value={machine.device.name ?? 'Sanremo YOU'} />
        <Row label="Address" value={machine.device.host} />
        {machine.device.firmware && <Row label="Wi-Fi firmware" value={machine.device.firmware} />}
        <Row
          label="Status"
          value={
            on ? (
              'Connected'
            ) : machine.status === 'connecting' ? (
              <span className="text-muted">Connecting…</span>
            ) : machine.status === 'taken' ? (
              <span className="text-muted">Another app has it</span>
            ) : machine.status === 'away' ? (
              <span className="text-muted">Can’t reach it</span>
            ) : (
              <span className="text-faint">Connects on the espresso tab</span>
            )
          }
        />
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-body text-ink">Stop at the target yield</p>
            <p className="mt-0.5 text-caption leading-snug text-muted">
              {scale.device
                ? 'With the scale connected, the shot stops itself at your recipe’s yield. It learns how much drips after the stop.'
                : 'Needs a scale: connect one above and the shot stops itself at your recipe’s yield.'}
            </p>
          </div>
          <Switch checked={machine.byWeight} label="Stop at the target yield" onChange={machine.setByWeight} />
        </div>
      </div>

      <div className="mt-4">
        <Button variant="quiet" full onClick={machine.forget}>
          Forget machine
        </Button>
      </div>
      {machine.error && machine.status !== 'on' && (
        <p className="mt-2 text-caption leading-relaxed text-muted">{machine.error}</p>
      )}
    </>
  )
}
