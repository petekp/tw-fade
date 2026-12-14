/**
 * Release metadata must move together whenever the package version changes.
 * Keeping these checks separate gives maintainers a direct fix for each kind
 * of drift instead of one broad "metadata mismatch" failure.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const readJson = (file) => JSON.parse(read(file))
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const pkg = readJson('package.json')
const lockfile = readJson('package-lock.json')
const readme = read('README.md')
const changelog = read('CHANGELOG.md')
const migrating = read('MIGRATING.md')
const version = pkg.version
const escapedVersion = escapeRegExp(version)

test('package-lock root versions and dependency metadata match package.json', () => {
  assert.equal(
    lockfile.version,
    version,
    `package-lock.json version must match package.json (${version})`,
  )
  const rootPkg = lockfile.packages?.['']
  assert.equal(
    rootPkg?.version,
    version,
    `package-lock.json packages[""] version must match package.json (${version})`,
  )
  for (const field of [
    'license',
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'peerDependenciesMeta',
    'engines',
  ]) {
    assert.deepEqual(
      rootPkg?.[field],
      pkg[field],
      `package-lock.json packages[""].${field} drifted from package.json; run \`npm install --package-lock-only\` to sync`,
    )
  }
})

test('README pins the current package version in its unpkg stylesheet example', () => {
  const pinnedVersions = [
    ...readme.matchAll(/https:\/\/unpkg\.com\/tw-fade@([^/\s"']+)\/dist\/tw-fade\.css/g),
  ].map((match) => match[1])

  assert.ok(
    pinnedVersions.length > 0,
    'README.md must include a version-pinned tw-fade unpkg stylesheet URL',
  )
  assert.deepEqual(
    [...new Set(pinnedVersions)],
    [version],
    `README.md unpkg stylesheet URLs must pin tw-fade@${version}`,
  )
})

test('CHANGELOG has a dated section for the current package version', () => {
  assert.match(
    changelog,
    new RegExp(`^## \\[${escapedVersion}\\] - \\d{4}-\\d{2}-\\d{2}$`, 'm'),
    `CHANGELOG.md must include "## [${version}] - YYYY-MM-DD"`,
  )
})

test('CHANGELOG Unreleased and current release links match the package version', () => {
  const expected = `https://github.com/petekp/tw-fade/compare/v${version}...HEAD`
  const match = changelog.match(/^\[Unreleased\]:\s*(\S+)$/m)

  assert.ok(match, 'CHANGELOG.md must define an [Unreleased] comparison link')
  assert.equal(match[1], expected, `[Unreleased] must compare from v${version}`)

  const releaseMatch = changelog.match(
    new RegExp(`^\\[${escapedVersion}\\]:\\s*(\\S+)$`, 'm'),
  )
  assert.ok(
    releaseMatch,
    `CHANGELOG.md must define a [${version}] comparison link`,
  )
  assert.match(
    releaseMatch[1],
    new RegExp(`^https://github\\.com/petekp/tw-fade/compare/v\\S+\\.\\.\\.v${escapedVersion}$`),
    `[${version}] comparison link must end at v${version}`,
  )
})

test('MIGRATING.md versioned sections stay linked in CHANGELOG.md and README.md', () => {
  const readmeMigrating = readme.match(/^## Migrating\s*\n([\s\S]*?)(?=\n## |$)/m)
  assert.ok(readmeMigrating, 'README.md must include a "## Migrating" section')

  const versions = [...migrating.matchAll(/^## Migrating to (\d+\.\d+\.\d+)\s*$/gm)].map(
    (match) => match[1],
  )
  assert.ok(versions.length > 0, 'MIGRATING.md must define versioned migration sections')

  for (const targetVersion of versions) {
    const slug = `migrating-to-${targetVersion.replace(/\./g, '')}`
    const expectedLink = `./MIGRATING.md#${slug}`
    const sectionRe = new RegExp(
      `^## \\[${escapeRegExp(targetVersion)}\\] - \\d{4}-\\d{2}-\\d{2}\\n+\\*\\*Migration:\\*\\*\\s*(.+)$`,
      'm',
    )
    const section = changelog.match(sectionRe)
    assert.ok(
      section,
      `CHANGELOG.md must have a dated "## [${targetVersion}]" section starting with "**Migration:**"`,
    )
    assert.notEqual(
      section[1].trim(),
      'None.',
      `CHANGELOG.md [${targetVersion}] says "**Migration:** None.", contradicting MIGRATING.md "## Migrating to ${targetVersion}"; link ${expectedLink}`,
    )
    assert.ok(
      section[1].includes(expectedLink),
      `CHANGELOG.md [${targetVersion}] "**Migration:**" line must link ${expectedLink}`,
    )
    assert.ok(
      readmeMigrating[1].includes(expectedLink),
      `README.md "## Migrating" must link ${expectedLink} for MIGRATING.md "## Migrating to ${targetVersion}"`,
    )
  }
})
