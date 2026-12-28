/**
 * The headers that make a request with the project's secret key.
 *
 * Supabase has two kinds. The old `service_role` key is a JWT and goes in both
 * `apikey` and `Authorization`. The new `sb_secret_…` key is not a JWT: sent as
 * a Bearer token it is refused as an invalid one, so it goes in `apikey` alone.
 * Both work here, so the scripts keep running whichever is in `.e2e.local`
 * while the old one is being retired.
 */
export function serviceHeaders(key) {
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key }
}
