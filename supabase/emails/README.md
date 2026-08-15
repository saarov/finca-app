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

The other slots take the same shape — `mailer_templates_magic_link_content`,
`..._recovery_content`, `..._invite_content` — and are added to the `TEMPLATES`
table in `scripts/push-email-templates.mjs` when they are written.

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

Without custom SMTP, Supabase delivers auth mail **only to addresses in the
project's organization**, at two messages an hour. That is the real
restriction — not the templates, which Supabase decided to leave editable
after initially planning to gate them.

Finca is a personal app, so this costs nothing: Saar is the organization.
Anyone else who should be able to sign up has to be invited to the Supabase
organization first, or the mail is silently never sent.

Opening it to strangers is what would need custom SMTP (**Project Settings →
Authentication → SMTP**), and with it a domain — a `vercel.app` subdomain
cannot carry the DNS records a sender needs to verify.
