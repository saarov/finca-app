import { useState } from 'react'
import {
  BODY_MAX,
  DESTINATIONS,
  LIFETIMES,
  LINK_LABEL_MAX,
  TITLE_MAX,
  defaultLifetime,
  everyone,
  expiryFor,
  previewNotice,
  sendNotice,
  type Lifetime,
  type Outgoing,
  type Person,
  type Reach,
} from '../../lib/admin'
import { toast } from '../../lib/toast'
import { IconCheck } from '../Icons'
import { DEFAULT_LINK_LABEL, NoticeContent } from '../NoticeContent'
import { Sheet } from '../Sheet'
import { Button, Chip, ErrorNote, Field, SectionHeading, TextInput } from '../ui'
import { ChoiceGroup, OnlineDot, Tag } from './bits'

/**
 * Writing a notice and sending it.
 *
 * The same two choices `npm run notify` insists on are insisted on here, and
 * for the same reason: who it goes to and how far it reaches have no default.
 * The wrong one is the mistake that matters — a note meant for one person on
 * sixteen phones, or one meant for whoever is brewing this minute turning up
 * for somebody tomorrow — and a form that arrived with "Everyone" already
 * pressed would make that mistake the path of least resistance.
 *
 * Nothing is sent from this form. Its button asks the server who would get
 * the notice this instant and opens a sheet that says so, with the notice
 * drawn as the phone will draw it, and the send is in that sheet. That is the
 * script's dry run, made the only road to a send rather than a habit to keep.
 *
 * The draft is held by the screen, not here, so looking something up under
 * People and coming back does not cost what was typed.
 */

export interface Draft {
  title: string
  body: string
  /** A path from `DESTINATIONS`, or null for a notice with no button. */
  link: string | null
  linkLabel: string
  who: 'everyone' | 'chosen' | null
  chosen: string[]
  reach: Reach | null
  /** Null follows the reach: see `defaultLifetime`. */
  lifetime: Lifetime | null
}

export const EMPTY_DRAFT: Draft = {
  title: '',
  body: '',
  link: null,
  linkLabel: '',
  who: null,
  chosen: [],
  reach: null,
  lifetime: null,
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function NoticeComposer({
  people,
  draft,
  onDraft,
  onSent,
}: {
  /** Null until the account list has loaded. */
  people: Person[] | null
  draft: Draft
  onDraft: (patch: Partial<Draft>) => void
  onSent: () => void
}) {
  const [review, setReview] = useState<{ notice: Outgoing; ids: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // An unconfirmed address cannot sign in, so it is not offered. Our own
  // accounts are, by name only: that is how a notice is tried before it goes
  // to anyone else.
  const selectable = (people ?? []).filter((p) => p.confirmed)
  const recipients =
    draft.who === 'everyone'
      ? everyone(people ?? [])
      : draft.who === 'chosen'
        ? selectable.filter((p) => draft.chosen.includes(p.id))
        : []
  const lifetime = draft.lifetime ?? (draft.reach ? defaultLifetime(draft.reach) : null)

  const missing: string[] = []
  if (!draft.title.trim()) missing.push('a title')
  if (!draft.body.trim()) missing.push('a message')
  if (!draft.who) missing.push('who it goes to')
  else if (draft.who === 'chosen' && recipients.length === 0) missing.push('at least one person')
  if (!draft.reach) missing.push('when they see it')

  const build = (): Outgoing | null => {
    if (!draft.reach || !draft.who || !lifetime) return null
    return {
      title: draft.title.trim(),
      body: draft.body.trim(),
      link: draft.link,
      linkLabel: draft.link ? draft.linkLabel.trim() || null : null,
      reach: draft.reach,
      audience: draft.who === 'everyone' ? 'everyone' : 'selected',
      recipients: recipients.map((p) => p.id),
      expiresAt: expiryFor(lifetime),
    }
  }

  const openReview = async () => {
    const notice = build()
    if (!notice) return
    setBusy(true)
    setError(null)
    try {
      setReview({ notice, ids: await previewNotice(notice) })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not check who would get it.')
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    if (!review || !lifetime) return
    setBusy(true)
    setError(null)
    try {
      // The clock starts now, not when the sheet was opened: an hour is
      // counted from the send, however long the reading took.
      const sent = await sendNotice({ ...review.notice, expiresAt: expiryFor(lifetime) })
      if (sent.recipients.length === 0) {
        setError('Nobody chosen was still in the app, so nothing was sent.')
        setReview({ ...review, ids: [] })
        return
      }
      toast(`Sent to ${sent.recipients.length}`)
      setReview(null)
      onSent()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not send it.')
    } finally {
      setBusy(false)
    }
  }

  const toggle = (id: string) =>
    onDraft({ chosen: draft.chosen.includes(id) ? draft.chosen.filter((x) => x !== id) : [...draft.chosen, id] })

  const onlineNow = recipients.filter((p) => p.online).length
  const everyoneCount = everyone(people ?? []).length

  return (
    <section>
      <SectionHeading>New notice</SectionHeading>

      <div className="space-y-6">
        <Field label="Title" trailing={`${draft.title.length}/${TITLE_MAX}`}>
          <TextInput
            value={draft.title}
            maxLength={TITLE_MAX}
            placeholder="A few words"
            onChange={(e) => onDraft({ title: e.target.value })}
          />
        </Field>

        <Field
          label="Message"
          trailing={`${draft.body.length}/${BODY_MAX}`}
          hint="Plain text. A blank line starts a new paragraph."
        >
          <textarea
            rows={4}
            value={draft.body}
            maxLength={BODY_MAX}
            placeholder="What you want them to know."
            onChange={(e) => onDraft({ body: e.target.value })}
            className="block w-full resize-none rounded-sm border border-hairline bg-surface px-4 py-3 text-ink shadow-xs transition-shadow placeholder:text-faint focus:shadow-sm"
          />
        </Field>

        <div>
          <ChoiceGroup label="Button">
            <Chip choice selected={draft.link === null} onClick={() => onDraft({ link: null })}>
              Just “Got it”
            </Chip>
            {DESTINATIONS.map((d) => (
              <Chip choice key={d.path} selected={draft.link === d.path} onClick={() => onDraft({ link: d.path })}>
                {d.name}
              </Chip>
            ))}
          </ChoiceGroup>
          {draft.link && (
            <div className="mt-3">
              <Field label="What the button says" trailing={`${draft.linkLabel.length}/${LINK_LABEL_MAX}`}>
                <TextInput
                  value={draft.linkLabel}
                  maxLength={LINK_LABEL_MAX}
                  placeholder={DEFAULT_LINK_LABEL}
                  onChange={(e) => onDraft({ linkLabel: e.target.value })}
                />
              </Field>
            </div>
          )}
        </div>

        <div>
          <ChoiceGroup label="Who">
            <Chip choice selected={draft.who === 'everyone'} onClick={() => onDraft({ who: 'everyone' })}>
              {people ? `Everyone (${everyoneCount})` : 'Everyone'}
            </Chip>
            <Chip choice selected={draft.who === 'chosen'} onClick={() => onDraft({ who: 'chosen' })}>
              Choose people
            </Chip>
          </ChoiceGroup>
          {draft.who === 'chosen' && (
            <div className="mt-3 rounded-lg bg-surface px-5 shadow-sm">
              {selectable.map((p) => {
                const on = draft.chosen.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(p.id)}
                    className="flex w-full items-center gap-3 border-b border-hairline py-3 text-left last:border-b-0"
                  >
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-(--duration-tap) ${
                        on ? 'border-transparent bg-accent-fill text-on-accent' : 'border-hairline bg-raised'
                      }`}
                    >
                      {on && <IconCheck className="h-3.5 w-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-body text-ink">{p.email}</span>
                    {p.internal && <Tag>Ours</Tag>}
                    {p.online && <OnlineDot />}
                  </button>
                )
              })}
              {people && selectable.length === 0 && (
                <p className="py-3 text-caption text-muted">Nobody has a confirmed account yet.</p>
              )}
            </div>
          )}
        </div>

        <ChoiceGroup
          label="When they see it"
          hint={
            draft.reach === 'all'
              ? 'Whoever is away sees it the next time they open Finca.'
              : draft.reach === 'online'
                ? 'Only whoever has Finca open right now. Anyone away never sees it, however soon they come back.'
                : undefined
          }
        >
          <Chip choice selected={draft.reach === 'all'} onClick={() => onDraft({ reach: 'all' })}>
            Whenever they open it
          </Chip>
          <Chip choice selected={draft.reach === 'online'} onClick={() => onDraft({ reach: 'online' })}>
            Only if in the app now
          </Chip>
        </ChoiceGroup>

        {draft.reach && (
          <ChoiceGroup label="Stops showing after">
            {LIFETIMES.map((l) => (
              <Chip choice key={l.id} selected={lifetime === l.id} onClick={() => onDraft({ lifetime: l.id })}>
                {l.label}
              </Chip>
            ))}
          </ChoiceGroup>
        )}

        {error && !review && <ErrorNote>{error}</ErrorNote>}

        <div>
          <Button
            variant="primary"
            full
            className="py-3.5"
            disabled={busy || !people || missing.length > 0}
            onClick={openReview}
          >
            {busy && !review ? 'Checking…' : 'Review'}
          </Button>
          {/* A disabled button that does not say why is a puzzle. */}
          <p className="mt-2.5 text-center text-caption text-muted" aria-live="polite">
            {missing.length > 0
              ? `Still needs ${missing.join(', ')}.`
              : `${plural(recipients.length, 'person', 'people')} chosen, ${onlineNow} in the app now. Nothing is sent until you confirm.`}
          </p>
        </div>
      </div>

      <Sheet
        open={review !== null}
        title="Send this notice?"
        onClose={() => {
          setReview(null)
          setError(null)
        }}
      >
        {review && (
          <div className="space-y-5">
            <div>
              <span className="label">As it will appear</span>
              {/* Inert: it is a picture of the sheet, and its buttons are not
                  to be pressed here. Drawn by the sheet's own component, so it
                  cannot drift from what a phone shows.

                  Its buttons are faded, and only they are. At full strength
                  the picture's "Got it" was the same filled button as the
                  real Send beneath it, and the nearer of the two to a thumb
                  coming up the screen; the words stay at full strength
                  because they are the thing being checked. */}
              <div inert className="mt-2 rounded-lg bg-surface p-5 shadow-sm [&_button]:opacity-45 [&_button]:shadow-none">
                <h3 className="mb-4 font-display text-title tracking-tight text-ink">{review.notice.title}</h3>
                <NoticeContent
                  body={review.notice.body}
                  link={review.notice.link}
                  linkLabel={review.notice.linkLabel}
                  onFollow={() => {}}
                  onDismiss={() => {}}
                />
              </div>
            </div>

            <p className="text-body leading-relaxed text-ink">
              <Verdict notice={review.notice} ids={review.ids} people={people ?? []} lifetime={lifetime} />
            </p>

            {review.ids.length > 0 && (
              <ul className="rounded-lg bg-surface px-5 shadow-sm">
                {review.ids.map((id) => {
                  const p = people?.find((x) => x.id === id)
                  return (
                    <li key={id} className="flex items-center gap-3 border-b border-hairline py-2.5 last:border-b-0">
                      <span className="min-w-0 flex-1 truncate text-small text-ink">{p?.email ?? 'An account'}</span>
                      {p?.online && <OnlineDot />}
                    </li>
                  )
                })}
              </ul>
            )}

            {error && <ErrorNote>{error}</ErrorNote>}

            <div className="space-y-2.5">
              <Button
                variant="primary"
                full
                className="py-3.5"
                disabled={busy || review.ids.length === 0}
                onClick={send}
              >
                {busy ? 'Sending…' : `Send to ${plural(review.ids.length, 'person', 'people')}`}
              </Button>
              <Button
                variant="quiet"
                full
                disabled={busy}
                onClick={() => {
                  setReview(null)
                  setError(null)
                }}
              >
                Keep editing
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  )
}

/** In a sentence or two: who gets it, when, and for how long. */
function Verdict({
  notice,
  ids,
  people,
  lifetime,
}: {
  notice: Outgoing
  ids: string[]
  people: Person[]
  lifetime: Lifetime | null
}) {
  const ends =
    lifetime === 'never' || lifetime === null
      ? 'It keeps until it is seen.'
      : `It stops showing after ${LIFETIMES.find((l) => l.id === lifetime)?.label ?? 'a while'}.`

  if (notice.reach === 'online') {
    const away = notice.recipients.length - ids.length
    if (ids.length === 0) {
      return <>Nobody chosen is in the app right now, so there is nobody to send it to.</>
    }
    return (
      <>
        Goes to the {plural(ids.length, 'person', 'people')} in the app right now.
        {away > 0 && ` The other ${away} chosen never see it.`} {ends}
      </>
    )
  }

  // Three cases, because the general sentence reads badly at either end:
  // "0 in the app now, who see it within half a minute" is about nobody.
  const online = ids.filter((id) => people.find((p) => p.id === id)?.online).length
  const all = plural(ids.length, 'person', 'people')
  return (
    <>
      {online === 0
        ? `Goes to ${all}, when they next open Finca. None of them is in the app right now.`
        : online === ids.length
          ? `Goes to ${all}, all in the app right now.`
          : `Goes to ${all}: ${online} in the app right now, the other ${ids.length - online} when they next open Finca.`}{' '}
      {ends}
    </>
  )
}
