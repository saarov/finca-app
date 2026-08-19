import { useOnline } from '../lib/connection'
import { usePendingSync } from '../lib/sync'
import { Spinner } from './ui'

/**
 * One line above the tab bar for anything the app needs to say about itself.
 *
 * Offline and "brews waiting" are true together far more often than not — the
 * second is usually caused by the first — and two bars stacked over a phone's
 * tab bar is more chrome than either deserves. So they share a slot, and
 * being offline wins, because it explains the other one.
 *
 * It reports, it does not block. Nothing here is an error: everything the app
 * can still do without a connection, it still does.
 */
export function StatusBanner() {
  const online = useOnline()
  const { pending, syncing, sync } = usePendingSync()

  if (online && pending === 0) return null

  const brews = `${pending} brew${pending === 1 ? '' : 's'}`

  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+4rem)] z-20 px-5">
      <div
        className={`mx-auto flex max-w-[680px] items-center gap-3 rounded-sm border px-3 py-2 ${
          online ? 'border-accent/35 bg-accent-soft' : 'border-hairline bg-raised'
        }`}
      >
        <span className={`flex-1 text-[0.8125rem] ${online ? 'text-accent' : 'text-muted'}`}>
          {online
            ? `${brews} saved on this device, not sent yet.`
            : pending > 0
              ? `Offline. ${brews} saved here, going out when you are back.`
              : 'Offline. Your shelf and your log are the last ones this phone saw, and brews you make now are kept until you are back.'}
        </span>

        {/* Retry only where there is something to retry. Offline, the queue
            goes out on its own the moment the connection returns. */}
        {online &&
          (syncing ? (
            <Spinner className="border-accent/30 border-t-accent" />
          ) : (
            <button
              type="button"
              onClick={() => void sync()}
              className="text-[0.8125rem] text-accent underline underline-offset-2"
            >
              Retry
            </button>
          ))}
      </div>
    </div>
  )
}
