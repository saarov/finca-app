import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { FincaMark } from '../components/FincaMark'
import { Button, Chip, ErrorNote, Field, Label, Row, SectionHeading, Switch, TextInput } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useIsAdmin } from '../lib/adminAccess'
import { setWorkMode, useWorkMode, useWorksHere } from '../lib/work'
import { IconChevron } from '../components/Icons'
import { deleteAccount } from '../lib/db'
import { GrindersSettings } from '../components/GrindersSettings'
import { ScaleSettings } from '../components/ScaleSettings'
import { MachineSettings } from '../components/MachineSettings'
import { nativeApp } from '../lib/native'
import { formatVersion } from '../lib/format'
import {
  START_DELAY_OPTIONS,
  useStartDelay,
  useTheme,
  type ThemePreference,
} from '../lib/theme'

const THEMES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'Match device' },
  { id: 'light', label: 'Paper' },
  { id: 'dark', label: 'Ink' },
]

export function Settings() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { preference, setPreference } = useTheme()
  const { startDelayS, setStartDelayS } = useStartDelay()
  const admin = useIsAdmin()
  const worksHere = useWorksHere()
  const work = useWorkMode()


  // Typed out in full rather than a second tap. Everything here goes at once
  // and none of it comes back, so the confirmation should cost more than a
  // reflex — and should be impossible to hit by accident on a phone.
  const [erasing, setErasing] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [eraseError, setEraseError] = useState<string | null>(null)

  const erase = async () => {
    setBusy(true)
    setEraseError(null)
    try {
      await deleteAccount()
      await signOut()
      navigate('/', { replace: true })
    } catch (e: unknown) {
      setEraseError(e instanceof Error ? e.message : 'Could not delete the account.')
      setBusy(false)
    }
  }

  return (
    <Screen title="Settings" back="/">
      <section>
        <SectionHeading>Appearance</SectionHeading>
        <div className="flex flex-wrap gap-1.5">
          {THEMES.map((theme) => (
            <Chip
              choice
              key={theme.id}
              selected={preference === theme.id}
              onClick={() => setPreference(theme.id)}
            >
              {theme.label}
            </Chip>
          ))}
        </div>
      </section>

      {/* Only for whoever works at the café (lib/work.ts). Not shown while
          the question is out, so it never flashes up for anybody else. */}
      {worksHere && (
        <section className="mt-9">
          <SectionHeading>Work</SectionHeading>
          <div className="flex items-start justify-between gap-4 rounded-lg bg-surface px-5 py-4 shadow-sm">
            <span className="min-w-0">
              <span className="block text-body font-semibold text-ink">Work mode</span>
              <span className="mt-0.5 block text-caption leading-relaxed text-muted">
                Unico’s coffees and their V60 recipes on the Brew tab. Nothing brewed is saved.
              </span>
            </span>
            <Switch checked={work} label="Work mode" onChange={setWorkMode} />
          </div>
        </section>
      )}

      <section className="mt-9">
        <SectionHeading>Start delay</SectionHeading>
        <p className="mb-3 text-caption leading-relaxed text-muted">
          A count-in after pressing Start, so the kettle can be in hand before the clock runs.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {START_DELAY_OPTIONS.map((seconds) => (
            <Chip
              choice
              key={seconds}
              selected={startDelayS === seconds}
              onClick={() => setStartDelayS(seconds)}
            >
              {seconds === 0 ? 'None' : `${seconds}s`}
            </Chip>
          ))}
        </div>
      </section>

      <section id="scale" className="mt-9 scroll-mt-24">
        <SectionHeading>Scale</SectionHeading>
        <ScaleSettings />
      </section>

      {/* Only in the iOS app: nothing else can reach the machine, and the app
          is the owner's alone, so a section about one espresso machine in
          everybody's Settings would be an advert for something they cannot
          use. */}
      {nativeApp() && (
        <section id="machine" className="mt-9 scroll-mt-24">
          <SectionHeading>Espresso machine</SectionHeading>
          <MachineSettings />
        </section>
      )}

      <section id="grinders" className="mt-9 scroll-mt-24">
        <SectionHeading>Grinders</SectionHeading>
        <GrindersSettings />
      </section>

      <section className="mt-9">
        <SectionHeading>Account</SectionHeading>
        <div className="rounded-lg bg-surface px-5 shadow-sm">
          <Row label="Signed in as" value={user?.email ?? '—'} />
        </div>
        <Button variant="danger" full className="mt-4" onClick={signOut}>
          Sign out
        </Button>

        {erasing ? (
          <div className="mt-4 rounded-sm border border-danger/35 p-4">
            <p className="text-sm leading-relaxed text-muted">
              This deletes your account, every brew, coffee and bag, and every photo. It happens
              immediately and cannot be undone.
            </p>
            <div className="mt-3">
              <Field label="Type DELETE to confirm">
                <TextInput
                  value={typed}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </Field>
            </div>
            {eraseError && (
              <div className="mt-3">
                <ErrorNote>{eraseError}</ErrorNote>
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Button
                onClick={() => {
                  setErasing(false)
                  setTyped('')
                  setEraseError(null)
                }}
                disabled={busy}
              >
                Keep it
              </Button>
              <Button variant="danger" onClick={erase} disabled={busy || typed.trim() !== 'DELETE'}>
                {busy ? 'Deleting…' : 'Delete everything'}
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setErasing(true)}
            // Bordered rather than bare text, so it reads as a control — but
            // in a hairline and at the smaller size, so it stays quieter than
            // Sign out above it. The weight should match the consequence, and
            // the consequence is only reached after typing DELETE.
            className="press mt-4 block w-full rounded-sm border border-danger/30 py-2.5 text-center text-caption font-medium text-danger"
          >
            Delete my account and everything in it
          </button>
        )}
      </section>

      {/* The way in to the owner's screen, for the one account that has it.
          Not shown while the question is still out, so it never flashes up
          for anybody else. Hiding it is not what protects the screen: see
          lib/adminAccess.ts. */}
      {admin && (
        <section className="mt-9">
          <SectionHeading>Admin</SectionHeading>
          <Link to="/admin" className="press flex items-center gap-3 rounded-lg bg-surface px-5 py-4 shadow-sm">
            <span className="min-w-0 flex-1">
              <span className="block text-body font-semibold text-ink">Notices and people</span>
              <span className="mt-0.5 block text-caption text-muted">
                Send a note to the app, and see who is in it.
              </span>
            </span>
            <IconChevron className="h-4 w-4 shrink-0 text-faint" />
          </Link>
        </section>
      )}

      <section className="mt-10 border-t border-hairline pt-6">
        <Label>About</Label>

        <p className="mt-3 flex items-baseline gap-2 font-display text-lead tracking-tight text-ink">
          Finca
          <FincaMark className="h-[0.83em] shrink-0 translate-y-[0.04em]" />
        </p>
        <p className="mt-1 text-small text-muted">Finca — Spanish for coffee farm.</p>
        <p className="mt-1 text-small text-muted">
          Made by Saar Ovadia ·{' '}
          <a
            href="https://instagram.com/saar.ov"
            target="_blank"
            rel="noreferrer noopener"
            className="-my-3 inline-block py-3 text-accent"
          >
            @saar.ov
          </a>
        </p>

        {/* The build sits next to the version because this is a PWA: a phone
            can still be running a service worker from an older deploy, and a
            bug report needs to say which one. */}
        <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-caption">
          <span className="tnum text-faint">
            {formatVersion(__APP_VERSION__)} · build {__APP_BUILD__}
          </span>
          <Link to="/whats-new" className="-my-3 inline-block py-3 text-accent">
            What's new?
          </Link>
        </p>

        <p className="mt-4 text-caption leading-relaxed text-muted">
          Coffees, bags and brews are stored on Finca's own server and are readable only by this
          account. Sign in on any device to see the same journal.
        </p>

        {/* Named as a person rather than a support address, because it is one:
            an invitation that promises a team nobody has is worse than none.
            dev@ forwards to the owner's own inbox, the same way replies to
            hello@ do (supabase/functions/forward-reply). The draft it opens
            carries the version and build, which is the first thing a bug
            report needs and the last thing anybody thinks to include. */}
        <p className="mt-3 text-caption leading-relaxed text-muted">
          Found something broken, want it to do something it does not, or have a question? Write
          to{' '}
          <a
            href={`mailto:dev@fincacafe.casa?body=${encodeURIComponent(
              `\n\n—\nFinca ${formatVersion(__APP_VERSION__)} · build ${__APP_BUILD__}`,
            )}`}
            className="-my-3 inline-block py-3 text-accent"
          >
            dev@fincacafe.casa
          </a>{' '}
          — it comes straight to me, and I read all of them.
        </p>

        <Link to="/privacy" className="mt-0.5 block py-2.5 text-caption text-accent">
          What Finca keeps about you
        </Link>
      </section>
    </Screen>
  )
}
