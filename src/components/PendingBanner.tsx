import { usePendingSync } from '../lib/sync'
import { Spinner } from './ui'

/**
 * Says so when brews are waiting to reach the server.
 *
 * Sits above the tab bar rather than over the content: it is reassurance,
 * not an error, and nothing is blocked while it is showing.
 */
export function PendingBanner() {
  const { pending, syncing, sync } = usePendingSync()

  if (pending === 0) return null

  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+4rem)] z-20 px-5">
      <div className="mx-auto flex max-w-[680px] items-center gap-3 rounded-sm border border-accent/35 bg-accent-soft px-3 py-2">
        <span className="flex-1 text-[0.8125rem] text-accent">
          {pending} brew{pending === 1 ? '' : 's'} saved on this device, waiting for a connection.
        </span>
        {syncing ? (
          <Spinner className="border-accent/30 border-t-accent" />
        ) : (
          <button type="button" onClick={() => void sync()} className="text-[0.8125rem] text-accent underline underline-offset-2">
            Retry
          </button>
        )}
      </div>
    </div>
  )
}
