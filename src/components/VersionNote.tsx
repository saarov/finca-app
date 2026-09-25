import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatVersion } from '../lib/format'
import { RELEASES } from '../lib/releaseNotes'
import { IconChevron } from './Icons'

/**
 * "You are on a new version — here is what changed."
 *
 * The update machinery in `lib/appUpdate.ts` is deliberately silent: a new
 * build installs itself and takes over at the next moment a reload passes for
 * a launch, which is the whole point — nobody should have to agree to an
 * update on a phone. The cost of that is that the app improves invisibly.
 * Someone can be three releases along and never know the notes exist, because
 * the only door to them is a link in Settings that answers a question they had
 * no reason to ask.
 *
 * So the app says it once, and only once, per version.
 *
 * ## Once means once, even if it is missed
 *
 * The version is written to storage the moment the pill is *shown*, not when
 * it is dismissed. Recording it on dismissal would mean a phone locked during
 * those ten seconds sees the same note again on the next launch, and again
 * after that — an announcement that will not take no for an answer is worse
 * than one that is occasionally missed. The notes never actually go anywhere:
 * Settings carries the version and the link beside it, permanently.
 *
 * For the same reason the countdown is not paused while the tab is hidden.
 * It could be, but it would buy very little: the reload that produces a new
 * version only happens on a visible tab within ten seconds of a launch or a
 * resume, so the pill appears at a moment somebody is demonstrably looking at
 * the screen.
 *
 * ## What it will not announce
 *
 * A first run on a phone, because "what's new" to somebody who has never seen
 * the old one is just the app. A version with no entry in `RELEASES`, because
 * the pill promises a page and that page would not mention it. And a version
 * older than the one last seen, which is a rollback rather than an update —
 * `RELEASES` is newest-first, so a higher index is an older release.
 */

const SEEN_KEY = 'finca:versionSeen'
/** Long enough to read one line and decide; short enough not to be furniture. */
const VISIBLE_MS = 10_000
/** The length of `toast-out`, so the pill finishes leaving as React drops it. */
const LEAVE_MS = 260

/**
 * Decided once per page, not once per mount.
 *
 * The decision has a side effect — it writes the version down — so asking
 * twice would answer "nothing new" the second time. That happens routinely:
 * StrictMode runs every effect twice in development, and signing out and back
 * in unmounts and remounts this. `settled` is separate from the memo so that
 * StrictMode's mount/unmount/mount still shows the pill, while a genuine
 * second appearance in the same session does not.
 */
let decided: string | null | undefined
let settled = false

function versionToAnnounce(): string | null {
  if (settled) return null
  if (decided === undefined) decided = decide()
  return decided
}

function decide(): string | null {
  const running = formatVersion(__APP_VERSION__)

  let seen: string | null
  try {
    seen = localStorage.getItem(SEEN_KEY)
    // Written before anything is shown, and before the reasons not to show it
    // are considered — a first run has to be recorded too, or the next release
    // would look like a first run all over again.
    localStorage.setItem(SEEN_KEY, running)
  } catch {
    // Private mode, or storage denied. A note that cannot be written down is a
    // note that returns every launch, so it is better not to start.
    return null
  }

  if (seen === null || seen === running) return null

  const now = RELEASES.findIndex((r) => r.version === running)
  const then = RELEASES.findIndex((r) => r.version === seen)
  if (now === -1) return null
  if (then !== -1 && now > then) return null

  return running
}

/**
 * Lives in App's fixed stack with the toast and the status banner, so the
 * three can never land on top of each other. It is the only one of them that
 * takes a tap, hence `pointer-events-auto` against the stack's `none`.
 */
export function VersionNote() {
  const navigate = useNavigate()
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    const announce = versionToAnnounce()
    if (!announce) return
    setVersion(announce)
    const timer = window.setTimeout(() => {
      settled = true
      setVersion(null)
    }, VISIBLE_MS)
    return () => window.clearTimeout(timer)
  }, [])

  if (!version) return null

  return (
    <div role="status" aria-live="polite" className="pointer-events-auto">
      <button
        type="button"
        onClick={() => {
          settled = true
          setVersion(null)
          navigate('/whats-new')
        }}
        // The exit is timed off VISIBLE_MS rather than written into a utility,
        // so the ten seconds is stated once. Same two keyframes as the toast:
        // this is the same kind of object and should arrive the same way.
        style={{
          animation: `toast-in var(--duration-base) var(--ease-spring) both, toast-out ${LEAVE_MS}ms var(--ease-out) ${
            VISIBLE_MS - LEAVE_MS
          }ms both`,
        }}
        className="press flex max-w-full items-center gap-2.5 rounded-full bg-ink py-2.5 pl-4 pr-3 shadow-lg"
      >
        {/* The pill inverts with the theme — `--ink` is the page's text colour,
            so it is near-black on bone and bone on near-black — which rules out
            `--accent` as the dot: it tracks the theme too, and would be a warm
            mid tone on a warm light pill. This is the light theme's terracotta
            pinned as a literal, which measures 3.7:1 and 4.0:1 against the two
            faces the pill actually has. The toast's tick is fixed for exactly
            the same reason. */}
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: '#b5552a' }} aria-hidden="true" />
        <span className="truncate text-small font-medium text-ground">
          Updated to {version} — what's new
        </span>
        <IconChevron className="h-4 w-4 shrink-0 text-ground/60" />
      </button>
    </div>
  )
}
