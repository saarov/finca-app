import { useState } from 'react'
import { recallNotice, stamp, type Receipt, type SentNotice } from '../../lib/admin'
import { toast } from '../../lib/toast'
import { IconChevron } from '../Icons'
import { Button, Collapse, ErrorNote, ListSkeleton, SectionHeading } from '../ui'

/**
 * What has been sent, and who has opened it.
 *
 * Each notice is a card that opens onto its recipients. Closed, it answers
 * the question the list is looked at for — did it land — as "3 of 7 seen".
 *
 * Three things a receipt can be, and the third is why the list says more
 * than seen or not: a notice past its time that somebody never opened is not
 * still waiting for them. It was missed, it will stay missed, and "waiting"
 * beside it would be a promise the database is not going to keep.
 *
 * A notice can be recalled while anybody has yet to open it. Recalling takes
 * it from the people who have not; it cannot take it back from those who
 * have, and the confirmation says which is which before it is done.
 */
export function SentNotices({
  sent,
  error,
  onChanged,
}: {
  /** Null until the first load. */
  sent: SentNotice[] | null
  error: string | null
  onChanged: () => void
}) {
  return (
    <section className="mt-10">
      <SectionHeading>Sent</SectionHeading>
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : sent === null ? (
        <ListSkeleton rows={2} />
      ) : sent.length === 0 ? (
        <p className="text-caption leading-relaxed text-muted">
          Nothing sent yet. A notice you send appears here, with who has opened it.
        </p>
      ) : (
        <div className="space-y-3">
          {sent.map((notice) => (
            <SentCard key={notice.id} notice={notice} onChanged={onChanged} />
          ))}
        </div>
      )}
    </section>
  )
}

function SentCard({ notice, onChanged }: { notice: SentNotice; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const expired = notice.expiresAt !== null && Date.parse(notice.expiresAt) < Date.now()
  const seen = notice.receipts.filter((r) => r.seenAt).length
  const unseen = notice.receipts.length - seen
  // Nothing left to take back once everyone has opened it, or its time has
  // passed and nobody else is going to.
  const recallable = unseen > 0 && !expired

  const recall = async () => {
    setBusy(true)
    setError(null)
    try {
      await recallNotice(notice.id)
      toast('Recalled')
      onChanged()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not recall it.')
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg bg-surface shadow-sm">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        {/* Two facts closed, and the rest inside. Who it was for and how far
            it reached were on this line as well, and on a phone the four of
            them wrapped mid-phrase beside the count. */}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-semibold text-ink">{notice.title}</span>
          <span className="mt-0.5 block truncate text-caption text-muted">
            {stamp(notice.sentAt)} ·{' '}
            <span className="tnum">
              {seen} of {notice.receipts.length} seen
            </span>
          </span>
        </span>
        <IconChevron
          className={`h-4 w-4 shrink-0 text-faint transition-transform duration-(--duration-quick) ${open ? 'rotate-90' : ''}`}
        />
      </button>

      <Collapse open={open} animateOnMount={false}>
        <div className="border-t border-hairline px-5 pb-5 pt-4">
          <p className="whitespace-pre-line text-small leading-relaxed text-muted">{notice.body}</p>
          {notice.link && (
            <p className="mt-2 text-caption text-muted">
              Button: “{notice.linkLabel ?? 'Take a look'}”, opens <span className="tnum text-ink">{notice.link}</span>
            </p>
          )}
          <p className="mt-2 text-caption text-muted">
            {notice.audience === 'everyone' ? 'To everyone' : 'To chosen people'},{' '}
            {notice.reach === 'online' ? 'only those in the app when it was sent' : 'whenever they open the app'}.{' '}
            {notice.expiresAt === null
              ? 'Keeps until it is seen.'
              : expired
                ? `Stopped showing ${stamp(notice.expiresAt)}.`
                : `Stops showing ${stamp(notice.expiresAt)}.`}
          </p>

          <ul className="mt-3">
            {notice.receipts.map((r) => (
              <li
                key={r.userId}
                className="flex items-baseline justify-between gap-4 border-b border-hairline py-2.5 last:border-b-0"
              >
                <span className="min-w-0 flex-1 truncate text-small text-ink">{r.email ?? 'An account since deleted'}</span>
                <Status receipt={r} expired={expired} />
              </li>
            ))}
          </ul>

          {recallable &&
            (confirming ? (
              <div className="mt-4 rounded-sm border border-danger/35 p-3.5">
                <p className="text-small leading-relaxed text-muted">
                  Take this back? The {unseen} who {unseen === 1 ? 'has' : 'have'} not opened it never will.
                  {seen > 0 && ` The ${seen} who ${seen === 1 ? 'has' : 'have'} already did.`}
                </p>
                {error && (
                  <div className="mt-3">
                    <ErrorNote>{error}</ErrorNote>
                  </div>
                )}
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Button onClick={() => setConfirming(false)} disabled={busy}>
                    Leave it
                  </Button>
                  <Button variant="danger" onClick={recall} disabled={busy}>
                    {busy ? 'Recalling…' : 'Recall'}
                  </Button>
                </div>
              </div>
            ) : (
              <Button className="mt-4" full onClick={() => setConfirming(true)}>
                Recall this notice
              </Button>
            ))}
        </div>
      </Collapse>
    </div>
  )
}

function Status({ receipt, expired }: { receipt: Receipt; expired: boolean }) {
  if (receipt.seenAt) {
    return <span className="tnum shrink-0 text-caption text-good">Seen {stamp(receipt.seenAt)}</span>
  }
  // `--faint` is for what can be missed, and whether somebody has read a
  // notice is the thing this list is opened to find out. Muted, both.
  return <span className="shrink-0 text-caption text-muted">{expired ? 'Missed' : 'Waiting'}</span>
}
