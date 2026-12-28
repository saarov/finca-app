/**
 * Gives the demo account and the e2e account a new random password each, and
 * writes it into the file the scripts read it from.
 *
 *   node scripts/rotate-test-passwords.mjs
 *
 * It signs in with the password on file first, so the only account it can
 * change is the one that file already opens. The new password is checked by
 * signing in with it before the file is written, and if the file cannot be
 * written the old password is put back. Nothing secret is printed.
 */
import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { serviceHeaders } from './service-headers.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (file) => readFile(path.join(ROOT, file), 'utf8')
const val = (raw, key) =>
  (raw.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1] ?? '').trim().replace(/^(['"])(.*)\1$/, '$2')

const env = await read('.env.local')
const url = val(env, 'VITE_SUPABASE_URL')
const publicKey = val(env, 'VITE_SUPABASE_ANON_KEY')
const secret = val(await read('.e2e.local'), 'SUPABASE_SERVICE_ROLE')
if (!url || !publicKey || !secret) {
  console.error('Missing a key: need .env.local and SUPABASE_SERVICE_ROLE in .e2e.local.')
  process.exit(1)
}

/** The account's id, or null when the password is refused. */
async function signIn(email, password) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  return res.ok ? (await res.json()).user.id : null
}

async function setPassword(id, password) {
  const res = await fetch(`${url}/auth/v1/admin/users/${id}`, {
    method: 'PUT',
    headers: { ...serviceHeaders(secret), 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (!res.ok) throw new Error(`Supabase refused the new password (${res.status})`)
}

async function rotate(file) {
  const raw = await read(file)
  const email = val(raw, 'E2E_EMAIL')
  const old = val(raw, 'E2E_PASSWORD')
  const id = email && old ? await signIn(email, old) : null
  if (!id) throw new Error('could not sign in with the password on file, so nothing was changed')

  // The ending satisfies a rule that asks for each kind of character.
  const next = `${randomBytes(24).toString('base64url')}-Aa1`
  await setPassword(id, next)
  try {
    if ((await signIn(email, next)) !== id) throw new Error('the new password did not sign in')
    await writeFile(path.join(ROOT, file), raw.replace(/^E2E_PASSWORD=.*$/m, () => `E2E_PASSWORD=${next}`))
  } catch (error) {
    await setPassword(id, old)
    throw new Error(`${error.message}; the old password was put back`)
  }
}

for (const [file, name] of [['.test.local', 'demo account'], ['.e2e.local', 'e2e account']]) {
  try {
    await rotate(file)
    console.log(`${name}: new password set, checked, and saved in ${file}`)
  } catch (error) {
    console.error(`${name}: ${error.message}`)
    process.exitCode = 1
  }
}
