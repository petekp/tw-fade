# Blur setup

Use plain div wrappers with your existing children. Rendering uses CSS and SVG, with no framework dependency or browser blur JavaScript.

## Automatic setup for Vite

From an npm + Vite client-side HTML app, preview then apply:

```sh
npx tw-fade init --dry-run
npx tw-fade init --yes
```

`--dry-run` previews every change safely; omitting `--yes` in a non-interactive shell exits with code `2` and leaves all files untouched.

The command installs tw-fade as a build dependency (or keeps compatible `file:`, tarball, `workspace:*`, and matching installed versions intact), adds `tw-fade.vite.mjs`, and updates the existing `dev` and `build` scripts. Your original Vite config and application files stay intact. The helper loads your config and adds the build plugin. Ownership metadata lives in `package.json`; no settings JSON is needed for defaults. Pass `--undo` to revert `tw-fade.vite.mjs` and restore your original scripts while preserving `tw-fade.config.json`.

Run your normal `npm run dev` or `npm run build`. The plugin generates CSS and assets, then inserts the shared SVG definitions into each HTML entry. You do not paste SVG, import `tw-fade/blur.css`, or add a runtime component. The emitted `blur-*.css` stylesheet already bundles the standalone base opacity fade utilities alongside blur rules; keep `@import "tw-fade";` in your app stylesheet only if you also use Tailwind responsive variants or arbitrary fade sizes, and both stylesheets safely coexist. Each precompiled standard profile injects roughly `240 kB` raw inline SVG into HTML (`~4-6 kB` gzipped), and multi-profile or progressive setups increase raw HTML document size proportionally.

Automatic setup supports npm projects (plus pre-installed pnpm/yarn/bun workspaces) with a root `index.html`, ordinary Vite dev/build commands (`vite`, `vite dev`, `vite serve`, `tsc -b`, `tsc --noEmit`), and an ESM Vite config. It refuses custom shell commands, SSR frameworks, conflicting files, and edited installer-owned files, pointing directly to the manual plugin or standalone CLI path. It preserves an existing production dependency's scope when upgrading. The plugin is verified with Vite 5 through 8 and requires Node.js 20.19 or newer.

## Add the wrapper

```html
<!-- Plain HTML / CSS -->
<div class="card fade-blur-frame">
  <div class="messages fade-blur-scroll fade-blur-y" tabindex="0" aria-label="Messages">
    <div class="content">
      <!-- Your existing content and interactive children -->
    </div>
  </div>
</div>

<!-- Tailwind v4 retrofit (use [--fade-blur-corner-radius:...] instead of rounded-*) -->
<div class="fade-blur-frame [--fade-blur-corner-radius:12px] border border-zinc-800 bg-zinc-900 shadow-lg">
  <div class="fade-blur-scroll fade-y fade-blur-y h-96" tabindex="0" aria-label="Messages">
    <div class="p-4">
      <!-- Your existing content and interactive children -->
    </div>
  </div>
</div>
```

```css
.card {
  --fade-blur-corner-radius: 12px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 15%);
}
.messages { height: 24rem; }
.content { padding: 1rem; }
```

The frame owns backgrounds, equal-radius round corners, shadows, zero-specificity `min-inline-size: 0`, and the scroller's keyboard focus outline. The inner div owns scrolling and clips the effect. The renderer adds no background, padding, or rim. Keep padding and borders off these structural elements; place content spacing inside the scroller. Inside CSS Grid containers without explicit `minmax(0, 1fr)` columns (or fixed widths), implicit `auto` grid tracks can still expand horizontal scrollers to content width unless constrained.

Add `fade-y` beside `fade-blur-y` for both effects. Precompiled scrollers match literal unprefixed `fade-blur-always` and `fade-blur-none` mode classes, along with `-x` and `-y` axis forms, directly on the scrolling child. `fade-scrollbar-safe-*` shields classic scrollbars from opacity masks on either wrapper element, while SVG blur still blurs space-consuming classic scrollbars inside the scrolling child in Chromium and Firefox. Put authored shadows on the frame. Style its focus outline with `.card:has(> .messages:focus-visible)`.

In Chromium and Firefox, the renderer owns the scroller's `filter`, `box-shadow`, pseudo-elements, and its first and last children's view-timeline properties. In Safari 26+, the precompiled setup routes blur to a hardware-composited `backdrop-filter` overlay on `.fade-blur-frame::after` (reserving the frame's `::after` pseudo-element) because WebKit bypasses SVG `filter: url(...)` on composited children such as `will-change: transform` elements; transparent frame backgrounds also soften in Safari, rounded corners can show a subtle `0.10` corner rim, and progressive profiles render smoothly as standard single-layer blur. Older Safari releases keep opacity fading only.

`@media (prefers-reduced-transparency: reduce)` disables blur in Chromium while keeping opacity fades active. Safari does not yet expose the operating system Reduced Transparency setting to CSS. `@media (forced-colors: active)` disables blur in High Contrast modes.

## Configure strength and progressive blur

Standard blur defaults to strength 3. To customize it, optionally create `tw-fade.config.json` with 1 to 4 named profiles:

```json
{
  "$schema": "https://unpkg.com/tw-fade/tw-fade.config.schema.json",
  "version": 1,
  "profiles": {
    "default": { "axis": "y", "strength": 6 },
    "reading": { "axis": "y", "strength": 3, "progressive": { "stops": 6 } },
    "rail": { "axis": "x", "strength": 4 }
  }
}
```

Use one profile class on the scrolling child alongside `fade-blur-scroll`:

| Profile key in `profiles` | Axis | Generated selector class |
| :--- | :--- | :--- |
| `"default"` | `"y"` | `fade-blur-y` |
| `"default"` | `"x"` | `fade-blur-x` |
| Any other valid name (`<name>`) | `"x"` or `"y"` | `fade-blur-<name>` (e.g. `fade-blur-reading`, `fade-blur-rail`) |

Valid profile names match `/^[a-z][a-z0-9-]{0,31}$/` and cannot use reserved tokens (`x`, `y`, `top`, `bottom`, `start`, `end`, `frame`, `scroll`, `layer`, `none`, `always`, `auto`, `sm`, `md`, `lg`, `auto-*`, `always-*`, `none-*`).

Profiles can share a page. `progressive: true` selects eight stops, and an object accepts 2 through 12. Standard blur uses one radius. Progressive blur blends increasing radii toward the edges.

Strength accepts finite, nonnegative values in nominal CSS pixels. Combinations exceeding the renderer's work budget are rejected. Bands occupy 20% of each selected edge. Onset uses a fixed `8px` ramp across 8 precompiled steps. Corner radius and container sizing remain CSS settings. Rebuild to change profiles. The dev server reloads when the settings file changes.

For horizontal profiles, set explicit `dir="ltr"` or `dir="rtl"` on the frame. CSS direction alone and `dir="auto"` are unsupported. This setup supports one axis per scroller. Use the [per-instance generator](./BLUR.md) for individual edges, different band sizes, or configurable easing.

## Use your existing Vite config directly

Instead of running `init` (for example with `pnpm`, `yarn`, `bun`, custom dev/build scripts, or CJS configs), install `tw-fade` and add `tw-fade/vite` directly:

```sh
# npm / pnpm / yarn / bun
npm install -D tw-fade
pnpm add -D tw-fade
yarn add -D tw-fade
bun add -d tw-fade
```

```js
import { defineConfig } from 'vite';
import twFade from 'tw-fade/vite';

export default defineConfig({
  plugins: [
    // Omit arguments to read ./tw-fade.config.json (or use defaults), OR pass inline options (never both):
    twFade({
      version: 1,
      profiles: {
        default: { axis: 'y', strength: 6 },
        rail: { axis: 'x', strength: 4 },
      },
    }),
  ],
});
```

This needs no helper file or installer metadata. Pass a configuration object to `twFade(...)` or use the optional JSON file. Using both is rejected. Keep your other plugins and options. The plugin supports Vite client-side `spa` and `mpa` HTML apps and same-origin absolute base paths such as `/` or `/app/`.

## Share settings & verify builds

```sh
npx tw-fade preset
npx tw-fade init --preset tf1.… --yes
npx tw-fade check --dist dist --json
```

A preset is encoded configuration data, not executable code. `preset` exports `tw-fade.config.json` or verified installer defaults; it refuses to guess settings passed inline to `twFade(...)`. `check` validates `tw-fade.config.json`, direct `tw-fade/vite` setups, or standalone `tw-fade generate` manifests. Pass `--dist <dir>` to verify that every emitted HTML entry contains `<link data-tw-fade-css>` and one deduplicated `<svg class="tw-fade-filter-bank" data-tw-fade-bank>`, with every referenced `blur*.css` and `mask-*.png` present on disk (`--json` outputs `{ ok, mode, profiles, classes, checkedHtml, missingAssets, duplicateFilterIds, errors }`). `check` does not replace a live browser pixel check.

For inline plugin options, use `encodePreset(config)` from `tw-fade/presets` in your build tooling. An existing settings file is never overwritten by an imported preset.

## Other build systems and hosting

Use the [standalone generator](./docs/blur-manual.md) to prepare files for any static build or server template. It requires one inline SVG include per document. `filters.json` is optional with `--json`; the generated ownership manifest protects edits on subsequent runs.

The Vite integration emits separate PNG masks alongside its stylesheet while keeping SVG filter definitions inline in each HTML document. Serve the generated output over HTTP(S) with CSS and image requests allowed by your policy. A strict `style-src 'self'; img-src 'self'` policy can load the generated resources. The plugin adds no browser script and never changes your policy. Your app's own styles and scripts must also comply. Direct `file://` access is unsupported.

See [browser rendering limits](./BLUR.md#browser-rendering-limits) for engine differences across Chromium, Firefox, and Safari. Standard single-pass blur is the best default for scrolling throughput; in Firefox, progressive blur runs multiple CPU convolution passes, so reserve progressive blur for a single visible scroller with moderate stops (`4` to `6`).
