import { useOnline } from '../lib/connection'
import { usePendingSync } from '../lib/sync'
import { Spinner } from './ui'

/**
 * A pill above the tab bar for anything the app needs to say about itself.
 *
 * Shaped like the toast on purpose: the same dark lozenge, so a message that
 * stays reads as the same kind of thing as one that goes. It earns that shape
 * by being short — a paragraph floating over the shelf is a dialog nobody
 * agreed to, and it covered the photographs it was talking about.
 *
 * Offline and "brews waiting" are true together far more often than not, and
 * the first explains the second, so one line carries both and being offline
 * is the half that gets said.
 */
export function StatusBanner() {
  const online = useOnline()
  const { pending, syncing, sync } = usePendingSync()

  if (online && pending === 0) return null

  const brews = `${pending} brew${pending === 1 ? '' : 's'}`
  const message = online
    ? `${brews} still to send`
    : pending > 0
      ? `Offline — ${brews} saved here`
      : 'Offline — you can still brew'

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-full bg-ink py-2.5 pl-4 pr-4 shadow-lg"
    >
      {/* Amber, not red: waiting is not failing, and nothing here is lost. */}
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-overrun" aria-hidden="true" />
      <span className="truncate text-[0.875rem] font-medium text-ground">{message}</span>

      {/* Retry only where there is something to retry. Offline, the queue goes
          out on its own the moment the connection comes back. */}
      {online &&
        (syncing ? (
          <Spinner className="border-ground/25 border-t-ground" />
        ) : (
          <button
            type="button"
            onClick={() => void sync()}
            className="press -mr-1.5 shrink-0 rounded-full px-2 text-[0.875rem] font-medium text-ground/70 underline underline-offset-2"
          >
            Retry
          </button>
        ))}
    </div>
  )
}
