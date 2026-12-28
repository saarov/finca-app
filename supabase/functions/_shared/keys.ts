/**
 * The project's own API keys, as Supabase hands them to a function.
 *
 * The new kind arrive as `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_SECRET_KEYS`,
 * each a JSON object of name to key. The old `anon` and `service_role` ones,
 * each in a variable of its own, are kept as a fallback, so a function goes on
 * working on either side of the day the old keys are switched off.
 */
function named(variable: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(variable) ?? '{}') as Record<string, unknown>
    const key = keys.default ?? Object.values(keys)[0]
    return typeof key === 'string' ? key : ''
  } catch {
    return ''
  }
}

export function publishableKey(): string {
  return named('SUPABASE_PUBLISHABLE_KEYS') || (Deno.env.get('SUPABASE_ANON_KEY') ?? '')
}

export function secretKey(): string {
  return named('SUPABASE_SECRET_KEYS') || (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
}
