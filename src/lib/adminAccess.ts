import { useEffect, useState } from 'react'
import { useAuth } from './auth'
import { supabase } from './supabase'

/**
 * Whether this account is an admin, for deciding whether to show the way in.
 *
 * A courtesy and not a lock. The lock is in the database: every function the
 * admin screen calls asks the same question again, of the server's own table,
 * before it does anything (schema.sql, "Admin"). Somebody who forced this to
 * answer true would be shown a screen on which every request is refused.
 *
 * It is a file of its own, apart from `lib/admin.ts`, because Settings asks
 * it and Settings is in the main bundle; everything else about the admin
 * screen is loaded only when the screen is.
 *
 * Asked once per account per page, since Settings is opened often and the
 * answer changes about never. Only an answer is remembered, never a failure:
 * a request that did not get through says nothing about who is asking, and
 * remembering it as a no would hide the screen from its owner for the rest
 * of the session over one dropped request.
 */
let answered: { user: string; admin: boolean } | null = null

async function ask(user: string): Promise<boolean> {
  if (answered?.user === user) return answered.admin
  const { data, error } = await supabase.rpc('is_admin')
  if (error) return false
  answered = { user, admin: data === true }
  return answered.admin
}

/** True or false once known; null while the question is out. */
export function useIsAdmin(): boolean | null {
  const { user } = useAuth()
  const id = user?.id ?? null
  const [admin, setAdmin] = useState<boolean | null>(() =>
    id === null ? false : answered?.user === id ? answered.admin : null,
  )

  useEffect(() => {
    if (id === null) {
      setAdmin(false)
      return
    }
    let active = true
    void ask(id).then((yes) => {
      if (active) setAdmin(yes)
    })
    return () => {
      active = false
    }
  }, [id])

  return admin
}
