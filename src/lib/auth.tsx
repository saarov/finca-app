import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, isConfigured } from './supabase'
import { cacheOwner, forgetAll, setCacheOwner } from './readCache'
import { forgetCachedPhotos, forgetPhotoUrls } from './storage'
import { forgetGrinderScale } from './brewSuggest'
import { publishGrinders } from './grinders'
import { forgetBrewSession } from './brewSession'
import { forgetScaleCurve } from './scaleSession'
import { countPending } from './queue'
import { flushQueue } from './sync'

interface AuthValue {
  session: Session | null
  user: User | null
  loading: boolean
  /**
   * True from the moment a reset link is opened until a new password is set.
   * The link signs the user in, so without this the app would simply drop
   * them on the Brew screen — apparently fine, still unable to log in again
   * tomorrow, and with no way back to the thing they came to do.
   */
  recovering: boolean
  /**
   * Set when an emailed link was opened and could not be used (it expired, or
   * was used already). The sign-in screen says it; otherwise the person lands
   * there with no idea why the link did nothing.
   */
  linkError: string | null
  signInWithPassword: (email: string, password: string) => Promise<void>
  signUpWithPassword: (
    email: string,
    password: string,
  ) => Promise<{ needsConfirmation: boolean; alreadyRegistered: boolean }>
  sendMagicLink: (email: string) => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  setPassword: (password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

/**
 * What this phone holds of the person who was signed in, beyond the session
 * itself: the kept reads, the signed photo URLs, the photos the service
 * worker cached, the grinder lookup. All of it is a copy of what the server
 * has, so all of it can go, and the next person to sign in here is not them.
 *
 * It runs when someone signs out and also when a session simply ends (it
 * expired, or was ended from another tab), which never passes through
 * `signOut()` below and used to leave every one of these behind.
 *
 * Two things are deliberately not here. The queue of unsent brews, because
 * it is the only copy of them: it stays, and waits for its owner (queue.ts).
 * And the brew on the Brew tab, because a session that expires mid-pour
 * should give the timer back to the same person when they sign in again;
 * that one is cleared only by an actual sign-out, and is marked with its
 * account so that nobody else is shown it meanwhile (brewSession.tsx).
 */
async function forgetDevice(): Promise<void> {
  forgetPhotoUrls()
  forgetGrinderScale()
  await forgetAll()
  await forgetCachedPhotos()
}

/** How long a sign-out will wait for unsent brews before leaving them queued. */
const FLUSH_PATIENCE_MS = 4000

/**
 * One go at sending what is waiting, before the session that could send it is
 * gone. Nothing is lost if it does not make it: the brews stay queued under
 * this account and go the next time it signs in on this phone. But that may
 * be never, on a phone that was borrowed, so the try is worth a few seconds.
 * Not when the phone says it is offline, where the attempt takes its seven
 * seconds to fail and tells nobody anything.
 */
async function sendWhatIsWaiting(): Promise<void> {
  const owner = cacheOwner()
  if (!owner) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if ((await countPending(owner)) === 0) return
  await Promise.race([
    flushQueue().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, FLUSH_PATIENCE_MS)),
  ])
}

/**
 * Read at module load, before anything renders.
 *
 * supabase-js strips the hash the instant it exchanges the token, so a
 * component asking later finds nothing. The auth event says the same thing
 * and is the usual path, but it can be missed: the client processes the URL
 * during its own construction, which may finish before this provider has
 * subscribed. Two sources, because losing this leaves someone stranded.
 */
const ARRIVED_FOR_RECOVERY =
  typeof window !== 'undefined' && /[#&]type=recovery/.test(window.location.hash)

/**
 * The emailed links, and why they point here rather than at Supabase.
 *
 * Every auth email is sent as hello@fincacafe.casa. Its button used to be
 * `{{ .ConfirmationURL }}`, which Supabase fills with its own address
 * (`<ref>.supabase.co/auth/v1/verify?token=…`), and Resend flagged it: mail
 * from one domain whose only button opens another, random-looking one is
 * what phishing looks like, and it is the mail a new account is waiting on.
 * A Supabase custom domain would fix the address but needs a paid plan; a
 * Vercel rewrite to Supabase would fix it by hiding auth behind a proxy.
 *
 * So the templates link to `fincacafe.casa/auth/confirm?token_hash=…&type=…`
 * and the app spends the token itself, with `verifyOtp`, which is the route
 * Supabase documents for this. A side benefit: the old link signed you in on
 * a plain GET, so a corporate mail scanner that opens every link (Outlook's
 * Safe Links) could use it up before the person ever tapped. Here nothing
 * happens until the page runs.
 *
 * The old `#access_token` links still work through `detectSessionInUrl`, so
 * an email sent before the templates changed is not stranded.
 *
 * Read at module load, like the recovery check above, and taken off the
 * address at once: a reload, the back button or a bookmark must not try to
 * spend the token a second time and show "expired" to someone signed in.
 * `/auth/confirm` is not a route; the router sees `/`.
 */
const LINK_TYPES = ['signup', 'magiclink', 'recovery', 'invite', 'email'] as const
type LinkType = (typeof LINK_TYPES)[number]

const EMAIL_LINK: { tokenHash: string; type: LinkType } | null = (() => {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const tokenHash = params.get('token_hash')
  const type = params.get('type') as LinkType | null
  if (!tokenHash || !type || !LINK_TYPES.includes(type)) return null
  window.history.replaceState(null, '', '/')
  return { tokenHash, type }
})()

/**
 * Spent once per page load, not once per effect: StrictMode runs the effect
 * twice in development, and the second `verifyOtp` would find the token used
 * and report a perfectly good link as expired.
 */
let spending: Promise<string | null> | null = null
let linkSettled = !EMAIL_LINK
function spendEmailLink(): Promise<string | null> {
  if (!EMAIL_LINK) return Promise.resolve(null)
  spending ??= supabase.auth
    .verifyOtp({ token_hash: EMAIL_LINK.tokenHash, type: EMAIL_LINK.type })
    .then(({ error }) => (error ? linkFailure(error.message) : null))
    .catch(() => linkFailure(''))
    .finally(() => {
      linkSettled = true
    })
  return spending
}

/**
 * Said on the sign-in screen. Supabase's own words ("Email link is invalid or
 * has expired") are accurate but leave the person with nothing to do next.
 * A failure that is not about the token (no signal) gets its own line, since
 * "expired" would send someone off to ask for a link they do not need.
 */
function linkFailure(message: string): string {
  return /expired|invalid|not found/i.test(message)
    ? 'That link has expired or has already been used. Sign in below, or ask for a new one.'
    : 'That link could not be checked just now. Try it again in a moment.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(ARRIVED_FOR_RECOVERY)
  const [linkError, setLinkError] = useState<string | null>(null)

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false)
      return
    }

    let active = true
    // The link first, then the session: asked the other way round, the
    // sign-in screen flashes up for the moment before the link signs them in.
    // `recovering` is set here only once the link has worked. Set from the
    // address alone, a dead reset link would put the new-password screen in
    // front of the next ordinary sign-in.
    spendEmailLink()
      .then((failure) => {
        if (!active) return
        if (failure) setLinkError(failure)
        else if (EMAIL_LINK?.type === 'recovery') setRecovering(true)
      })
      .then(() => supabase.auth.getSession())
      .then(({ data }) => {
        if (!active) return
        // Before the session reaches state, because the routes mount with it
        // and their reads run before this provider's own effects do. A read
        // that arrived first would find no owner and quietly skip the cache.
        setCacheOwner(data.session?.user?.id ?? null)
        setSession(data.session)
        setLoading(false)
      })

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // The client announces the session it started with (none, for someone
      // opening a link on a new phone) before the link has been spent. Taken
      // at its word, that is the sign-in screen for half a second, then the
      // app. The chain above settles it once the link is done.
      if (event === 'INITIAL_SESSION' && !linkSettled) return
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setCacheOwner(next?.user?.id ?? null)
      if (event === 'SIGNED_OUT') void forgetDevice()
      setSession(next)
      setLoading(false)
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      recovering,
      linkError,

      async signInWithPassword(email, password) {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.message)
      },

      async signUpWithPassword(email, password) {
        const { data, error } = await supabase.auth.signUp({ email, password })
        if (error) throw new Error(error.message)

        /*
         * An address that already has an account does not come back as an
         * error. Supabase answers 200 with a decoy user — a random id that
         * matches nothing, and no session — so that a stranger cannot use the
         * form to discover who is registered. Nothing is created and no
         * existing password is touched; the real owner simply gets an email
         * saying somebody tried.
         *
         * The one thing the decoy does not carry is an identity, and that is
         * the documented way to tell the two apart. Without reading it the
         * app can only say "check your email to confirm the account", which
         * is untrue and leaves someone waiting for a message that will not
         * help them.
         */
        const alreadyRegistered = data.user?.identities?.length === 0

        // With email confirmation on, a real sign-up returns a user but no
        // session.
        return { needsConfirmation: !data.session, alreadyRegistered }
      },

      async sendMagicLink(email) {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: window.location.origin },
        })
        if (error) throw new Error(error.message)
      },

      async sendPasswordReset(email) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (error) throw new Error(error.message)
      },

      async setPassword(password) {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw new Error(error.message)
        // Done recovering: the session the link granted is now an ordinary
        // one, and the app can get on with itself.
        setRecovering(false)
      },

      async signOut() {
        await sendWhatIsWaiting()
        await supabase.auth.signOut()
        // The kept reads and the signed photo URLs both belong to whoever is
        // leaving, and the next person to sign in on this phone is not them.
        setCacheOwner(null)
        await forgetDevice()
        forgetBrewSession()
        forgetScaleCurve()
        publishGrinders(null)
        setSession(null)
        setRecovering(false)
      },
    }),
    [session, loading, recovering, linkError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
