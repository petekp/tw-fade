# Migrate from 0.6.x: inventory

## Migrating from tw-fade 0.6.x to 0.7+

Use this procedure to replace the 0.6.x API and install an exact 0.7.0-or-newer release.

If the project already resolves 0.7.0 or newer but still contains 0.6.x names, treat it as a partial migration. Do not downgrade it.

## Completion criteria

The migration is complete when:

- the project resolves the requested exact version of `tw-fade`
- every old token in authored code has been replaced and derived output has been regenerated
- every retained old token is classified as history or a negative test
- every horizontal replacement has a recorded direction and edge decision
- every `fade-x` surface that can render in RTL has been reviewed
- the build, tests, and LTR/RTL checks pass
- unrelated working-tree changes remain untouched

Keep the horizontal occurrence ledger described below until verification is complete. It makes the procedure safe to resume after a partial edit.

## Step 0: Record the starting state and target

**Action**

1. Capture the starting state. Do not clean or reset existing changes.

   For Git, save the status and both tracked diffs outside the repository:

   ```bash
   MIGRATION_BASELINE_DIR="$(mktemp -d)"
   printf '%s\n' "$MIGRATION_BASELINE_DIR"
   git status --short > "$MIGRATION_BASELINE_DIR/status.txt"
   git diff --binary > "$MIGRATION_BASELINE_DIR/unstaged.patch"
   git diff --cached --binary > "$MIGRATION_BASELINE_DIR/staged.patch"
   git diff --check > "$MIGRATION_BASELINE_DIR/unstaged-check.txt" 2>&1 || true
   git diff --cached --check > "$MIGRATION_BASELINE_DIR/staged-check.txt" 2>&1 || true
   ```

   Record the printed directory. If unrelated untracked files exist, record their hashes or make a separate backup because Git diffs do not include their contents.

   Without Git, use the project's snapshot or backup tool to capture a before-diff and file list. Stop if there is no way to compare the final files with this baseline.
2. Find how the project loads `tw-fade`:
   - a dependency in a package manifest
   - a pinned or floating CDN URL
   - both
3. For package installs, identify the package manager from the `packageManager` field first, then its lockfile. If the signals disagree, stop and ask which package manager owns the lockfile.
4. Record the currently resolved version and the manifest section that declares it: `dependencies`, `devDependencies`, `peerDependencies`, or `optionalDependencies`.
5. Record the exact target as `X.Y.Z`. Use the version named in the task. If the task says “current” or “latest,” resolve the current stable registry version and record the returned number:

   ```bash
   npm view tw-fade version
   ```

   Verify every target, including an explicitly requested one:

   ```bash
   npm view tw-fade@X.Y.Z version
   ```

   The command must return exactly `X.Y.Z`. Use the package manager's registry-query equivalent if npm is unavailable. If the registry is unavailable, stop and ask. Do not guess and do not commit a floating `latest` target.
6. Read each `**Migration:**` line from 0.7.0 through `X.Y.Z`. Start with `docs/changelog-0.7-to-0.10.md`, then continue in `CHANGELOG.md`. Follow every later required migration in release order. This guide is complete only for the 0.7.0 API break.

**Expected result**

You have the starting worktree state, install path, package manager, current version, and exact target version.

**Stop if**

- the target is older than 0.7.0
- the currently resolved version is older than 0.6.0 and earlier migration steps have not been supplied
- the target would downgrade the currently resolved version
- a release after 0.7.0 requires a migration that has not been completed
- more than one lockfile appears authoritative
- the install path or current version cannot be established

## Step 1: Inventory and classify old tokens

**Action**

Run this scan from the project root:

```bash
rg -nP --hidden \
  -g '!**/.git/**' \
  -g '!**/node_modules/**' \
  -g '!**/vendor/**' \
  '(?<![\w-])fade-(?:t|b|l|r|xy|static)(?![\w-])|(?<![\w-])fade-size-(?:t|b|l|r)-|(?<![\w-])fade-clear-(?:t|b|l|r|xy)-|(?<![\w-])fade-range-|--fade-range-|(?<![\w-])--fade-clear-(?:t|b|l|r|xy)(?![\w-])' .
```

Run a second, review-only scan for `fade-x`. Its name stays the same, but its RTL start/end behavior changed:

```bash
rg -nP --hidden \
  -g '!**/.git/**' \
  -g '!**/node_modules/**' \
  -g '!**/vendor/**' \
  '(?<![\w-])fade-x(?![\w-])' .
```

The second scan is not a rename list. Identify authored markup or components that render a scroller. Prose, API definitions, negative tests, and generated selectors do not need a review row.

Also inspect class builders, safelists, direction enums, and lookup tables for split names such as `fade-${edge}`. The scan only finds assembled tokens.

Classify each result from the removed-token scan before editing:

| Bucket | Examples | Action |
| --- | --- | --- |
| Migrate | authored runtime code, configuration, styles, and current examples | edit |
| Retain | changelogs, historical migration notes, and negative test fixtures | leave in place and record why |
| Regenerate | compiled CSS, bundles, snapshots, and other derived files | update the source, then regenerate |
| Ignore | dependencies, caches, and third-party vendored code | do not edit |

Do not hand-edit generated files or dependencies.

For every Migrate-bucket result in the left or right families, create an occurrence ledger before changing it. Add a review row for each `fade-x` surface that can render in RTL or has dynamic direction, even though its replacement is `unchanged`. Retained history and negative fixtures need only their bucket reason. Derived files inherit the decision from their authored source.

| File and line | Old token or property | Direction source | Possible direction | Intended edge | Replacement | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `src/example.tsx:42` | `fade-l fade-size-l-xl` | inherited `dir` | LTR only | physical left | `fade-start fade-size-start-xl` | pending |

Direction can come from the root `<html dir>`, an inherited `dir` attribute, a component prop, or locale state. Record `LTR only`, `RTL only`, `dynamic`, or `unknown`.

The `:dir()` selector follows document directionality. A CSS-only `direction: rtl` declaration is not enough. Trace the rendered `dir` attribute or inherited document direction.

**Expected result**

Every removed-token match has a bucket. Every left/right Migrate-bucket match and every affected `fade-x` surface has a ledger row.

**Stop if**

A horizontal Migrate-bucket site has unknown direction or unknown edge intent. Ask before changing it.

## Step 2: Decide every horizontal mapping

The 0.6.x left and right names are physical. The 0.7+ start and end names follow text direction.

Choose the new suffix from the intended edge:

| Intended edge | Direction at runtime | New suffix |
| --- | --- | --- |
| inline start | any | `start` |
| inline end | any | `end` |
| physical left | LTR only | `start` |
| physical left | RTL only | `end` |
| physical right | LTR only | `end` |
| physical right | RTL only | `start` |
| fixed physical left or right | dynamic | no single public token |
| unknown | any | stop and ask |

A fixed physical edge under dynamic direction needs an approved direction-conditional mapping. Do not choose one suffix by guesswork.

Enumerate both class strings so Tailwind can detect them. This example preserves the physical left edge:

```js
const physicalLeftFade = {
  ltr: 'fade-start fade-size-start-xl fade-clear-start-var',
  rtl: 'fade-end fade-size-end-xl fade-clear-end-var',
}
```

For a physical right edge, use `end` in LTR and `start` in RTL. Switch the matching custom property too: physical left uses `--fade-clear-start` in LTR and `--fade-clear-end` in RTL; physical right uses the reverse. Apply the same branch to every bare, size, clear, and `-var` class at the site. Do not construct partial class names such as `fade-${suffix}` at runtime.

Apply the chosen suffix to the whole site:

| Old left family | Old right family | New form |
| --- | --- | --- |
| `fade-l` | `fade-r` | `fade-{suffix}` |
| `fade-size-l-*` | `fade-size-r-*` | `fade-size-{suffix}-*` |
| `fade-clear-l-*` | `fade-clear-r-*` | `fade-clear-{suffix}-*` |
| `fade-clear-l-var` | `fade-clear-r-var` | `fade-clear-{suffix}-var` |
| `--fade-clear-l` | `--fade-clear-r` | `--fade-clear-{suffix}` |

Use one chosen suffix for the direction, size, and clear-zone settings that describe the same edge. A mixed replacement can put the fade and its dimensions on opposite physical edges in RTL.

`fade-x` keeps its name and still selects both horizontal edges. Its start/end size and clear-zone settings swap physical sides in RTL, so review every left/right setting paired with it.

**Expected result**

Every horizontal ledger row has an approved replacement.

**Stop if**

Any row has unknown intent, lacks an approved replacement, or maps one site's direction, size, clear, and custom-property settings inconsistently.


Continue with [applying and verifying the migration](./migrate-0.7-apply.md).
