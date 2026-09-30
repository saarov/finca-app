/**
 * forward-reply — passes mail sent to fincacafe.casa on to the owner's inbox.
 *
 * Any address on the domain, not just hello@: Resend's receiving is domain-wide
 * and nothing here filters on the recipient. Two are in use — hello@, where
 * replies to the announcement land, and dev@, which Settings gives as the place
 * for bugs, questions and requests. The copy's header says which one it came to.
 *
 * The announcement goes out from hello@ with that same address as Reply-To, so a
 * reply lands on fincacafe.casa's MX, which is Resend's. Resend keeps what it
 * receives (Emails → Receiving) but does not tell anyone, and the owner reads
 * mail in Gmail, so this is the notification: Resend calls it with an
 * `email.received` webhook, it fetches the message, and mails a copy on.
 *
 * Who can call it: anyone on the internet, which is the point — Resend is not a
 * Supabase user and carries no JWT. So this function is deployed with
 * `--no-verify-jwt`, and the check that keeps strangers out is the webhook
 * signature (Svix: an HMAC of the id, timestamp and body under a secret only
 * Resend and this function hold). An unsigned or stale request is refused
 * before anything is fetched or sent. Without the flag the gateway would turn
 * every delivery away with a 401 and replies would silently stop arriving.
 *
 * Secrets, set in the Supabase function secrets and nowhere else:
 *   RESEND_API_KEY         to read the received message and send the copy
 *   RESEND_WEBHOOK_SECRET  the `whsec_…` signing secret Resend hands back when
 *                          the webhook is created
 *   FORWARD_TO             where the copy goes
 *
 * Resend retries a webhook that does not answer 2xx, and the copy is sent with
 * the received message's id as its idempotency key, so a retry that arrives
 * after a send that did succeed does not put two copies in the inbox.
 *
 * The copy is sent *from* hello@, not from the person who wrote in: a message
 * claiming to be from someone@gmail.com but sent through Resend would fail
 * that domain's DMARC and land in spam. Their address goes in Reply-To instead,
 * so answering the forward answers them.
 */
const FROM = 'Finca replies <hello@fincacafe.casa>'
const OWN_DOMAIN = '@fincacafe.casa'

/** A signature older than this is refused, so a captured request cannot be replayed later. */
const TOLERANCE_S = 5 * 60

function b64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

/**
 * Svix's scheme, which Resend's webhooks use: sign `${id}.${timestamp}.${body}`
 * with HMAC-SHA256 under the base64 half of the `whsec_…` secret. The header
 * can carry several space-separated `v1,<signature>` entries (during a secret
 * rotation), and any one matching is enough. The comparison goes through
 * `crypto.subtle.verify`, which is constant-time.
 */
async function verifies(req: Request, body: string, secret: string): Promise<boolean> {
  const id = req.headers.get('svix-id')
  const timestamp = req.headers.get('svix-timestamp')
  const header = req.headers.get('svix-signature')
  if (!id || !timestamp || !header) return false

  const age = Math.abs(Date.now() / 1000 - Number(timestamp))
  if (!Number.isFinite(age) || age > TOLERANCE_S) return false

  const key = await crypto.subtle.importKey(
    'raw',
    b64ToBytes(secret.replace(/^whsec_/, '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const signed = new TextEncoder().encode(`${id}.${timestamp}.${body}`)

  for (const entry of header.split(' ')) {
    const [version, signature] = entry.split(',')
    if (version !== 'v1' || !signature) continue
    try {
      if (await crypto.subtle.verify('HMAC', key, b64ToBytes(signature), signed)) return true
    } catch {
      // Not valid base64: not a match, try the next entry.
    }
  }
  return false
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** "Name <a@b.c>" or "a@b.c" → "a@b.c", for the Reply-To. */
function addressOf(from: string): string {
  const m = from.match(/<([^>]+)>/)
  return (m ? m[1] : from).trim()
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 })

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const secret = Deno.env.get('RESEND_WEBHOOK_SECRET')
  const to = Deno.env.get('FORWARD_TO')
  // 503 rather than 200: Resend retries a failure, so mail that arrives before
  // the secrets are set is delivered once they are, instead of being dropped.
  if (!apiKey || !secret || !to) {
    console.error('not configured: need RESEND_API_KEY, RESEND_WEBHOOK_SECRET and FORWARD_TO')
    return new Response('not configured', { status: 503 })
  }

  const body = await req.text()
  if (!(await verifies(req, body, secret))) return new Response('unauthorized', { status: 401 })

  let event: { type?: string; data?: { email_id?: string } }
  try {
    event = JSON.parse(body)
  } catch {
    return new Response('bad json', { status: 400 })
  }
  // Other event types are not subscribed to, but answer 200 for them anyway: a
  // 4xx would make Resend retry something there is nothing to do about.
  if (event.type !== 'email.received' || !event.data?.email_id) return new Response('ignored')
  const emailId = event.data.email_id

  const got = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  if (!got.ok) {
    console.error('fetch received email', got.status, await got.text())
    return new Response('fetch failed', { status: 502 })
  }
  const mail = await got.json()

  const sender: string = mail.from ?? 'unknown sender'
  // Mail from our own domain is the loopback test or a bounce of our own copy;
  // forwarding it would only ever be noise, and a copy that bounced back here
  // could otherwise go round again.
  if (addressOf(sender).toLowerCase().endsWith(OWN_DOMAIN)) return new Response('own domain')

  const subject: string = mail.subject || '(no subject)'
  const attachments: unknown[] = Array.isArray(mail.attachments) ? mail.attachments : []
  const note = attachments.length
    ? `${attachments.length} attachment${attachments.length === 1 ? '' : 's'} not forwarded — open the message in Resend (Emails → Receiving).`
    : ''

  const header = `From: ${sender}\nTo: ${(mail.to ?? []).join(', ')}\nSubject: ${subject}`
  const text = `${header}\n${note ? `${note}\n` : ''}\n${mail.text ?? '(no text part)'}`
  const html =
    `<div style="font:13px/1.5 -apple-system,Segoe UI,sans-serif;color:#555;border-bottom:1px solid #ddd;padding-bottom:8px;margin-bottom:12px">` +
    `<b>From:</b> ${escapeHtml(sender)}<br><b>To:</b> ${escapeHtml((mail.to ?? []).join(', '))}` +
    (note ? `<br><i>${escapeHtml(note)}</i>` : '') +
    `</div>` +
    (mail.html ?? `<pre style="font:inherit;white-space:pre-wrap">${escapeHtml(mail.text ?? '(no text part)')}</pre>`)

  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `forward-${emailId}`,
    },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      reply_to: addressOf(sender),
      subject: `[Finca] ${subject}`,
      text,
      html,
    }),
  })
  if (!sent.ok) {
    console.error('send copy', sent.status, await sent.text())
    return new Response('send failed', { status: 502 })
  }
  return new Response('forwarded')
})
