import { Button, Row, Switch } from './ui'
import { prefetchScale, useScale } from '../lib/scaleSession'
import { SCALE_MODELS } from '../lib/scale/models'
import { CUP_MAX_G, CUP_MIN_G } from '../lib/scale/cupWatch'

/**
 * The scale, in Settings: where one is connected for the first time, and
 * forgotten.
 *
 * First pairing lives here rather than on the Brew tab so that the Brew tab
 * says nothing about scales to the many people who have none (see
 * ScalePanel). Once one has been connected, the Brew tab offers to reconnect
 * it and this is where it is managed.
 */
export function ScaleSettings() {
  const scale = useScale()

  if (scale.status === 'unavailable') {
    return (
      <p className="text-caption leading-relaxed text-muted">
        Finca can read a Timemore Black Mirror Dot or an Acaia Lunar or Pearl over Bluetooth, but
        this browser doesn’t offer Bluetooth. On Android, open Finca in Chrome.
      </p>
    )
  }

  const connecting = scale.status === 'connecting'
  const on = scale.status === 'on'

  // One button per model rather than one "Connect a scale". The phone's list
  // of nearby devices can only be filtered on one name, and no two of these
  // scales share one (Acaia names a scale after its model, not after itself)
  // — so the model is asked first, and the list that follows shows only
  // scales of that kind.
  if (!scale.device) {
    return (
      <>
        <p className="mb-3 text-caption leading-relaxed text-muted">
          Connect a scale and its weight shows under the timer, the clock starts when you pour,
          and every brew keeps its pour.
        </p>
        <div className="space-y-2.5">
          {SCALE_MODELS.map((model) => (
            <Button
              key={model.id}
              full
              onPointerDown={prefetchScale}
              onClick={() => scale.choose(model.id)}
              disabled={connecting}
            >
              {model.label}
            </Button>
          ))}
        </div>
        {connecting && <p className="mt-2 text-caption text-muted">Connecting…</p>}
        {scale.error && <p className="mt-2 text-caption text-muted">{scale.error}</p>}
      </>
    )
  }

  return (
    <>
      <div className="rounded-lg bg-surface px-5 shadow-sm">
        <Row label="Scale" value={scale.device.name} />
        <Row
          label="Status"
          value={
            on ? (
              <>
                Connected
                {scale.battery !== null && (
                  <span className="text-muted"> · {scale.battery}% battery</span>
                )}
              </>
            ) : connecting ? (
              <span className="text-muted">Connecting…</span>
            ) : (
              <span className="text-faint">Not connected</span>
            )
          }
        />
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-body text-ink">Start the clock when I pour</p>
            <p className="mt-0.5 text-caption leading-snug text-muted">
              Start tares the scale, then waits for the water.
            </p>
          </div>
          <Switch
            checked={scale.autoStart}
            label="Start the clock when I pour"
            onChange={scale.setAutoStart}
          />
        </div>
        {/* Its pair: the other end of a pour-over, read off the same scale. */}
        <div className="flex items-center justify-between gap-4 border-t border-hairline py-3">
          <div className="min-w-0">
            <p className="text-body text-ink">Stop when the dripper comes off</p>
            <p className="mt-0.5 text-caption leading-snug text-muted">
              Pour-over only. Swirls are fine; put it back within ten seconds to carry on.
            </p>
          </div>
          <Switch
            checked={scale.autoStop}
            label="Stop when the dripper comes off"
            onChange={scale.setAutoStop}
          />
        </div>
        <BeanCup />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {on ? (
          <Button onClick={scale.disconnect}>Disconnect</Button>
        ) : (
          <Button onPointerDown={prefetchScale} onClick={scale.connect} disabled={connecting}>
            {connecting ? 'Connecting…' : 'Connect'}
          </Button>
        )}
        <Button variant="quiet" onClick={scale.forget}>
          Forget scale
        </Button>
      </div>
      {scale.error && <p className="mt-2 text-caption text-muted">{scale.error}</p>}
    </>
  )
}

/**
 * The cup the beans are weighed in, so the scale can tare itself when it
 * goes on (lib/scale/cupWatch.ts).
 *
 * Weighed here, once, off the live reading: tare with the scale empty, put
 * the cup on, remember what it reads. The button carries the figure, so what
 * is about to be kept is on it, and it only takes a reading that could be a
 * cup. Weighing again forgets the cup first, because a remembered cup put
 * back on the scale would be tared to nothing before it could be read.
 */
function BeanCup() {
  const scale = useScale()
  const on = scale.status === 'on'

  if (scale.cup) {
    return (
      <div className="flex items-center justify-between gap-4 border-t border-hairline py-3">
        <div className="min-w-0">
          <p className="text-body text-ink">Tare when the bean cup goes on</p>
          <p className="mt-0.5 text-caption leading-snug text-muted">
            Your cup weighs <span className="tnum">{scale.cup.grams.toFixed(1)}</span> g.{' '}
            <button
              type="button"
              onClick={() => scale.setCup(null)}
              className="press -my-2 py-2 font-medium text-accent"
            >
              Weigh it again
            </button>
          </p>
        </div>
        <Switch
          checked={scale.cup.tare}
          label="Tare when the bean cup goes on"
          onChange={scale.setCupTare}
        />
      </div>
    )
  }

  const grams = on ? scale.grams : null
  const cupLike = grams !== null && grams >= CUP_MIN_G && grams <= CUP_MAX_G

  return (
    <div className="border-t border-hairline py-3">
      <p className="text-body text-ink">Bean cup</p>
      <p className="mt-0.5 text-caption leading-snug text-muted">
        {on
          ? 'Tare the empty scale, put the cup you weigh beans in on it, and remember it. The scale tares itself whenever the cup goes on.'
          : 'Connect the scale to weigh the cup you weigh beans in, and the scale tares itself whenever it goes on.'}
      </p>
      {on && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Button onClick={() => void scale.tare()}>Tare</Button>
          <Button variant="primary" disabled={!cupLike} onClick={() => cupLike && scale.setCup(grams)}>
            {cupLike ? <>Remember <span className="tnum">{grams.toFixed(1)}</span> g</> : 'Put the cup on'}
          </Button>
        </div>
      )}
    </div>
  )
}
