#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareReleaseBump } from './release-metadata.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const packagePath = path.join(root, 'package.json')
const lockfilePath = path.join(root, 'package-lock.json')
const readmePath = path.join(root, 'README.md')
const changelogPath = path.join(root, 'CHANGELOG.md')

const usage = `Usage:
  npm run release -- <patch|minor|major|x.y.z>

Prepares a release: bumps the version, builds, runs the browser checks and an npm
publish dry run. Pushing the version tag publishes it from GitHub Actions.

Examples:
  npm run release -- minor
  npm run release -- 0.4.0

Options:
  -h, --help         Show this help text.
`

function fail(message) {
  console.error(`release: ${message}`)
  console.error('')
  console.error(usage)
  process.exit(1)
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

function parseVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)
  if (!match) fail(`expected a stable semver version, got "${version}"`)
  return match.slice(1).map(Number)
}

function compareVersions(a, b) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

function nextVersion(currentVersion, bump) {
  const [major, minor, patch] = parseVersion(currentVersion)

  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`

  fail(`unknown bump "${bump}"`)
}

function run(command, args, { capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  })

  if (result.status !== 0) {
    if (capture && result.stderr) console.error(result.stderr.trim())
    throw new Error(`${command} ${args.join(' ')} failed`)
  }

  return result.stdout?.trim() ?? ''
}

function parseBump(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(usage)
    process.exit(0)
  }
  const unknownOption = argv.find((arg) => arg.startsWith('-'))
  if (unknownOption) fail(`unknown option "${unknownOption}"`)
  if (argv.length !== 1) fail('give exactly one version bump')
  return argv[0]
}

function updateReleaseFiles(version) {
  let prepared
  try {
    prepared = prepareReleaseBump({
      packageJson: readJson(packagePath),
      lockfile: readJson(lockfilePath),
      readme: fs.readFileSync(readmePath, 'utf8'),
      changelog: fs.readFileSync(changelogPath, 'utf8'),
      targetVersion: version,
      date: new Date().toISOString().slice(0, 10),
    })
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error))
  }

  // Every transformation above has succeeded. Only now write any release file.
  writeJson(packagePath, prepared.packageJson)
  writeJson(lockfilePath, prepared.lockfile)
  fs.writeFileSync(readmePath, prepared.readme)
  fs.writeFileSync(changelogPath, prepared.changelog)
}

const bump = parseBump(process.argv.slice(2))
const pkg = readJson(packagePath)
const targetVersion = nextVersion(pkg.version, bump)

if (compareVersions(targetVersion, pkg.version) <= 0) {
  fail(`target version ${targetVersion} must be greater than current version ${pkg.version}`)
}

let publishedVersion = null
try {
  publishedVersion = run(npmBin, ['view', pkg.name, 'version'], { capture: true })
} catch {
  // npm may be unreachable. The publish itself rejects a version that already exists.
}

if (publishedVersion && compareVersions(targetVersion, publishedVersion) <= 0) {
  fail(`target version ${targetVersion} must be greater than published version ${publishedVersion}`)
}

console.log(`Bumping ${pkg.name} from ${pkg.version} to ${targetVersion}`)
updateReleaseFiles(targetVersion)

run(npmBin, ['run', 'build'])
run(npmBin, ['run', 'build:demo'])
run(npmBin, ['run', 'verify'])

console.log(`Running npm publish dry run for ${pkg.name}@${targetVersion}`)
run(npmBin, ['publish', '--dry-run'])

console.log('')
console.log('Recommended git follow-up (main only accepts commits that passed CI):')
console.log(`  git switch -c release-${targetVersion}`)
console.log('  git add package.json package-lock.json README.md CHANGELOG.md dist/tw-fade.css demo/index.html demo/generated-blur.css demo/demo-animations.js demo/demo-controls.js demo/demo.css demo/styles.css')
console.log(`  git commit -m "Release ${targetVersion}"`)
console.log(`  git push -u origin release-${targetVersion}`)
console.log('  gh pr create --fill')
console.log('')
console.log('Right after that PR is merged, push the tag. GitHub Actions then publishes to npm:')
console.log('  git fetch origin')
console.log(`  git tag -a v${targetVersion} -m "tw-fade ${targetVersion}" origin/main`)
console.log(`  git push origin v${targetVersion}`)
