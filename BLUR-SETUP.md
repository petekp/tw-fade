# Blur setup

Use plain div wrappers with your existing children. Rendering uses GPU-composited CSS overlays with no SVG `<filter>` graphs, PNG mask assets, framework dependency, or browser blur JavaScript.

## Automatic setup for Vite

From an npm + Vite client-side HTML app, preview then apply:

```sh
npx tw-fade init --dry-run
npx tw-fade init --yes
```

`--dry-run` previews every change safely; omitting `--yes` in a non-interactive shell exits with code `2` and leaves all files untouched.

The command installs tw-fade as a build dependency (or keeps compatible `file:`, tarball, `workspace:*`, and matching installed versions intact), adds `tw-fade.vite.mjs`, and updates the existing `dev` and `build` scripts. Your original Vite config and application files stay intact. The helper loads your config and adds the build plugin. Ownership metadata lives in `package.json`; no settings JSON is needed for defaults. Pass `--undo` to revert `tw-fade.vite.mjs` and restore your original scripts while preserving `tw-fade.config.json`.

Run your normal `npm run dev` or `npm run build`. The plugin generates CSS and injects a `<link data-tw-fade-css>` stylesheet tag into each HTML entry. You do not paste SVG, import `tw-fade/blur.css`, or add a runtime component. The emitted `blur-*.css` stylesheet already bundles the standalone base opacity fade utilities alongside band-sized compositor blur rules; keep `@import "tw-fade";` in your app stylesheet only if you also use Tailwind responsive variants or arbitrary fade sizes, and both stylesheets safely coexist. No inline SVG filter bloat or `.png` mask assets are emitted.

Automatic setup supports npm projects (plus pre-installed pnpm/yarn/bun workspaces) with a root `index.html`, ordinary Vite dev/build commands (`vite`, `vite dev`, `vite serve`, `tsc -b`, `tsc --noEmit`), and an ESM Vite config. It refuses custom shell commands, SSR frameworks, conflicting files, and edited installer-owned files, pointing directly to the manual plugin or standalone CLI path. It preserves an existing production dependency's scope when upgrading. The plugin is verified with Vite 5 through 8 and requires Node.js 20.19 or newer.

## Add the wrapper

```html
<!-- Plain HTML / CSS -->
<div class="card">
  <div class="card-frame fade-blur-frame">
    <div class="messages fade-blur-scroll fade-blur-y" tabindex="0" aria-label="Messages">
      <div class="content">
        <!-- Your existing content and interactive children -->
      </div>
    </div>
  </div>
</div>

<!-- Tailwind v4 retrofit: borders and shadows go on a wrapper, never on the frame -->
<div class="rounded-[13px] border border-zinc-800 shadow-lg">
  <div class="fade-blur-frame [--fade-blur-corner-radius:12px] bg-zinc-900 [will-change:filter]">
    <div class="fade-blur-scroll fade-y fade-blur-y h-96" tabindex="0" aria-label="Messages">
      <div class="p-4">
        <!-- Your existing content and interactive children -->
      </div>
    </div>
  </div>
</div>
```

```css
.card {
  border-radius: 12px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 15%);
}
.card-frame {
  --fade-blur-corner-radius: 12px;
  background-color: white;
  will-change: filter;
}
.messages { height: 24rem; }
.content { padding: 1rem; }
```

The frame owns its background, equal-radius round corners, `fade-travel-*`, zero-specificity `min-inline-size: 0`, and the scroller's keyboard focus outline. The inner div owns scrolling and clips the effect. The renderer adds no background, padding, or rim. Keep padding, borders and shadows off these structural elements (put borders and shadows on a wrapper, as in both examples), keep `transform`, `will-change`, `filter`, and `backdrop-filter` off `.fade-blur-scroll`, and place content spacing inside the scroller. Inside CSS Grid containers without explicit `minmax(0, 1fr)` columns (or fixed widths), implicit `auto` grid tracks can still expand horizontal scrollers to content width unless constrained.

Add `fade-y` beside `fade-blur-y` for both effects. Precompiled scrollers match literal unprefixed `fade-blur-always` and `fade-blur-none` mode classes, along with `-x` and `-y` axis forms, directly on the scrolling child. `fade-scrollbar-safe-*` shields classic scrollbars from opacity masks and backdrop blur gutters on either wrapper element. Put authored borders and shadows on the wrapper. Style the frame's focus outline with `.card-frame:has(> .messages:focus-visible)`.

Across Chromium, Firefox, and Safari 26+, the precompiled setup renders blur through hardware-composited `backdrop-filter` band overlays sized to each active edge strip (`::before` and `::after` on `.fade-blur-frame` for standard blur, automatically adding `.fade-blur-scroll::before`/`::after` for zero-DOM 2-layer progressive blur, or upgrading to 5-layer progressive blur if four `.fade-blur-layer` spans are present inside `.fade-blur-frame`). Composited descendants (`will-change: transform`, animations, video, canvas) stay blurred at frame rate; transparent frame backgrounds also soften inside edge bands, and bright-on-dark rounded corners can show a subtle `0.10` corner rim. Older Safari and Firefox releases lacking the required CSS features keep opacity fading only.

The blur bands can darken a rounded frame's corners, because the blur reads the page just outside the curve. Give the frame an opaque `background-color` and add `will-change: filter`. The frame then becomes the bands' Backdrop Root, so they read only the frame and its content, in Chromium, Firefox and Safari. Firefox ignores a filter that changes nothing, such as `filter: brightness(1)`, so use `will-change`. Add it only with an opaque background: on a transparent or translucent frame it leaves the scrolled content sharp under the blur. The frame looks the same, but the browser gives it its own compositing layer, and a `backdrop-filter` inside the frame can no longer read past it.

The bands also read everything the frame paints, so a `border`, `outline` or `box-shadow` on the frame can tint the corners. Put borders and shadows on a wrapper around the frame instead, with a border radius equal to the frame's `--fade-blur-corner-radius` plus the border width.

For a translucent or frosted-glass card, leave `will-change: filter` and any `backdrop-filter` off the frame. On a see-through frame, either one confines the bands to the frame's own mostly transparent layer, so the content under them stays sharp. Paint frosted glass on a `.fade-blur-surface` element instead, placed as the frame's first child. tw-fade stretches it to the frame's size and corner radius and keeps it under the scroller and the bands. The blur bands would read the page just outside the rounded corners and show it as a haze, most visibly on dark glass over a light page. So on a frame with a surface, the bands fade out near each corner. While the list is scrolled away from an edge, the content near that edge's corners fades out too, and the corners show only the glass. 2-layer progressive blur skips that content fade, so content stays visible in its corners. An opacity fade class on the scroller, such as `fade-y` or `fade-x`, replaces the content fade with its own. A plain tinted card needs no surface: the page outside its corners is the same page that shows through it, so the corner bleed is barely visible.

```html
<div class="fade-blur-frame glass-frame">
  <div class="fade-blur-surface glass" aria-hidden="true"></div>
  <div class="fade-blur-scroll fade-y fade-blur-y">…</div>
</div>
```

```css
.glass-frame {
  --fade-blur-corner-radius: 16px;
}
.glass {
  background-color: rgb(255 255 255 / 12%);
  backdrop-filter: blur(18px) saturate(1.4);
}
```

`@media (prefers-reduced-transparency: reduce)` disables blur in Chromium and Firefox while keeping opacity fades active. Safari does not yet expose the operating system Reduced Transparency setting to CSS. `@media (forced-colors: active)` disables blur in High Contrast modes.

## Configure strength and progressive blur

Standard blur defaults to strength 3. To customize it, optionally create `tw-fade.config.json` with 1 to 4 named profiles:

```json
{
  "$schema": "https://unpkg.com/tw-fade/tw-fade.config.schema.json",
  "version": 1,
  "profiles": {
    "default": { "axis": "y", "strength": 6 },
    "reading": { "axis": "y", "strength": 3, "progressive": true },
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

Valid profile names match `/^[a-z][a-z0-9-]{0,31}$/` and cannot use reserved tokens (`constructor`, `x`, `y`, `top`, `bottom`, `start`, `end`, `frame`, `scroll`, `layer`, `surface`, `none`, `always`, `auto`, `sm`, `md`, `lg`, or `(auto|always|none)-(x|y|top|bottom|start|end)`; see [`tw-fade.config.schema.json`](./tw-fade.config.schema.json)).

Profiles can share a page. `progressive: true` enables 2-layer progressive edge blur with zero extra DOM markup, or 5-layer progressive edge blur when four `<span class="fade-blur-layer" aria-hidden="true"></span>` elements are placed inside `.fade-blur-frame`.

Strength accepts finite, nonnegative values in nominal CSS pixels. Bands occupy 20% of each selected edge and fade in smoothly with `--tw-fade-travel` (default `32px`). Corner radius and container sizing remain CSS settings. Rebuild to change profiles. The dev server reloads when the settings file changes.

For horizontal profiles, set explicit `dir="ltr"` or `dir="rtl"` on the frame. CSS direction alone and `dir="auto"` are unsupported. This setup supports one axis per scroller. Use the [per-instance generator](./BLUR.md) for individual edges or different band sizes.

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

A preset is encoded configuration data, not executable code. `preset` exports `tw-fade.config.json` or verified installer defaults; it refuses to guess settings passed inline to `twFade(...)`. `check` validates `tw-fade.config.json`, direct `tw-fade/vite` setups, or standalone `tw-fade generate` manifests. Pass `--dist <dir>` to verify that every emitted HTML entry contains `<link data-tw-fade-css>`, with every referenced `blur*.css` present on disk (`--json` outputs `{ ok, mode, profiles, classes, checkedHtml, missingAssets, errors }`). It also fails a horizontal blur frame in that HTML without an explicit `dir="ltr"` or `dir="rtl"`, and a page that uses a profile class without the stylesheet link. `check` reads only the emitted HTML files, so frames that a client-side app renders at runtime need the same checks in a browser. `check` does not replace a live browser pixel check.

For inline plugin options, use `encodePreset(config)` from `tw-fade/presets` in your build tooling. An existing settings file is never overwritten by an imported preset.

## Other build systems and hosting

Use the [standalone generator](./docs/blur-manual.md) to prepare files for any static build or server template. A generated ownership manifest protects local edits on subsequent runs.

Serve the generated CSS over HTTP(S) allowed by your policy. A strict `default-src 'none'; style-src 'self'` policy can load the generated resources. The plugin adds no browser script and never changes your policy. Your app's own styles and scripts must also comply. Direct `file://` access is unsupported.

See [browser rendering limits](./BLUR.md#browser-rendering-limits) for engine behavior and caveats across Chromium, Firefox, and Safari.
