import { IconScale } from './Icons'
import { Spinner } from './ui'
import { prefetchScale, useScale } from '../lib/scaleSession'

/**
 * The scale, on the Brew tab, while it is not connected: a way to connect it.
 *
 * Only for somebody who has a scale. First pairing happens in Settings, and
 * until then this renders nothing — every phone with Chrome has Bluetooth,
 * almost none of them have a Dot, and a "Connect a scale" button above the
 * timer on all of them would be a permanent advert for hardware.
 *
 * Once it is connected this renders nothing either, because the scale no
 * longer has a panel: its weight and flow are the face of the Brew tab
 * itself (`ScaleFace` in routes/Brew.tsx), with Tare beside them.
 */
export function ScalePanel() {
  const scale = useScale()

  if (scale.status === 'unavailable' || scale.status === 'on') return null
  if (!scale.device && scale.status === 'off') return null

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
