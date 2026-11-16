import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { NoticeComposer, EMPTY_DRAFT, type Draft } from '../components/admin/NoticeComposer'
import { PeopleList } from '../components/admin/PeopleList'
import { SentNotices } from '../components/admin/SentNotices'
import { WorkLineup } from '../components/admin/WorkLineup'
import { Screen } from '../components/Screen'
import { Chip, Loading } from '../components/ui'
import { loadPeople, loadSent, type Person, type SentNotice } from '../lib/admin'
import { useIsAdmin } from '../lib/adminAccess'

/**
 * The owner's screen: send a notice, see who has opened it, see who is here.
 *
 * It does from a phone what `npm run notify` does from the Mac, through the
 * same database function, and adds the one thing the script cannot do at a
 * glance, which is show who is in the app at this moment.
 *
 * ## Who can open it
 *
 * Nobody is kept out by this file. An account that is not an admin is sent
 * home below, but that is manners: every request the screen makes is checked
 * again on the server, on each call, against a table no signed-in account
 * can write to (schema.sql, "Admin"). The whole screen is `React.lazy`, so
 * none of it is in the bundle everybody else's phone downloads.
 *
 * ## Sections
 *
 * Three: Notices, People, and Work (the café's coffees, lib/work.ts). Another is a component under
 * `components/admin/`, an entry in `SECTIONS`, and a branch in the render
 * below. What a section may show is the question to settle first: this
 * screen reads accounts and notices and deliberately nothing of anyone's
 * journal (see `PeopleList`).
 *
 * ## Kept fresh, not kept
 *
 * Both lists are re-read every 30 seconds while the screen is in front, the
 * same beat the phones check in on, because "who is online" and "who has
 * seen it" are the two things here that change without being touched. A
 * re-read replaces what is on screen only when it succeeds: a dropped
 * request should not blank a list that was right a moment ago. Nothing is
 * cached past the page (see `lib/admin.ts`).
 */

const SECTIONS = [
  { id: 'notices', label: 'Notices' },
  { id: 'people', label: 'People' },
  { id: 'work', label: 'Work' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

const REFRESH_MS = 30_000

export function Admin() {
  const admin = useIsAdmin()

  if (admin === null) {
    return (
      <Screen title="Admin" back="/settings">
        <Loading label="" />
      </Screen>
    )
  }
  if (!admin) return <Navigate to="/" replace />
  return <AdminScreen />
}

function AdminScreen() {
  const [section, setSection] = useState<SectionId>('notices')
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [people, setPeople] = useState<Person[] | null>(null)
  const [sent, setSent] = useState<SentNotice[] | null>(null)
  const [peopleError, setPeopleError] = useState<string | null>(null)
  const [sentError, setSentError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    // Separately, so one failing does not take the other's answer with it.
    await Promise.all([
      loadPeople().then(
        (next) => {
          setPeople(next)
          setPeopleError(null)
        },
        // Kept, but only shown while there is no list to show instead (see
        // the render): over one that loaded a minute ago, a failed refresh
        // is not worth an error.
        (e: unknown) => setPeopleError(e instanceof Error ? e.message : 'Could not load the accounts.'),
      ),
      loadSent().then(
        (next) => {
          setSent(next)
          setSentError(null)
        },
        (e: unknown) => setSentError(e instanceof Error ? e.message : 'Could not load what has been sent.'),
      ),
    ])
  }, [])

  useEffect(() => {
    void refresh()
    const tick = () => {
      if (!document.hidden) void refresh()
    }
    const interval = window.setInterval(tick, REFRESH_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [refresh])

  const online = people?.filter((p) => p.online).length ?? 0

  return (
    <Screen
      title="Admin"
      back="/settings"
      subtitle={people ? `${people.length} accounts · ${online} in the app now` : undefined}
    >
      <div className="mb-7 flex flex-wrap gap-1.5" role="group" aria-label="Section">
        {SECTIONS.map((s) => (
          <Chip choice key={s.id} selected={section === s.id} onClick={() => setSection(s.id)}>
            {s.label}
          </Chip>
        ))}
      </div>

      {section === 'notices' ? (
        <>
          <NoticeComposer
            people={people}
            draft={draft}
            onDraft={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            onSent={() => {
              setDraft(EMPTY_DRAFT)
              void refresh()
            }}
          />
          <SentNotices sent={sent} error={sent === null ? sentError : null} onChanged={() => void refresh()} />
        </>
      ) : section === 'work' ? (
        <WorkLineup people={people} onPeopleChanged={() => void refresh()} />
      ) : (
        <PeopleList
          people={people}
          error={people === null ? peopleError : null}
          onWrite={(person) => {
            setDraft((prev) => ({ ...prev, who: 'chosen', chosen: [person.id] }))
            setSection('notices')
            window.scrollTo({ top: 0 })
          }}
        />
      )}
    </Screen>
  )
}
