# Blur

Start here to add edge blur to an app. The browser draws the blur with CSS, and your existing HTML or framework children stay as they are. How you generate the stylesheet depends on your app.

| Your app | Guide |
| --- | --- |
| Vite client HTML app | This page: [automatic setup](#automatic-setup-for-vite) or [the plugin](#use-your-existing-vite-config-directly) |
| Next.js, Astro, SvelteKit, Nuxt, plain HTML or another build | [Blur without Vite](./blur-without-vite.md) to generate the stylesheet, then this page for the wrapper and settings |
| Builds trusted HTML strings in Node.js, with optional individual edges and custom band sizes | [Blur for HTML strings](./blur-html-strings.md) |

The Vite paths require Node.js 20.19 or newer, Vite 5 through 8, `spa` or `mpa`, and a same-origin absolute base such as `/` or `/app/`.

With or without Vite, the generated stylesheet includes the prebuilt opacity utilities. Keep `@import "tw-fade";` for Tailwind variants or arbitrary values. When combining both stylesheets, make sure Tailwind scans every utility you use, including the base classes. Only [blur for HTML strings](./blur-html-strings.md) needs a separate `tw-fade/blur.css` import.

## Automatic setup for Vite

Use `init` in an npm app with a root `index.html`, standard Vite dev and build scripts, and either no config or one ESM Vite config. It also accepts an installed compatible package in other workspaces. For custom scripts or other package managers, prefer the [direct plugin](#use-your-existing-vite-config-directly).

Check for an existing `twFade()` plugin or `tw-fade.vite.mjs` helper first. Install the plugin only once. If the public directory already contains `tw-fade/`, inspect its owner before proceeding. The plugin reserves that path.

Preview the changes from the app directory. Check the dependency version and scripts before applying.

```sh
npx tw-fade init --dry-run
npx tw-fade init --yes
```

`--dry-run` leaves app files untouched. Without `--yes`, a non-interactive apply exits with code `2`. If the preview rejects your scripts or Vite config, use the [direct plugin](#use-your-existing-vite-config-directly). Preserve local edits if the helper or scripts have changed.

The installer adds the dependency if needed, writes `tw-fade.vite.mjs` and points the existing dev and build scripts at it. The helper loads the original config and adds the plugin. Ownership metadata lives in `package.json`. The installer keeps the original Vite config, HTML and components intact.

To undo, preview with `npx tw-fade init --undo --dry-run`, then apply with `npx tw-fade init --undo --yes`. This restores the scripts and removes the helper and installer metadata. It keeps the dependency and `tw-fade.config.json`.

## Use your existing Vite config directly

[Install tw-fade](../AGENTS.md#find-the-scroll-container) and add `twFade()` to the existing plugin list. Keep the app's other options and plugins. Skip `init` on this path.

```js
import { defineConfig } from 'vite';
import twFade from 'tw-fade/vite';

export default defineConfig({
  plugins: [twFade()],
});
```

`twFade()` reads `tw-fade.config.json` from the Vite root or uses the defaults. For inline options, pass the [same configuration object](#configure-strength-and-progressive-blur) to `twFade(...)`. The plugin rejects a file and inline options together.

Run the app's usual dev or build script after either Vite setup. The plugin inserts a `<link data-tw-fade-css>` at the start of each HTML head. This lets responsive Tailwind utilities in the app stylesheet override the generated defaults.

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

The frame owns the background, `--fade-blur-corner-radius` and `fade-travel-*`. It draws the focus outline when the scroller receives keyboard focus. To style it, use a selector like `.card-frame:has(> .messages:focus-visible)`.

The scroller must be the frame's first element child, after any glass surface. Keep the frame and scroller free of padding and borders. Put spacing on the content and decoration on an outer wrapper. Keep `transform`, `will-change`, `filter` and `backdrop-filter` off the scroller. Reserve both elements' `::before` and `::after` for the blur bands.

Add `fade-y` beside `fade-blur-y` for both effects. By default, opacity reaches `min(12%, 3rem)` and blur reaches `min(20%, 4.5rem)`. The fade stays transparent at the outer edge for up to 1.2 times the blur radius, capped at a quarter of the fade band.

For opaque frames where you want zero outer-edge blur leakage, add `fade-blur-mask` to `.fade-blur-frame` and put `fade-y` on the frame itself (Blur-then-Fade). Toggle blur with literal `fade-blur-always` or `fade-blur-none` on the scroller, optionally scoped to the matching axis with `-x` or `-y`. Remove the mode to resume automatic blur. Precompiled blur does not read per-edge or responsive mode classes. See [scrollbars](./utilities.md#scrollbars) for `fade-scrollbar-safe-*`.

### Horizontal lists

This example uses the `rail` profile [below](#configure-strength-and-progressive-blur). Set `dir="ltr"` or `dir="rtl"` on the frame itself and let the scroller inherit it. CSS direction and `dir="auto"` do not meet this requirement. Limit the frame width, use `minmax(0, 1fr)` for flexible grid tracks and keep the row wider than the viewport.

```html
<div dir="ltr" class="fade-blur-frame min-w-0">
  <div class="fade-blur-scroll fade-x fade-blur-rail" tabindex="0" aria-label="Cards">
    <div class="flex w-max gap-4 p-4">…</div>
  </div>
</div>
```

### Rounded frames and glass

The blur bands can darken rounded corners when they sample the page outside the curve. For a solid card, give the frame an opaque color or gradient and add `will-change: filter`. This limits sampling to the frame and its content. A descendant's `backdrop-filter` can no longer read past the frame. Firefox ignores a filter that changes nothing, such as `filter: brightness(1)`.

The bands also read everything the frame paints, so a `border`, `outline` or `box-shadow` on the frame can tint the corners. Put borders and shadows on a wrapper around the frame instead, with a border radius equal to the frame's `--fade-blur-corner-radius` plus the border width.

Use one radius for all four corners of a frame. In Chrome, a frame with unequal or elliptical corners loses the soft inner edge of its blur, so content changes from sharp to blurred along a hard line. With progressive blur, the whole frame blurs. To round only some corners, such as the bottom of a card with a header, leave `--fade-blur-corner-radius` unset and round a wrapper that clips the frame:

```html
<div class="overflow-hidden rounded-b-xl border border-zinc-800">
  <div class="fade-blur-frame bg-zinc-900 [will-change:filter]">
    <div class="fade-blur-scroll fade-y fade-blur-y h-96" tabindex="0" aria-label="Messages">…</div>
  </div>
</div>
```

On translucent frames, leave off `will-change: filter` and `backdrop-filter`. Either can leave content sharp under the blur. For frosted glass, put the glass on a `fade-blur-surface` first child, immediately before the scroller. A plain tint needs no surface.

The surface fills the frame and inherits its radius. The blur bands still read the page outside the curve, so a page much brighter than the glass can glow through at the corners. A smaller corner radius, or less contrast between the page and the glass, reduces it.

```html
<div class="fade-blur-frame glass-frame">
  <div class="fade-blur-surface glass" aria-hidden="true"></div>
  <div class="messages fade-blur-scroll fade-y fade-blur-y" tabindex="0" aria-label="Messages">…</div>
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
.messages { height: 24rem; }
```

Inspect computed styles with the scroller unfocused. A rounded frame should have zero border widths, no outline and no shadow. Check that an opaque frame's `will-change` includes `filter`. For a translucent frame, verify that it excludes `filter` and that the frame's `backdrop-filter` is `none`. Check the glass effect on the first child.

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

The [schema](../tw-fade.config.schema.json) lists name restrictions and reserved words. The default profile exists only when you omit configuration or include `"default"` in `profiles`.

Each profile uses one axis and covers both ends. `axis` defaults to `"y"`. `strength` accepts finite nonnegative numbers in nominal CSS pixels. Zero disables blur. Each band covers up to `min(20%, 4.5rem)` along that axis, clamped to `min(50%, band + 2σ)`. Adjust onset with `fade-travel-*` on the frame; scroll onset follows a staggered smoothstep curve with `--tw-fade-onset` defaulting to `1`. For individual edges or different band sizes in trusted HTML strings, see [renderFadeBlur](./blur-html-strings.md).

Standard blur needs only the frame and scroller. Set `progressive: true` for a minimax MTF-optimal progressive Gaussian cascade normalized to an exact `1.00×` cumulative peak: two zero-DOM dual-masked layers on the frame with the same markup (including `fade-y` on transparent scrollers and rounded glass frames). For five layers, add exactly four empty `<span class="fade-blur-layer" aria-hidden="true"></span>` siblings after the scroller inside the frame.

Rebuild after settings change. The Vite dev server reloads when the settings file changes.

## Share settings & verify builds

Run `npx tw-fade preset` to export the settings file or verified installer defaults. To inspect a received code, run `npx tw-fade preset --decode "$PRESET"` with the code in `PRESET`. Preview the import with `npx tw-fade init --preset "$PRESET" --dry-run`, then replace `--dry-run` with `--yes`. Import keeps an existing settings file intact. For inline plugin options, call `encodePreset(config)` from `tw-fade/presets` in your build tooling.

After a Vite build, run `npx tw-fade check --dist dist --json`. Substitute your output directory for `dist`. Require `ok: true`, the expected `classes`, and a `checkedHtml` count that covers every entry. The checker compares each tagged stylesheet URL with the Vite base and filename in `tw-fade/manifest.json`. It also checks the CSS against the hash in its filename. Run it before any step that rewrites the CSS. Older manifests omit the base. The checker reports that limit in `warnings` until you rebuild.

Without `--dist`, the CLI can detect a plugin import but cannot read inline options. Neither check runs client code. [Verify the rendered app](../AGENTS.md#verify-the-app) for interactive components and browser fallbacks.

## Other build systems and hosting

Use the [standalone generator](./blur-without-vite.md) to prepare files for any static build or server template. A generated ownership manifest protects local edits on subsequent runs.

Serve the generated CSS over HTTP(S) allowed by your policy. A strict `default-src 'none'; style-src 'self'` policy can load the generated resources. The plugin adds no browser script and never changes your policy. Your app's own styles and scripts must also comply. Direct `file://` access is unsupported.

## Browser rendering limits

Chromium, Firefox, and Safari 26+ all render blur through GPU-composited `backdrop-filter` overlays aligned to each scrolling edge (band-sized padding-box strips on single-axis frames; anchor-positioned overlays on multi-axis frames), eliminating inline SVG filter banks and PNG mask assets while keeping composited children (`will-change: transform`, `translateZ(0)`, video, canvas) blurred smoothly.

Because `backdrop-filter` samples the rendered surface behind the frame:
- Transparent frame backgrounds soften inside blurred edge bands alongside the scrolling content.
- Bright-on-dark opaque rounded cards can show a subtle `0.10` corner rim where `backdrop-filter` samples across the outer border radius. Progressive blur stacks several overlays, so the rim is stronger there. A page much brighter than the frame shows a stronger glow. Frosted-glass frames cannot avoid it, because they cannot use `will-change: filter`.
- Ancestors with `opacity < 1`, filters, masks, or `transform` animations can isolate `backdrop-filter` sampling. A filter on the frame itself has the same effect. On a transparent or translucent frame, that leaves content sharp under a blurred halo. Give the frame an opaque `background-color` as well, then add `will-change: filter`: the bands blur only the frame and its content, and the page outside the rounded corner no longer reaches them. This keeps the corners clean in Chromium, Firefox and Safari, in standard and 5-layer progressive blur. 2-layer progressive blur was checked in Chromium only. Firefox ignores a filter that changes nothing, such as `filter: brightness(1)`, so use `will-change` instead. The bands also read everything the frame paints, so a `border`, `outline` or `box-shadow` on the frame can tint the corners: put borders and shadows on a wrapper whose border radius is the corner radius plus the border width. The frame looks the same, but the browser gives it its own compositing layer, and a `backdrop-filter` inside the frame can no longer read past it. A `backdrop-filter` on the frame itself, such as frosted glass, isolates sampling the same way. Precompiled frames can carry the glass on a `.fade-blur-surface` first child instead; see the [wrapper examples](#add-the-wrapper). Frames from `renderFadeBlur` already use `contain: layout`, which creates a stacking context and contains positioned descendants, so `will-change: filter` adds neither.
- Overlay scrollbars sit under the blur bands, so they blur at the edges, just as the opacity fade fades them. Put `fade-scrollbar-safe-*` on the frame to reserve space beside a classic scrollbar in supporting browsers. For example, use `class="fade-blur-frame fade-scrollbar-safe-y"` for a vertical list. Putting it on the scroller alone leaves the blur over the scrollbar. Setting `scrollbar-width` or `scrollbar-color` on the scroller cancels the pin.
- Safari 27.3 does not connect a frame's animations to its scroller when the frame sets `timeline-scope`. From that version, tw-fade sets `timeline-scope` on the frame's parent instead. In Safari 27.3 this covers the first eight frames that share a parent. Later frames show no fade or blur, and neither do frames whose parent sets its own `timeline-scope`. Wrap those frames in an extra element. Fades without a `fade-blur-frame` are not affected.

Browsers without the required scroll-driven animations or `backdrop-filter` support (plus CSS anchor positioning on multi-axis frames, and Safari < 26 or older Firefox releases) fall back cleanly to opacity fading or unmodified scrolling. Blur remains active where supported, and the library adds no canvas background of its own.
