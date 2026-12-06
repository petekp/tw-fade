#!/usr/bin/env node
// pete.design (petekp/pete-2025) serves /tw-fade from a vendored snapshot in
// public/tw-fade/; pushing tw-fade alone does not deploy it.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  exportDemoStatic,
  defaultDemoBasePath,
} from '../build/demo-static.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')

function hasFlag(name) {
  return process.argv.includes(`--${name}`)
}
function readOption(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  if (i === -1) return fallback
  const value = process.argv[i + 1]
  if (!value || value.startsWith('--')) throw new Error(`--${name} requires a value`)
  return value
}

const siteDir = path.resolve(
  readOption('site', process.env.TW_FADE_SITE_DIR ?? path.join(rootDir, '..', 'pete-2025')),
)
const publicTarget = path.join(siteDir, 'public', 'tw-fade')
const skipBuild = hasFlag('no-build')
const skipPush = hasFlag('no-push')

const log = (msg) => console.log(`\x1b[36m▸\x1b[0m ${msg}`)
const git = (cwd, args, opts = {}) => {
  const out = execFileSync('git', args, { cwd, encoding: 'utf8', ...opts })
  return typeof out === 'string' ? out.trim() : ''
}

async function exists(p) {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

if (!(await exists(path.join(siteDir, '.git')))) {
  console.error(
    `\x1b[31m✗\x1b[0m Site repo not found at ${siteDir}\n` +
      `  Pass --site <path> or set TW_FADE_SITE_DIR to your pete-2025 checkout.`,
  )
  process.exit(1)
}

if (skipBuild) {
  log('Skipping demo CSS rebuild (--no-build)')
} else {
  log('Rebuilding demo CSS (npm run build:demo)…')
  execFileSync('npm', ['run', 'build:demo'], { cwd: rootDir, stdio: 'inherit' })
}

log('Exporting static demo…')
const outDir = path.join(rootDir, '.tmp', 'demo-static')
const { targetDir, files } = await exportDemoStatic({ outDir, basePath: defaultDemoBasePath })

log(`Syncing ${files.length} files → ${path.relative(rootDir, publicTarget) || publicTarget}`)
await fs.rm(publicTarget, { recursive: true, force: true })
for (const source of files) {
  const destination = path.join(publicTarget, path.relative(targetDir, source))
  await fs.mkdir(path.dirname(destination), { recursive: true })
  await fs.copyFile(source, destination)
}

git(siteDir, ['add', 'public/tw-fade'])
const pending = git(siteDir, ['status', '--porcelain', 'public/tw-fade'])
if (!pending) {
  log('Demo already up to date in the site repo — nothing to deploy. ✓')
  process.exit(0)
}

const sourceRev = git(rootDir, ['rev-parse', '--short', 'HEAD'])
const branch = git(siteDir, ['rev-parse', '--abbrev-ref', 'HEAD'])
git(siteDir, ['commit', '-m', `Sync tw-fade demo (${sourceRev})`])
log(`Committed demo sync to ${branch} in the site repo.`)

if (skipPush) {
  log('Skipping push (--no-push). Run `git -C ' + siteDir + ' push` when ready.')
  process.exit(0)
}
log(`Pushing ${branch} → origin…`)
git(siteDir, ['push', 'origin', branch], { stdio: 'inherit' })
if (branch === 'main') {
  log('Pushed to main — Vercel is deploying pete.design/tw-fade. ✓')
} else {
  log(`Pushed ${branch} (a preview branch). Merge to main for production.`)
}
