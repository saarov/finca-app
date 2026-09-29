import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, isConfigured } from './supabase'
import { forgetAll, setCacheOwner } from './readCache'
import { forgetPhotoUrls } from './storage'
import { forgetGrinderScale } from './brewSuggest'
import { publishGrinders } from './grinders'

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(ARRIVED_FOR_RECOVERY)

  useEffect(() => {
    if (!isConfigured) {
      setLoading(false)
      return
    }

    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      // Before the session reaches state, because the routes mount with it and
      // their reads run before this provider's own effects do. A read that
      // arrived first would find no owner and quietly skip the cache.
      setCacheOwner(data.session?.user?.id ?? null)
      setSession(data.session)
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setCacheOwner(next?.user?.id ?? null)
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
        await supabase.auth.signOut()
        // The kept reads and the signed photo URLs both belong to whoever is
        // leaving, and the next person to sign in on this phone is not them.
        setCacheOwner(null)
        await forgetAll()
        forgetPhotoUrls()
        forgetGrinderScale()
        publishGrinders(null)
        setSession(null)
        setRecovering(false)
      },
    }),
    [session, loading, recovering],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
