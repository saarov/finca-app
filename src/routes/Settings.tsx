import { useEffect, useState } from 'react'
import { Screen } from '../components/Screen'
import { FincaMark } from '../components/FincaMark'
import { Button, Chip, ErrorNote, Field, Label, Row, SectionHeading, TextInput } from '../components/ui'
import { useAuth } from '../lib/auth'
import { getProfile, saveProfile } from '../lib/db'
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
  const { preference, setPreference } = useTheme()
  const { startDelayS, setStartDelayS } = useStartDelay()

  const [grinder, setGrinder] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
        <p className="mb-3 text-[0.8125rem] leading-relaxed text-faint">
          A count-in after pressing Start, so the kettle can be in hand before the clock runs.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {START_DELAY_OPTIONS.map((seconds) => (
            <Chip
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
        {saved && <p className="mt-2 text-[0.8125rem] text-accent">Saved</p>}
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
      </section>

      <section className="mt-10 border-t border-hairline pt-6">
        <Label>About</Label>

        <p className="mt-3 flex items-baseline gap-2 font-display text-[1.0625rem] tracking-tight text-ink">
          Finca
          <FincaMark className="h-[0.83em] shrink-0 translate-y-[0.04em]" />
        </p>
        <p className="mt-1 text-[0.875rem] text-muted">Finca — Spanish for coffee farm.</p>
        <p className="mt-1 text-[0.875rem] text-muted">
          Made by Saar Ovadia ·{' '}
          <a
            href="https://instagram.com/saar.ov"
            target="_blank"
            rel="noreferrer noopener"
            className="text-accent"
          >
            @saar.ov
          </a>
        </p>

        <p className="mt-4 text-[0.8125rem] leading-relaxed text-faint">
          Coffees, bags and brews are stored in your own Supabase project and are readable only by
          this account. Sign in on any device to see the same journal.
        </p>
      </section>
    </Screen>
  )
}
