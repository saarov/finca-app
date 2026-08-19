/**
 * Prints the build id shown in Settings: the short commit, plus `+` when the
 * tree it was built from had uncommitted changes.
 *
 *   node scripts/build-id.mjs     ->  2525c1a   or   2525c1a+
 *
 * The `+` matters because the whole point of the field is answering "which
 * build is this phone running". A bare sha claims the build is exactly that
 * commit; from a modified tree that is a lie, and a bug report chasing it
 * would go looking at the wrong code.
 *
 * vite.config.ts calls this at build time, and `npm run deploy` passes the
 * result to Vercel, whose build container has no git history to read.
 */
import { execSync } from 'node:child_process'

const git = (args) =>
  execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()

let id
try {
  const sha = git('rev-parse --short HEAD')
  // Ignore untracked files: they are not in the commit and not in the build.
  id = sha + (git('status --porcelain --untracked-files=no') ? '+' : '')
} catch {
  id = 'dev'
}

process.stdout.write(id)
