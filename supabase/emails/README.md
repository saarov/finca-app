# Auth emails

Supabase renders these, not the app, so they live here as plain files.

`npm run email:push` sends them, reading a personal access token from
`.supabase.local`. The dashboard is the documented route — **Authentication →
Emails → Confirm signup** — but it puts custom SMTP in front of the editor,
and the Management API has no such gate. Pushing from the files also means
these are deployed rather than pasted, the way `schema.sql` is.

| Template | Subject | Auth config field |
| --- | --- | --- |
| `confirm-signup.html` | Confirm your email | `mailer_templates_confirmation_content` |
| `magic-link.html` | Your sign-in link | `mailer_templates_magic_link_content` |
| `recovery.html` | Set a new password | `mailer_templates_recovery_content` |
| `invite.html` | You have been invited to Finca | `mailer_templates_invite_content` |

Subjects carry no "Finca": the sender name already says it, and an inbox shows
the two side by side.

One slot is left on Supabase's default — `mailer_templates_email_change_content`.
The app never calls `updateUser({ email })`, so nothing can send it. Add it to
the `TEMPLATES` table in `scripts/push-email-templates.mjs` if that changes;
it takes `{{ .Email }}` and `{{ .NewEmail }}` as well as the URL.

Only two of these are reachable from the app itself. `confirm-signup` fires on
sign-up and `magic-link` on the emailed-link button. **Recovery has no
entry point** — there is no forgot-password link on the sign-in screen, so a
reset can only be started from the Supabase dashboard. The template is written
as though the user asked for it, because that is what it will mean the day the
link exists. `invite` is admin-only by nature.

`{{ .ConfirmationURL }}` is substituted by Supabase and carries a token that
expires; the other variables it offers are `{{ .Token }}` (six-digit code),
`{{ .TokenHash }}`, `{{ .SiteURL }}`, `{{ .Email }}` and `{{ .RedirectTo }}`.

## Rules these files break on purpose

Mail clients are not browsers. Gmail strips `<style>` blocks, so every rule is
inline; it understands neither `var()` nor flexbox, so the palette is
hard-coded hex and the layout is tables. Georgia stands in for Iowan Old Style,
which is the same fallback the app itself declares. The carafe is an `<img>`
pointing at the deployed `icon-192.png` because SVG is stripped in most
clients, and it is decorative — images are blocked by default often enough
that the wordmark beside it has to be live text.

If the palette changes in `src/styles/theme.css`, these hex values do not
follow. They are a copy, and the only thing keeping them in step is noticing.

## Who actually receives these

Supabase's built-in sender allows **two messages an hour across the whole
project** — measured, not assumed: two signup attempts in a row returned 400
for an undeliverable address and the third returned `429 email rate limit
exceeded`. It is not a production sender, and Supabase says so.

That cap is why confirmation was switched off for a day and the magic-link
button was hidden behind `OFFER_MAGIC_LINK` in `src/routes/Auth.tsx`. Both
came back the same evening, once the sender below was wired up. Nothing here
runs through Supabase's own sender any more — it is recorded because the
symptom (a 429 on the third signup in an hour) is unrecognisable if you do not
already know the cause.

## Sending domain

Resend, on `fincacafe.casa`, free tier — 3,000 messages a month and 100 a day
against an app that sends one per signup.

The **apex** is the verified sending domain, so mail comes from
`hello@fincacafe.casa` rather than a subdomain. The `send.` records below are
not a sending subdomain and do not appear in the From line: Resend runs on
Amazon SES, and SES needs its own MAIL FROM domain for bounce handling. The
giveaway is the DKIM record — `resend._domainkey`, not
`resend._domainkey.send`.

DNS lives at Namecheap (Advanced DNS), alongside the Vercel A and CNAME
records, which none of these touch. Host names are prefixes; Namecheap appends
the domain itself.

| Type | Host | Value | Priority |
| --- | --- | --- | --- |
| TXT | `resend._domainkey` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCpx+8rXGtlWHtZ2asT6YpNLaS6fbDIqfC4ua74E4yi4WqreHIIm48GgTUcYBCAFEIt2xJWGsuOZuh4F8Ddu+xb2dBsNRzqsCTa0TK1A9CoEYeAhwN1US/o2Ca60Cys3nnb+PxLhKk3shB4GrL/Wx8bECCxdK3qVFpwLZBTCBWyEwIDAQAB` | |
| MX | `send` | `feedback-smtp.eu-west-1.amazonses.com` | 10 |
| TXT | `send` | `v=spf1 include:amazonses.com ~all` | |
| TXT | `_dmarc` | `v=DMARC1; p=none;` | |

Nothing here is secret; DKIM public keys are published in DNS by design.

Two traps. Namecheap hides the MX option until *Mail Settings* is set to
**Custom MX**. And the apex SPF record should be left alone — Resend handles
SPF on the `send` subdomain, so an apex `include:_spf.resend.com` on top is
redundant and eats into SPF's ten-lookup limit.

Supabase then points at it under **Project Settings → Authentication → SMTP**:
host `smtp.resend.com`, port 465, username `resend`, password a Resend API key.
Supabase drops its sending limit to 30 an hour the moment custom SMTP is
configured, which is a separate setting from the SMTP block itself
(`rate_limit_email_sent`).
