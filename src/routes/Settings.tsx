import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Screen } from '../components/Screen'
import { FincaMark } from '../components/FincaMark'
import { Button, Chip, ErrorNote, Field, Label, Row, SectionHeading, TextInput } from '../components/ui'
import { useAuth } from '../lib/auth'
import { deleteAccount, getProfile, saveProfile } from '../lib/db'
import { formatVersion } from '../lib/format'
import { useGrindFormat } from '../lib/grindFormat'
import type { GrindFormat } from '../lib/types'
import {
  START_DELAY_OPTIONS,
  useStartDelay,
  useTheme,
  type ThemePreference,
} from '../lib/theme'

const GRIND_FORMATS: { id: GrindFormat; label: string }[] = [
  { id: 'numbers', label: 'Numbers' },
  { id: 'words', label: 'Words' },
]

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

  const { format: grindFormat, setFormat: setGrindFormat } = useGrindFormat()
  const [grinder, setGrinder] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  useEffect(() => {
    let active = true
    getProfile()
      .then((profile) => {
        if (active && profile) setGrinder(profile.default_grinder ?? '')
      })
      .catch(() => {
        // A missing profile is normal; it is created on first save.
      })
    return () => {
      active = false
    }
  }, [])

  const persistGrinder = async () => {
    setError(null)
    try {
      await saveProfile({ default_grinder: grinder.trim() || null })
      setSaved(true)
      window.setTimeout(() => setSaved(false), 1800)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save that.')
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

      <section className="mt-9">
        <SectionHeading>Grinder</SectionHeading>
        <Field label="Name" hint="Shown as a reminder of what your grind numbers refer to.">
          <TextInput
            value={grinder}
            placeholder="Niche Zero"
            onChange={(e) => setGrinder(e.target.value)}
            onBlur={persistGrinder}
          />
        </Field>
        {saved && <p className="mt-2 text-caption text-accent">Saved</p>}

        {/* Under the grinder's name because it is a fact about the grinder:
            some have a numbered scale, some are set by feel. */}
        <div className="mt-5">
          <span className="label">Grind settings</span>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {GRIND_FORMATS.map((option) => (
              <Chip
                choice
                key={option.id}
                selected={grindFormat === option.id}
                onClick={() => {
                  setGrindFormat(option.id).catch((e: unknown) =>
                    setError(e instanceof Error ? e.message : 'Could not save that.'),
                  )
                }}
              >
                {option.label}
              </Chip>
            ))}
          </div>
          <p className="mt-2 text-caption leading-relaxed text-muted">
            {grindFormat === 'numbers'
              ? 'A number on your grinder’s scale, typed on a number pad. Each coffee charts its ratings against it.'
              : 'Anything you like — “medium-fine”, “2 turns”. Without numbers there is no dial-in chart.'}
          </p>
        </div>
        {error && (
          <div className="mt-3">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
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
            an invitation that promises a team nobody has is worse than none. */}
        <p className="mt-3 text-caption leading-relaxed text-muted">
          Found something broken, want it to do something it does not, or just have a thought about
          it? Send me a message — it goes to me, and I read all of them.
        </p>

        <Link to="/privacy" className="mt-0.5 block py-2.5 text-caption text-accent">
          What Finca keeps about you
        </Link>
      </section>
    </Screen>
  )
}
