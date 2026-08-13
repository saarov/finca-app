import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/**
 * False when `.env.local` has not been filled in yet. The app renders a setup
 * screen in that case rather than throwing on import, so the UI is still
 * reachable before the backend is wired up.
 */
export const isConfigured = Boolean(url && anonKey && !url.includes('your-project-ref'))

export const supabase: SupabaseClient = createClient(
  url || 'http://localhost:54321',
  anonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
)
