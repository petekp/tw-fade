# Blur setup

Use plain div wrappers with your existing children. Rendering uses CSS and SVG, with no framework dependency or browser blur JavaScript.

## Automatic setup for Vite

From an npm + Vite client-side HTML app, run:

```sh
npx tw-fade init
```

Review the printed changes and confirm. Use `--dry-run` to preview them or `--yes` to apply them without prompting.

The command installs tw-fade as a build dependency, adds `tw-fade.vite.mjs`, and updates the existing `dev` and `build` scripts. Your original Vite config and application files stay intact. The helper loads your config and adds the build plugin. Ownership metadata lives in `package.json`; no settings JSON is needed for defaults.

Run your normal `npm run dev` or `npm run build`. The plugin generates CSS and assets, then inserts the shared SVG definitions into each HTML entry. You do not paste SVG or add a runtime component.

Automatic setup supports npm projects with a root `index.html`, ordinary Vite dev/build commands, and an ESM Vite config. It refuses custom shell commands, SSR frameworks, conflicting files, and edited installer-owned files. It preserves an existing production dependency's scope when upgrading. The integration is verified with Vite 8 and requires Node.js 20.19 or newer.

## Add the wrapper

```html
<div class="card fade-blur-frame">
  <div class="messages fade-blur-scroll fade-blur-y" tabindex="0" aria-label="Messages">
    <!-- Your existing content and interactive children -->
  </div>
</div>
```

```css
.card {
  --fade-blur-corner-radius: 12px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 15%);
}
.messages { height: 24rem; }
```

The frame owns backgrounds, equal-radius round corners, shadows, and the scroller's keyboard focus outline. The inner div owns scrolling and clips the effect. The renderer adds no background, padding, or rim. Keep padding and borders off these structural elements; place content spacing inside the scroller.

Add `fade-y` beside `fade-blur-y` for both effects. Precompiled scrollers match literal unprefixed `fade-blur-always` and `fade-blur-none` mode classes, along with `-x` and `-y` axis forms, directly on the scrolling child. `fade-scrollbar-safe-*` shields classic scrollbars from opacity masks on either wrapper element, while SVG blur still blurs space-consuming classic scrollbars inside the scrolling child. The renderer owns the scroller's `filter`, `box-shadow`, pseudo-elements, and its first and last children's view-timeline properties. Put authored shadows on the frame. Style its focus outline with `.card:has(> .messages:focus-visible)`.

`@media (prefers-reduced-transparency: reduce)` disables blur in Chromium while keeping opacity fades active. Safari does not yet expose the operating system Reduced Transparency setting to CSS. `@media (forced-colors: active)` disables blur in High Contrast modes.

## Configure strength and progressive blur

Standard blur defaults to strength 3. To customize it, optionally create `tw-fade.config.json` with 1 to 4 named profiles:

```json
{
  "version": 1,
  "profiles": {
    "default": { "axis": "y", "strength": 6 },
    "reading": { "axis": "y", "strength": 3, "progressive": { "stops": 6 } },
    "rail": { "axis": "x", "strength": 4 }
  }
}
```

Use `fade-blur-y`, `fade-blur-reading`, or `fade-blur-rail` on the scrolling child. Choose one profile per scroller. Profiles can share a page. `progressive: true` selects eight stops, and an object accepts 2 through 12. Standard blur uses one radius. Progressive blur blends increasing radii toward the edges.

Strength accepts finite, nonnegative values in nominal CSS pixels. Combinations exceeding the renderer's work budget are rejected. Bands occupy 20% of each selected edge. Onset uses a fixed `8px` ramp across 8 precompiled steps. Corner radius and container sizing remain CSS settings. Rebuild to change profiles. The dev server reloads when the settings file changes.

For horizontal profiles, set explicit `dir="ltr"` or `dir="rtl"` on the frame. CSS direction alone and `dir="auto"` are unsupported. This setup supports one axis per scroller. Use the [per-instance generator](./BLUR.md) for individual edges, different band sizes, or configurable easing.

## Use your existing Vite config directly

Instead of running init, install tw-fade and add the plugin:

```js
import { defineConfig } from 'vite';
import twFade from 'tw-fade/vite';

export default defineConfig({ plugins: [twFade()] });
```

This needs no helper file or installer metadata. Pass a configuration object to `twFade(...)` or use the optional JSON file. Using both is rejected. Keep your other plugins and options. The plugin supports Vite client-side `spa` and `mpa` HTML apps and same-origin absolute base paths such as `/` or `/app/`.

## Share settings

```sh
npx tw-fade preset
npx tw-fade init --preset tf1.…
npx tw-fade check
```

A preset is encoded configuration data, not executable code. `preset` exports the settings file or verified installer defaults. It refuses to guess settings supplied inside a Vite config. `check` validates those settings and compiles their assets; it does not replace a browser check.

For inline plugin options, use `encodePreset(config)` from `tw-fade/presets` in your build tooling. An existing settings file is never overwritten by an imported preset.

## Other build systems and hosting

Use the [standalone generator](./docs/blur-manual.md) to prepare files for any static build or server template. It requires one inline SVG include per document. `filters.json` is optional with `--json`; the generated ownership manifest protects edits on subsequent runs.

The Vite integration emits separate PNG masks and same-origin SVG assets. Serve the generated output over HTTP(S) with CSS, image, and SVG requests allowed by your policy. A strict `style-src 'self'; img-src 'self'` policy can load the generated resources. The plugin adds no browser script and never changes your policy. Your app's own styles and scripts must also comply. Direct `file://` access is unsupported.

See [browser rendering limits](./BLUR.md#browser-rendering-limits) for Safari center-color differences, fractional-edge artifacts, and incomplete native Safari keyboard verification. Several large progressive scrollers can slow scrolling; progressive blur remains optional.
