import { IconScale } from './Icons'
import { Spinner } from './ui'
import { prefetchScale, useScale } from '../lib/scaleSession'

/**
 * The scale, on the Brew tab: what it reads, and a tare.
 *
 * Only for somebody who has a scale. First pairing happens in Settings, and
 * until then this renders nothing — every phone with Chrome has Bluetooth,
 * almost none of them have a Dot, and a "Connect a scale" button above the
 * timer on all of them would be a permanent advert for hardware.
 *
 * Under the clock rather than in the setup card, because the weight is the
 * other half of the instrument: during a pour-over the eye goes between the
 * time and the grams, and the shorter that trip the better. The weight is set
 * in the display face at the size of a stage name, a step below the clock —
 * both get read from arm's length, but the clock is still what the brew is
 * run against.
 */
export function ScalePanel({ running }: { running: boolean }) {
  const scale = useScale()

  if (scale.status === 'unavailable' || (!scale.device && scale.status === 'off')) return null

  if (scale.status !== 'on') {
    const connecting = scale.status === 'connecting'
    return (
      <div className="mt-5 flex flex-col items-center gap-1.5">
        <button
          type="button"
          onPointerDown={prefetchScale}
          onClick={scale.connect}
          disabled={connecting}
          className="press inline-flex min-h-11 items-center gap-2 rounded-full border border-hairline bg-surface px-4 text-caption font-medium text-accent shadow-xs disabled:text-muted"
        >
          {connecting ? <Spinner className="h-3.5 w-3.5" /> : <IconScale className="h-4 w-4" />}
          {connecting ? 'Connecting…' : `Connect ${scale.device?.name ?? 'scale'}`}
        </button>
        {scale.error && !connecting && (
          <p className="text-center text-caption text-muted">{scale.error}</p>
        )}
      </div>
    )
  }

  return (
    <>
      <section
        aria-label="Scale"
        className="mt-5 flex items-center gap-4 rounded-lg bg-surface py-3 pl-5 pr-3 shadow-sm"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="label">Scale</span>
            {scale.battery !== null && (
              <span
                className={`tnum text-micro ${scale.battery <= 15 ? 'text-overrun' : 'text-faint'}`}
              >
                {scale.battery}%
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="tnum font-display text-title leading-none tracking-tight text-ink">
              {(scale.grams ?? 0).toFixed(1)}
              <span className="text-small text-muted"> g</span>
            </span>
            {/* Flow only while the clock runs. Before the brew there is nothing
                flowing, and a rate flickering between 0.0 and 0.1 while beans
                are weighed is noise in the one place the eye should rest. */}
            {running && scale.flow !== null && (
              <span className="tnum text-caption text-muted">{scale.flow.toFixed(1)} g/s</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void scale.tare()}
          className="press min-h-11 shrink-0 rounded-sm border border-hairline bg-surface px-4 text-small font-semibold text-ink shadow-xs"
        >
          Tare
        </button>
      </section>
      {scale.error && (
        <p className="mt-1.5 text-center text-caption text-muted">{scale.error}</p>
      )}
    </>
  )
}
