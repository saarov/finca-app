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

/**
 * Untrimmed, for `status --porcelain`. Its first column is a space for a file
 * that is modified but not staged, and trimming eats it — taking the leading
 * character of the path with it, so ".claude/x" arrives as "claude/x".
 */
const gitRaw = (args) =>
  execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString()

let id
try {
  const sha = git('rev-parse --short HEAD')
  // Only changes that could reach the build count. Untracked files are in
  // neither the commit nor the bundle, .claude/ is local agent settings, and
  // the iOS app's Info.plist flips between its LAN-dev and production modes
  // (scripts/ios.mjs) without either reaching the web bundle — the same rule
  // scripts/release.mjs applies when deciding whether a tree is clean enough
  // to tag. The two have to agree, or one calls a tree dirty while the other
  // happily names it.
  const changed = gitRaw('status --porcelain --untracked-files=no')
    .split('\n')
    .filter(Boolean)
    .filter((line) => !line.slice(3).startsWith('.claude/'))
    .filter((line) => line.slice(3) !== 'ios/App/App/Info.plist')
  id = sha + (changed.length ? '+' : '')
} catch {
  id = 'dev'
}

process.stdout.write(id)
