/**
 * One suggestion, one claim on the allowance, across two requests.
 *
 * A phone that asks the roaster's shop itself (see the read step in
 * index.ts) makes two requests for one suggestion: the read, then the
 * recipe. The read claims from the daily allowance, as a whole suggestion
 * always has, and answers with a ticket; the recipe request that brings the
 * ticket back is not claimed again. Without this, a phone would use two of
 * its twenty a day for every suggestion.
 *
 * A ticket is the time it was issued and an HMAC over that time, the
 * caller's account and a hash of what was given (the photo, the words, the
 * shelf coffee), keyed with the service role key, which never leaves the
 * function. So it is good for ten minutes, for that account, for that same
 * photo and words; anything else is claimed as usual. It is not single-use:
 * keeping track of spent tickets would want a table, and what a replay buys
 * is the same suggestion again, for the same photo, for ten minutes.
 *
 * With no key in the environment, nothing is ever issued or honoured, and
 * every request is claimed as before.
 */

const LIFETIME_MS = 10 * 60 * 1000

function secret(): string {
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

/** The account the request's token is for. The gateway has already verified the token. */
function account(req: Request): string {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.sub === 'string' ? payload.sub : ''
  } catch {
    return ''
  }
}

async function hex(data: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(data)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** A hash of what the suggestion is for, so a ticket only serves the same request. */
export async function bindingOf(given: { image: string | null; text: string; savedCoffee: unknown }): Promise<string> {
  const what = `${given.image ?? ''}\u0000${given.text}\u0000${JSON.stringify(given.savedCoffee ?? null)}`
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(what)))
}

async function mac(message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)))
}

/** A ticket for this caller and this request, or "" when none can be made. */
export async function issueTicket(req: Request, binding: string, now = Date.now()): Promise<string> {
  const who = account(req)
  if (!secret() || !who) return ''
  return `${now}.${await mac(`${who}.${now}.${binding}`)}`
}

/** Whether a ticket was issued to this caller, for this request, in the last ten minutes. */
export async function ticketHolds(req: Request, ticket: unknown, binding: string, now = Date.now()): Promise<boolean> {
  if (typeof ticket !== 'string' || !secret()) return false
  const [issued, signature] = ticket.split('.')
  const at = Number(issued)
  if (!Number.isFinite(at) || !signature || now - at > LIFETIME_MS || at - now > 60_000) return false
  const who = account(req)
  if (!who) return false
  const expected = await mac(`${who}.${at}.${binding}`)
  // Compared in full rather than stopping at the first difference.
  if (expected.length !== signature.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
  return diff === 0
}
