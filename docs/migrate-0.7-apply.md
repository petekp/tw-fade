# Migrate from 0.6.x: apply and verify

Complete the [inventory and horizontal ledger](./migrate-0.7-inventory.md) first.

## Step 3: Apply the safe renames

**Action**

Apply these exact token or prefix replacements only. Tailwind variants stay in place, such as `sm:fade-t` to `sm:fade-top`.

| Old | New |
| --- | --- |
| `fade-xy` | `fade` |
| `fade-t` | `fade-top` |
| `fade-b` | `fade-bottom` |
| `fade-static` | `fade-always` |
| `fade-size-t-*` | `fade-size-top-*` |
| `fade-size-b-*` | `fade-size-bottom-*` |
| `fade-range-*` | `fade-travel-*` |
| `fade-clear-t-*` | `fade-clear-top-*` |
| `fade-clear-b-*` | `fade-clear-bottom-*` |
| `fade-clear-xy-*` | `fade-clear-*` |
| `--fade-range-*` | `--fade-travel-*` |
| `--fade-clear-t` | `--fade-clear-top` |
| `--fade-clear-b` | `--fade-clear-bottom` |
| `--fade-clear-xy` | `--fade-clear` |

Match whole tokens. Do not replace `fade-r` inside `fade-range-*`. The trailing hyphen protects the prefix replacements and preserves suffixes that are valid for each family:

- size and travel accept named theme values or bracketed lengths and percentages
- clear zones accept named theme values, bracketed lengths and percentages, bare integers, and `-var`

If an old token uses another suffix form, stop and verify it. It may never have compiled.

These names do not change:

- `fade-x` and `fade-y`
- `fade-size-x-*` and `fade-size-y-*`
- `fade-clear-x-*` and `fade-clear-y-*`

Version 0.7.0 changed the default travel from `md` to `sm`. If the old default distance must be retained, add `fade-travel-md`. This retains the distance, not the old edge-opacity model.

**Expected result**

Only reviewed horizontal Migrate matches, intentional Retain matches, and derived Regenerate matches remain.

**Stop if**

A replacement changes a larger token or produces a class that is not listed here.

## Step 4: Apply the horizontal ledger

**Action**

Apply each approved row from Step 2. Mark it complete and review the full site after each change.

Do not rerun a blind left-to-start or right-to-end replacement. RTL mappings can require the opposite suffix.

**Expected result**

All Migrate-bucket horizontal rows are complete, and each fade uses the same semantic suffix as its size and clear-zone settings.

**Stop if**

The rendered direction or intended edge no longer matches the ledger. Update the row or ask before continuing.

## Step 5: Update the dependency or CDN URL

### Package manager

Run the command for the repository's package manager from the package that owns the dependency:

```bash
npm install --save-exact tw-fade@X.Y.Z
pnpm add --save-exact tw-fade@X.Y.Z
yarn add --exact tw-fade@X.Y.Z
bun add --exact tw-fade@X.Y.Z
```

Run only one command and add the matching section flag below. Let the package manager update the lockfile. Do not edit the lockfile by hand.

Preserve the existing manifest section:

| Existing section | npm flag | pnpm flag | Yarn or Bun flag |
| --- | --- | --- | --- |
| `dependencies` | no section flag | no section flag | no section flag |
| `devDependencies` | `--save-dev` | `--save-dev` | `--dev` |
| `optionalDependencies` | `--save-optional` | `--save-optional` | `--optional` |
| `peerDependencies` | `--save-peer` | stop and follow repository policy | `--peer` |

pnpm's `--save-peer` also adds the package to `devDependencies`, so it does not preserve a peer-only declaration. If the package appears in more than one section, a table cell says stop, or the package manager does not support the required section, stop and follow the repository's dependency policy. A default add command can collapse a peer or optional dependency into `dependencies`.

In a workspace, preserve the existing workspace or filter syntax and update the package that declares `tw-fade`.

### Prebuilt CSS

Preserve the current CDN provider and asset path. Change only its version syntax to the exact target. For an existing unpkg URL, use:

```html
<link rel="stylesheet" href="https://unpkg.com/tw-fade@X.Y.Z/dist/tw-fade.css" />
```

Do not switch providers unless the task asks for it. If the link has an `integrity` attribute, update it with the hash for the exact target asset. A stale hash makes the browser reject the stylesheet. Stop if the new hash cannot be verified.

If the project uses both a package and the CDN, update both.

**Expected result**

The manifest and lockfile, or every CDN URL, name the exact target version. Existing dependency sections, CDN providers, and asset paths are unchanged unless the task explicitly changes them. Every integrity hash matches the target asset.

**Stop if**

The install command changes the package manager, moves `tw-fade` to another manifest section, rewrites unrelated dependencies, or resolves a different `tw-fade` version.

## Step 6: Verify

### 1. Verify the resolved version

Use the matching command:

```bash
npm ls tw-fade --depth=0
pnpm list tw-fade --depth=0
yarn why tw-fade
bun pm ls
```

Run only one. Confirm it reports `X.Y.Z`. For CDN use, inspect every `tw-fade` URL and confirm the same exact pin, provider, path, and matching integrity hash.

### 2. Repeat the old-token scan

Run both Step 1 scans again and classify every remaining result.

`rg` exit codes mean:

- `0`: one or more matches were found
- `1`: no matches were found
- `2` or higher: the scan failed

For the removed-token scan, exit `0` can still pass when every match is in the Retain bucket. Exit `1` also passes. The required result is zero Migrate or Regenerate matches, not zero matches across history and negative tests.

For the review-only `fade-x` scan, authored matches remain. Every RTL or dynamic surface must have a completed review row.

### 3. Review the diff

For Git, set `MIGRATION_BASELINE_DIR` to the recorded Step 0 directory, then run:

```bash
git status --short > "$MIGRATION_BASELINE_DIR/final-status.txt"
git diff --binary > "$MIGRATION_BASELINE_DIR/final-unstaged.patch"
git diff --cached --binary > "$MIGRATION_BASELINE_DIR/final-staged.patch"
git diff --check > "$MIGRATION_BASELINE_DIR/final-unstaged-check.txt" 2>&1 || true
git diff --cached --check > "$MIGRATION_BASELINE_DIR/final-staged-check.txt" 2>&1 || true
diff -u "$MIGRATION_BASELINE_DIR/status.txt" "$MIGRATION_BASELINE_DIR/final-status.txt"
diff -u "$MIGRATION_BASELINE_DIR/unstaged.patch" "$MIGRATION_BASELINE_DIR/final-unstaged.patch"
diff -u "$MIGRATION_BASELINE_DIR/staged.patch" "$MIGRATION_BASELINE_DIR/final-staged.patch"
diff -u "$MIGRATION_BASELINE_DIR/unstaged-check.txt" "$MIGRATION_BASELINE_DIR/final-unstaged-check.txt"
diff -u "$MIGRATION_BASELINE_DIR/staged-check.txt" "$MIGRATION_BASELINE_DIR/final-staged-check.txt"
```

`diff` exits `1` when it prints a difference. That is expected for migration-owned changes. Inspect every printed hunk and confirm it belongs to the migration. Existing unrelated hunks and untracked-file hashes must remain unchanged. The final check output must contain no new whitespace errors.

Without Git, use the Step 0 snapshot tool to compare every edited file and the file list. Confirm that all differences belong to the migration and unrelated files match the baseline.

### 4. Run the project's checks

Read the package scripts and contributor instructions. Run the existing build and relevant test commands with the repository's package manager. Each command must exit `0`.

Regenerate derived files through their owning build command, then repeat the old-token scan.

### 5. Check horizontal scrollers in LTR and RTL

Test each affected horizontal scroller with the same direction mechanism used in production. Run the positional matrix in Chrome or Edge 120+, or Safari 26+, where scroll-driven fades and direction-aware horizontal routing both work.

| Scroll position | Expected selected-edge behavior |
| --- | --- |
| start | the start edge is clear; the end edge fades if selected |
| middle | every selected horizontal edge fades |
| end | the start edge fades if selected; the end edge is clear |

Repeat the three positions in LTR and RTL. Confirm that:

- each one-sided fade stays on the intended semantic or physical edge
- its size and clear zone stay on that same edge
- `fade-x` still selects the intended pair of edges

Test fallback browsers separately. Safari 17.x, Safari 18.x, and release Firefox keep every selected fade statically on at all scroll positions. Confirm the intended physical edge, size, and clear zone, but do not expect the fade amount to change while scrolling. Chrome 115 through 119 is not a valid RTL acceptance browser because it maps `start` and `end` to LTR edges.

### 6. Close the ledger

Report:

```text
Target version:
Required migrations through target:
Install path, package manager, and manifest section:
CDN provider, path, and integrity status:
Baseline snapshot:
Files migrated:
Generated files rebuilt:
Retained matches and reasons:
Horizontal decisions:
fade-x reviews:
Build and test commands:
LTR, RTL, and fallback-browser checks:
Unresolved items:
```

The migration is incomplete if `Unresolved items` is not empty.

## Recovery and resuming

Keep unrelated work intact. If a step fails, revert only the migration hunks you own, using an inverse patch or targeted version-control operation. Do not run a broad reset or checkout.

The inventory and safe-renames steps can be repeated. Resume horizontal work from the ledger. Do not reconstruct intent from already-renamed tokens.

## New utilities available in 0.7+

These utilities have no 0.6.x equivalent:

- `fade-none`, `fade-none-x`, and `fade-none-y` disable selected fades
- `fade-always-x` and `fade-always-y` pin selected fades at full strength

They change fade amount, not edge selection. Pair them with a direction utility.

## Why Plain Directions

Vertical edges use physical names: `fade-top`, `fade-bottom`, and `fade-y`. Horizontal edges use logical names: `fade-start` and `fade-end`. Only the horizontal axis changes with text direction.

This matches Tailwind's mix of physical top and bottom insets with logical start and end spacing. It also avoids public `fade-left` and `fade-right` aliases that would silently select the wrong semantic edge in RTL.

The test suite rejects representative removed names and unsupported aliases. Do not restore an old name as an alias without making an explicit public API decision.
