/**
 * Names a release: bumps package.json, commits, and tags.
 *
 *   node scripts/release.mjs 1.1        v1.1
 *   node scripts/release.mjs 1.1.2      v1.1.2, for a fix on top of v1.1
 *   node scripts/release.mjs --dry 1.1  say what would happen, change nothing
 *
 * Releases are named the way they are spoken about — v1, v1.1 — so a two part
 * number is what you type. package.json keeps three, because npm insists.
 *
 * The version reaches the app through vite.config.ts, which stamps it into the
 * bundle along with the commit, so Settings can say which build a phone is
 * actually running. Nothing here pushes: this repo has no remote.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const dry = process.argv.includes('--dry')
const asked = process.argv.slice(2).find((a) => !a.startsWith('--'))

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()

/**
 * Untrimmed, for `status --porcelain`: its first two columns are the status
 * and the first is often a space, which trimming would eat — taking the
 * leading character of the path with it.
 */
const gitRaw = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })

function die(message) {
  console.error(message)
  process.exit(1)
}

if (!asked) die('usage: node scripts/release.mjs <version>   e.g. 1.1, or 1.1.2 for a fix')

// --- what to call it -------------------------------------------------------
const parts = asked.replace(/^v/, '').split('.')
if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) {
  die(`"${asked}" is not a version. Use 1.1, or 1.1.2 for a fix on top of 1.1.`)
}
const [major, minor, patch = '0'] = parts
const semver = `${major}.${minor}.${patch}`
const tag = patch === '0' ? `v${major}.${minor}` : `v${major}.${minor}.${patch}`

// --- refuse to name something you cannot rebuild ---------------------------
const pkgPath = path.join(ROOT, 'package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))

const dirty = gitRaw('status', '--porcelain')
  .split('\n')
  .filter(Boolean)
  .filter((line) => {
    const status = line.slice(0, 2)
    const file = line.slice(3)
    // Untracked files are not in the tag and not in the build, so their being
    // there says nothing about whether the tag is honest — working photos and
    // scratch notes should not stop a release.
    if (status === '??') return false
    // Local agent settings are tooling, not the app.
    if (file.startsWith('.claude/')) return false
    // The iOS app's Info.plist flips between its LAN-dev and production modes
    // (scripts/ios.mjs), and neither reaches the web build this tag names.
    if (file === 'ios/App/App/Info.plist') return false
    // The version bump itself is the release.
    if (/package(-lock)?\.json$/.test(file)) return false
    // Anything else means the tag would name a tree that is not what was
    // tested.
    return true
  })

if (dirty.length && !dry) {
  die(
    'The working tree has changes that are not part of the release:\n' +
      dirty.map((l) => '  ' + l).join('\n') +
      '\nCommit or stash them first, so the tag points at what you tested.',
  )
}

const tags = git('tag', '--list').split('\n').filter(Boolean)
if (tags.includes(tag) && !dry) die(`${tag} already exists. Pick another number.`)

// --- do it -----------------------------------------------------------------
console.log(`  package.json  ${pkg.version} -> ${semver}`)
console.log(`  commit        "Release ${tag}"`)
console.log(`  tag           ${tag}`)

if (dry) {
  console.log('\n--dry: nothing changed.')
  process.exit(0)
}

// The number may already be what you asked for — the first release after
// setting this up is exactly that case. Then there is nothing to commit and
// the tag simply names the commit that is already there.
const alreadyThere = pkg.version === semver

pkg.version = semver
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')

// npm keeps the version in two places in the lock file; both should agree, and
// neither is worth a full reinstall to update.
const lockPath = path.join(ROOT, 'package-lock.json')
try {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  lock.version = semver
  if (lock.packages?.['']) lock.packages[''].version = semver
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n')
} catch {
  console.log('  (no package-lock.json to update)')
}

if (alreadyThere) {
  console.log(`  (package.json was already ${semver}, so there is nothing to commit)`)
} else {
  git('add', 'package.json', 'package-lock.json')
  git('commit', '-m', `Release ${tag}`)
}
git('tag', '-a', tag, '-m', `Release ${tag}`)

console.log(`\nReleased ${tag} at ${git('rev-parse', '--short', 'HEAD')}.`)
console.log('Deploy when ready; Settings will show it once the new build is live.')
