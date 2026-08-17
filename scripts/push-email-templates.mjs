/**
 * Pushes the auth email templates to Supabase.
 *
 *   node scripts/push-email-templates.mjs --dry-run   show what would be sent
 *   node scripts/push-email-templates.mjs             send it
 *
 * The dashboard is the documented way to edit these, but it puts custom SMTP
 * in front of the editor. The Management API has no such gate, and going
 * through it means the templates are deployed from the files rather than
 * pasted into a web form — the same reason schema.sql exists.
 *
 * Needs a personal access token in .supabase.local (gitignored):
 *
 *   SUPABASE_ACCESS_TOKEN=sbp_...
 *
 * from https://supabase.com/dashboard/account/tokens. That token can
 * administer every project on the account, so it never goes near the app's
 * env — the anon key in .env.local is a different and far weaker thing.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const dryRun = process.argv.includes('--dry-run')

/** Which file fills which pair of fields on the auth config. */
const TEMPLATES = [
  {
    file: 'supabase/emails/confirm-signup.html',
    subject: 'Confirm your email',
    contentField: 'mailer_templates_confirmation_content',
    subjectField: 'mailer_subjects_confirmation',
  },
  {
    file: 'supabase/emails/magic-link.html',
    // No "Finca" in the subject: the sender name already says it, and inboxes
    // show the two side by side.
    subject: 'Your sign-in link',
    contentField: 'mailer_templates_magic_link_content',
    subjectField: 'mailer_subjects_magic_link',
  },
  {
    file: 'supabase/emails/recovery.html',
    subject: 'Set a new password',
    contentField: 'mailer_templates_recovery_content',
    subjectField: 'mailer_subjects_recovery',
  },
  {
    file: 'supabase/emails/invite.html',
    subject: 'You have been invited to Finca',
    contentField: 'mailer_templates_invite_content',
    subjectField: 'mailer_subjects_invite',
  },
]

const read = async (file) => readFile(path.join(ROOT, file), 'utf8')
const value = (raw, key) => raw.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim()

const appEnv = await read('.env.local')
const projectUrl = value(appEnv, 'VITE_SUPABASE_URL')
const ref = new URL(projectUrl).hostname.split('.')[0]

// Only when something is actually going to be sent: a dry run has no use for
// a token, and demanding one makes the safe mode the harder one to reach.
let token
if (!dryRun) {
  const missing = (why) => {
    console.error(
      `${why} Create .supabase.local containing:\n\n` +
        '  SUPABASE_ACCESS_TOKEN=sbp_...\n\n' +
        'from https://supabase.com/dashboard/account/tokens',
    )
    process.exit(1)
  }
  const raw = await read('.supabase.local').catch(() => missing('No .supabase.local found.'))
  token = value(raw, 'SUPABASE_ACCESS_TOKEN')
  if (!token) missing('.supabase.local has no SUPABASE_ACCESS_TOKEN line.')
}

const body = {}
for (const t of TEMPLATES) {
  const html = await read(t.file)
  body[t.contentField] = html
  body[t.subjectField] = t.subject
  console.log(`  ${t.file} → ${t.contentField} (${html.length} chars), subject "${t.subject}"`)
}

if (dryRun) {
  console.log(`\nWould PATCH project ${ref}. Nothing sent.`)
  process.exit(0)
}

const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

if (!res.ok) {
  console.error(`\nFailed: ${res.status} ${await res.text()}`)
  process.exit(1)
}

// Read it back rather than trusting the 200: a field name the API does not
// recognise is accepted and silently dropped.
const after = await res.json()
let bad = 0
for (const t of TEMPLATES) {
  const live = after[t.contentField] ?? ''
  const sent = body[t.contentField]
  const ok = live.trim() === sent.trim()
  if (!ok) bad++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${t.contentField} matches what was sent`)
}
console.log(bad ? `\n${bad} template(s) did not stick` : `\npushed to project ${ref}`)
process.exit(bad ? 1 : 0)
