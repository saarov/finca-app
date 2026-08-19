import { registerSW } from 'virtual:pwa-register'
import { brewInProgress } from './brewSession'

/**
 * Keeping an installed app current.
 *
 * A home-screen PWA is not a page anyone reloads. iOS holds it in memory for
 * days, so on its own the service worker is only ever asked for a new build
 * when the OS finally evicts the app — and the launch that asks is still the
 * one that shows the old bundle, because the worker answers navigations from
 * its own cache before the answer arrives. Force-quitting twice was the only
 * reliable way to move a phone forward.
 *
 * So the worker is asked on every resume, and the answer is applied at the
 * next moment where a reload reads as the app starting rather than as the
 * screen being pulled out from under someone. Never mid-brew: the timer
 * survives a reload, but the pour does not survive being interrupted.
 */

/** Resumes arrive in bursts — the app switcher, the lock screen, a share sheet. */
const CHECK_THROTTLE_MS = 60_000
/** A phone left open on the counter all morning should still catch a deploy. */
const OPEN_CHECK_MS = 60 * 60_000
/**
 * How long after a launch or a resume a reload still passes for one. Past it
 * the user is reading or typing something, and the update waits for the next
 * time they come back.
 */
const SETTLED_MS = 10_000
/**
 * Loop insurance. If a build somehow always looks new — a worker that cannot
 * activate, a deploy caught mid-upload — the app must not spin on relaunch.
 */
const RELOAD_GAP_MS = 5 * 60_000
const RELOAD_KEY = 'update:appliedAt'

let apply: (() => Promise<void>) | null = null
/** A new build is installed and waiting for permission to take over. */
let waiting = false
let lastCheckAt = 0
/** A reload is unobtrusive until this moment. Pushed forward by every resume. */
let unobtrusiveUntil = Date.now() + SETTLED_MS

export function initAppUpdate(): void {
  if (!('serviceWorker' in navigator)) return

  const update = registerSW({
    immediate: true,
    // Prompt mode, not autoUpdate: a worker that claims the page the instant
    // it installs would swap the precache under a running brew, and the old
    // bundle's hashed assets are gone from the server by then.
    onNeedRefresh() {
      waiting = true
      applyWhenSafe()
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return

      const check = () => {
        // Offline there is nothing to find, only a failed fetch to log.
        if (!navigator.onLine) return
        if (Date.now() - lastCheckAt < CHECK_THROTTLE_MS) return
        lastCheckAt = Date.now()
        void registration.update().catch(() => {})
      }

      window.setInterval(check, OPEN_CHECK_MS)

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return
        unobtrusiveUntil = Date.now() + SETTLED_MS
        check()
        // A worker found by an earlier check is already installed and waiting;
        // this resume is its chance to take over.
        applyWhenSafe()
      })
    },
    onRegisterError() {
      // The running app is unaffected, and there is nothing the user can do.
    },
  })

  apply = () => update()
}

function applyWhenSafe(): void {
  if (!waiting || !apply) return
  // A hidden page has its reload deferred by the OS anyway. Better to let the
  // app come back running and update on the way in.
  if (document.hidden) return
  if (Date.now() > unobtrusiveUntil) return
  if (brewInProgress()) return
  if (appliedRecently()) return

  markApplied()
  // `waiting` deliberately stays true: this call hands over to the new worker
  // and the reload follows from that, so if the reload does not happen the
  // next resume should try again rather than sit on a build it never showed.
  void apply()
}

function appliedRecently(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOAD_KEY))
    return at > 0 && Date.now() - at < RELOAD_GAP_MS
  } catch {
    return false
  }
}

function markApplied(): void {
  try {
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // Private mode. Losing the guard costs nothing in the normal case: a
    // worker announces itself once per build, not once per check.
  }
}
