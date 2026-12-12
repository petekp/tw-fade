# Precompiled blur with plain HTML

Generate blur CSS during your build, then use ordinary HTML wrappers. The setup has no React or other framework dependency. Blur requires no browser JavaScript and emits no PNG mask assets or SVG filter banks.

This command requires `tw-fade` version `0.11.0` or newer. See the [browser rendering limits](../BLUR.md#browser-rendering-limits) for engine behavior and rounded-corner / transparency caveats.

## Generate the files

Use Node.js 20.19 or newer for the build command. The generated files can be served by a static server or any application framework.

For single-profile plain HTML builds:

```sh
npx tw-fade generate --out public/tw-fade --strength 6
```

For multi-profile or SSR framework setups (up to 4 profiles in one `blur.css`), create `tw-fade.config.json` and pass `--config`:

```sh
npx tw-fade generate --config ./tw-fade.config.json --out public/tw-fade
```

`tw-fade generate` auto-detects `./tw-fade.config.json` when no single-profile flags (`--axis`, `--strength`, `--progressive`) are passed, and refuses mixing `--config` with single-profile flags so `tw-fade.config.json` is never silently ignored. Note that Vite apps using `tw-fade/vite` reserve `public/tw-fade`; run standalone `generate` only when you are not using `tw-fade/vite`.

For single-profile runs, add `--progressive` to opt into progressive blur or `--axis x` for horizontal (`default` is `y`).

The command writes:

- `blur.css`, including the base fade CSS and prepared band-sized compositor blur rules (`fade-blur-y`, `fade-blur-x`, or named profile classes `fade-blur-<name>`).
- `tw-fade-manifest.json`, recording generated files so subsequent runs protect local edits and prune obsolete files.

Serve the output directory over same-origin HTTP(S). Keep the generated asset filenames. The command refuses to overwrite unowned files or generated files you have edited.

## Install once per document

Load the generated stylesheet:

```html
<link rel="stylesheet" href="/tw-fade/blur.css">
```

Do not import `tw-fade/blur.css` here: `blur.css` already bundles the standalone base fade utilities.

The setup does not rewrite application children. Each scroller uses normal HTML:

```html
<div class="card">
  <div class="card-frame fade-blur-frame">
    <div class="messages fade-blur-scroll fade-blur-y" tabindex="0" aria-label="Messages">
      <div class="content">
        <!-- Your normal content and controls -->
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

.messages {
  height: 24rem;
}

.content {
  padding: 1rem;
}
```

### SSR & Meta-Framework Document Includes (Next.js, Astro, SvelteKit, Nuxt)

Run `tw-fade generate --config ./tw-fade.config.json --out public/tw-fade` before `dev`/`build`, and load `/tw-fade/blur.css` in `<head>`. Validating static output with `npx tw-fade check --dist public/tw-fade --json` checks the generated manifest and CSS link, and fails any horizontal blur frame without an explicit `dir="ltr"` or `dir="rtl"`.

For combined effects, add `fade-y` or `fade-x` to the inner scroller beside its blur selector.

The `.fade-blur-frame` div owns the radius setting, `fade-travel-*` and background. The `.card` wrapper around it owns borders and shadows. The inner `fade-blur-scroll` div scrolls cleanly. Keep that structural class when removing `fade-blur-y` to disable the effect. The library draws the scroller's keyboard focus outline on the outer frame. You can style that indication with `.card-frame:has(> .messages:focus-visible)`.

Put authored shadows on the wrapper. The renderer draws GPU-composited `backdrop-filter` band overlays on `.fade-blur-frame::before` and `::after` (plus `.fade-blur-scroll::before` and `::after` for zero-DOM 2-layer progressive blur).

Keep padding and borders out of the structural frame and scroller (put borders on the wrapper around the frame), and keep `transform`, `will-change`, `filter`, and `backdrop-filter` off `.fade-blur-scroll`. Put content spacing inside the scroller. The library adds no background, padding or rim. Use `--fade-blur-corner-radius` for rounding; setting only `border-radius` will not configure the inner clip.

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

For a horizontal profile, use `fade-blur-scroll` plus the profile class (`fade-blur-x` or a named class such as `fade-blur-rail`) on the inner element. Set an explicit HTML `dir="ltr"` or `dir="rtl"` on the frame and let the scroller inherit it. CSS `direction` alone and `dir="auto"` are outside this setup’s supported contract. Set its width and arrange its children horizontally with your normal CSS. One profile blurs both ends of its selected axis. Use the [per-instance generator](../BLUR.md) for single-edge blur. To combine up to 4 profiles across horizontal and vertical axes or different strengths in a single `blur.css`, configure `tw-fade.config.json` and pass `--config`. When using single-profile CLI flags instead, install at most one output per axis into separate output directories (`--out`).

## Settings and current limits

`--strength` accepts a finite, nonnegative radius in nominal CSS pixels. `--progressive` enables 2-layer progressive edge blur with zero extra DOM markup (upgrading automatically to 5-layer progressive blur when four `.fade-blur-layer` spans are placed inside `.fade-blur-frame`).

Rebuild when strength, progressive mode, or axis changes. Corner rounding and layout dimensions remain CSS settings. The prepared edge bands occupy 20% of the scrolling viewport on each selected side and open smoothly via scroll-driven animations. Browsers without the required CSS features keep opacity fades active without blur.

Automatic onset uses the frame's `::before` and `::after` pseudo-elements (plus the scroller's `::before` and `::after` for zero-DOM 2-layer progressive blur). Avoid assigning competing pseudo-element rules there or setting `transform`, `will-change`, `filter`, or `backdrop-filter` on `.fade-blur-scroll`. The setup does not provide responsive or state variants of blur strength, nor simultaneous two-axis blur on one scroller.

The generated assets preserve normal HTML children and emit no inline styles, inline scripts, or `data:` URIs. An application's own controls may use JavaScript; tw-fade adds none for blur.
