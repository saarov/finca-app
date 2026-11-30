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

Three of these are reachable from the app itself. `confirm-signup` fires on
sign-up, `magic-link` on the emailed-link button, and `recovery` on "Forgot?"
beside the password field on the sign-in screen, which opens "Email a reset
link". The reset link opens the new password screen (`NewPassword.tsx`), not
the app. `invite` is admin-only by nature.

## The link points at fincacafe.casa, never at Supabase

Every button is `https://fincacafe.casa/auth/confirm?token_hash={{ .TokenHash }}&type=…`,
not `{{ .ConfirmationURL }}`. The latter is Supabase's own
`<ref>.supabase.co/auth/v1/verify?token=…` address, and Resend flagged it
("Ensure link URLs match sending domain"): mail from fincacafe.casa whose only
button opens a different, random-looking domain is what phishing looks like,
and spam filters treat it so. The app reads the hash off the address and
spends it with `verifyOtp` (`EMAIL_LINK` in `src/lib/auth.tsx`), so each
template's `type` (`signup`, `magiclink`, `recovery`, `invite`) has to be one
it knows. That also means a mail scanner which opens every link no longer
uses the token up: Supabase's link signed in on a plain GET.

Two consequences. **The app that handles `/auth/confirm` has to be live
before these templates are pushed**, or every link lands on a page that
ignores it. And a magic link asked for on the dev server now opens
production, since `{{ .RedirectTo }}` is no longer part of the link; test the
handler with `scripts/check-email-link.mjs`, which makes its own links.

Never put a `{{ … }}` tag in a template's comment: Supabase renders it there
too, and the comment goes out in every email.

The other variables Supabase offers are `{{ .Token }}` (six-digit code),
`{{ .SiteURL }}`, `{{ .Email }}` and `{{ .RedirectTo }}`.

## Rules these files break on purpose

Mail clients are not browsers. Gmail strips `<style>` blocks, so every rule is
inline; it understands neither `var()` nor flexbox, so the palette is
hard-coded hex and the layout is tables.

The type follows the sign-in screen: "Finca" and each heading in the app's
display stack (`--font-display`: `ui-rounded`, then SF Pro Rounded by name) at
weight 600, the rest in its sans. Apple Mail and Gmail on an iPhone have the
rounded face; Gmail on the web and on Android fall through to the plain system
sans, which still reads as the app and never as the serif the emails used to
wear, from before the app's display face changed.

The carafe is `public/email-mark.png`, the `FincaMark` path drawn in ink on the
cream ground at 3× and shown at 34 × 28, beside the name, sitting on its
baseline as it does in the app. The pair is centred, where the app sets it
left: there it lines up with the form fields, and here a left edge would sit
30px off the card's text and line up with nothing. It is a PNG because SVG is stripped in most
clients, so it is live only once deployed, and it is decorative: images are
blocked by default often enough that the wordmark beside it has to be live
text. The cream is drawn into it rather than left transparent, because Gmail's
dark mode darkens the email but not its images, and an ink carafe on a
transparent ground would vanish there. If the mark is redrawn, render the PNG
again from `FincaMark.tsx`.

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
