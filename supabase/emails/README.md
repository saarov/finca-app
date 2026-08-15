# Auth emails

Supabase renders these, not the app, so they live here as plain files and are
pasted into the dashboard by hand: **Authentication → Emails → Confirm signup**.
There is no migration path for them the way `schema.sql` covers the database.

| Template | Subject | Supabase slot |
| --- | --- | --- |
| `confirm-signup.html` | Confirm your email | Confirm signup |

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

## Before relying on this

The default Supabase sender is rated for testing — a handful of messages an
hour, from a shared address, with deliverability nobody guarantees. Setting up
custom SMTP under **Project Settings → Authentication → SMTP** is what makes
sign-up mail actually arrive.
