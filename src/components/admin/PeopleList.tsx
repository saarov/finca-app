import { ago, type Person } from '../../lib/admin'
import { formatDate } from '../../lib/format'
import { IconChevron } from '../Icons'
import { ErrorNote, ListSkeleton, Row, SectionHeading } from '../ui'
import { OnlineDot, Tag } from './bits'

/**
 * Who has an account, and who is in the app.
 *
 * Account facts only: the address, when it was made, whether it is
 * confirmed, and when the app was last open on it. Nothing here counts
 * anybody's brews or names their coffees, and that is a line, not an
 * omission — the privacy page tells people nobody else can read their log,
 * and a tally of it is a reading of it. See the Admin block in schema.sql.
 *
 * In the app now first, then most recently seen, then the people the app has
 * not seen at all. "Not seen" is not "never used it": the app only began
 * checking in with v1.18, so it means not opened since, and the line above
 * the list says so rather than leaving a row of them to look like sixteen
 * people who signed up and left.
 *
 * A row opens a notice to that one person, which is the thing most worth
 * doing from a list of people and saves finding them again in the composer.
 */
const WEEK_MS = 7 * 86_400_000

export function PeopleList({
  people,
  error,
  onWrite,
}: {
  /** Null until the first load. */
  people: Person[] | null
  error: string | null
  onWrite: (person: Person) => void
}) {
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (people === null) return <ListSkeleton rows={5} />

  const now = Date.now()
  const online = people.filter((p) => p.online).length
  const thisWeek = people.filter((p) => p.lastSeenAt && now - Date.parse(p.lastSeenAt) < WEEK_MS).length
  const unconfirmed = people.filter((p) => !p.confirmed).length
  const unseen = people.filter((p) => p.confirmed && !p.lastSeenAt).length

  const seenAt = (p: Person) => (p.lastSeenAt ? Date.parse(p.lastSeenAt) : 0)
  const sorted = [...people].sort((a, b) => Number(b.online) - Number(a.online) || seenAt(b) - seenAt(a))

  return (
    <>
      <section>
        <SectionHeading>At a glance</SectionHeading>
        <div className="rounded-lg bg-surface px-5 shadow-sm">
          <Row label="Accounts" value={people.length} />
          <Row label="In the app now" value={online} />
          <Row label="Opened it this week" value={thisWeek} />
          {unconfirmed > 0 && <Row label="Address not confirmed" value={unconfirmed} />}
        </div>
      </section>

      <section className="mt-9">
        <SectionHeading>Accounts</SectionHeading>
        {unseen > 0 && (
          <p className="mb-3 text-caption leading-relaxed text-muted">
            “Not seen yet” means not opened since v1.18, when the app began noting it.
          </p>
        )}
        <div className="rounded-lg bg-surface px-5 shadow-sm">
          {sorted.map((p) => (
            <button
              key={p.id}
              type="button"
              // Nobody to show it to: an unconfirmed address cannot sign in.
              disabled={!p.confirmed}
              aria-label={p.confirmed ? `Write a notice to ${p.email}` : `${p.email}, not confirmed`}
              onClick={() => onWrite(p)}
              className="flex w-full items-center gap-3 border-b border-hairline py-3 text-left last:border-b-0"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 truncate text-body text-ink">{p.email}</span>
                  {p.admin && <Tag>Admin</Tag>}
                  {p.internal && <Tag>Ours</Tag>}
                  {!p.confirmed && <Tag>Unconfirmed</Tag>}
                </span>
                <span className="mt-0.5 block text-caption text-muted">
                  {p.online
                    ? 'In the app now'
                    : p.lastSeenAt
                      ? `Opened ${ago(p.lastSeenAt, now)}`
                      : 'Not seen yet'}
                  {' · '}joined {formatDate(p.joinedAt)}
                </span>
              </span>
              {p.online && <OnlineDot />}
              {p.confirmed && <IconChevron className="h-4 w-4 shrink-0 text-faint" />}
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
