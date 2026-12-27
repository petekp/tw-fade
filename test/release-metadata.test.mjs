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
const allReleases = changelog + read('docs/changelog-0.7-to-0.10.md')
const migrating = read('MIGRATING.md')
const version = pkg.version
const escapedVersion = escapeRegExp(version)

test('package-lock root versions match package.json', () => {
  assert.equal(
    lockfile.version,
    version,
    `package-lock.json version must match package.json (${version})`,
  )
  assert.equal(
    lockfile.packages?.['']?.version,
    version,
    `package-lock.json packages[""] version must match package.json (${version})`,
  )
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

test('CHANGELOG Unreleased link compares from the current package tag', () => {
  const expected = `https://github.com/petekp/tw-fade/compare/v${version}...HEAD`
  const match = changelog.match(/^\[Unreleased\]:\s*(\S+)$/m)

  assert.ok(match, 'CHANGELOG.md must define an [Unreleased] comparison link')
  assert.equal(match[1], expected, `[Unreleased] must compare from v${version}`)
})

test('CHANGELOG links the current release to its comparison', () => {
  assert.match(
    changelog,
    new RegExp(`^\\[${escapedVersion}\\]: https://github\\.com/petekp/tw-fade/compare/v\\S+\\.\\.\\.v${escapedVersion}$`, 'm'),
    `CHANGELOG.md must define a [${version}] comparison link that ends at v${version}`,
  )
})

test('package-lock dependency ranges match package.json', () => {
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'peerDependenciesMeta', 'engines']) {
    assert.deepEqual(
      lockfile.packages[''][field],
      pkg[field],
      `package-lock.json ${field} differs from package.json. Run npm install --package-lock-only`,
    )
  }
})

test('each versioned migration is linked from its release', () => {
  const versions = [...migrating.matchAll(/^## Migrating to (\d+\.\d+\.\d+)$/gm)].map((match) => match[1])
  assert.ok(versions.length > 0, 'MIGRATING.md must have versioned sections')

  for (const release of versions) {
    const migration = allReleases.match(
      new RegExp(`^## \\[${escapeRegExp(release)}\\] - .+\\n+\\*\\*Migration:\\*\\* (.+)$`, 'm'),
    )?.[1]
    const link = `MIGRATING.md#migrating-to-${release.replaceAll('.', '')}`
    assert.ok(migration?.includes(link), `The ${release} changelog entry must link ${link} in its Migration line`)
  }
})
