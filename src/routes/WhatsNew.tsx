import { Screen } from '../components/Screen'
import { RELEASES } from '../lib/releaseNotes'
import { formatVersion } from '../lib/format'

/**
 * What changed, release by release.
 *
 * Reads like the privacy notice rather than a changelog: whole sentences
 * about what is different for you, newest first. The version you are running
 * is marked, so the page also answers "have I got that yet".
 */
export function WhatsNew() {
  const running = formatVersion(__APP_VERSION__)

  return (
    <Screen title="What's new" subtitle="What has changed, and when" back="/settings">
      <div className="space-y-8 pb-4">
        {RELEASES.map((release) => (
          <section key={release.version}>
            {/* Not a Label: that utility uppercases, and "V1.0" is not how
                the version is written anywhere else. */}
            <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-hairline pb-2">
              <span className="font-display text-lead tracking-tight text-ink">
                {release.version}
              </span>
              <span className="tnum shrink-0 text-caption text-muted">
                {formatDate(release.date)}
              </span>
            </div>

            {release.version === running && (
              <p className="mb-3 text-caption text-good">This is the version you are running.</p>
            )}

            <ul className="space-y-3">
              {release.notes.map((note) => (
                <li key={note} className="text-body leading-relaxed text-muted">
                  {note}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Screen>
  )
}

/** `2026-08-19` -> `19 August 2026`. Spelled out, because it is read once. */
function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}
