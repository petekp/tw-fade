# Precompiled blur with plain HTML

Generate CSS and SVG during your build, then use ordinary HTML wrappers. The setup has no React or other framework dependency. Blur requires no browser JavaScript.

This command requires `tw-fade` version `0.11.0` or newer. See the [browser rendering limits](../BLUR.md#browser-rendering-limits) for fractional-size edge artifacts in Firefox and Safari.

## Generate the files

Use Node.js 20.19 or newer for the build command. The generated files can be served by a static server or any application framework.

For single-profile plain HTML builds:

```sh
npx tw-fade generate --out public/tw-fade --strength 6 --asset-base /tw-fade/
```

For multi-profile or SSR framework setups (up to 4 profiles in one `blur.css` and one `filters.svg`), create `tw-fade.config.json` and pass `--config`:

```sh
npx tw-fade generate --config ./tw-fade.config.json --out public/tw-fade --asset-base /tw-fade/
```

`tw-fade generate` auto-detects `./tw-fade.config.json` when no single-profile flags (`--axis`, `--strength`, `--progressive`, `--stops`) are passed, and refuses mixing `--config` with single-profile flags so `tw-fade.config.json` is never silently ignored. Note that Vite apps using `tw-fade/vite` reserve `public/tw-fade`; run standalone `generate` only when you are not using `tw-fade/vite`.

For single-profile runs, add `--progressive --stops 8` to opt into progressive blur, `--axis x` for horizontal (`default` is `y`), `--asset-base /tw-fade/` to extract external PNG masks, and `--json` to write `filters.json`.

The command writes:

- `blur.css`, including the base fade CSS and prepared blur rules (`fade-blur-y`, `fade-blur-x`, or named profile classes `fade-blur-<name>`).
- `filters.svg`, containing the shared `<filter>` definitions to inline once in your document HTML.
- With `--asset-base <url>`, hashed `mask-*.png` files referenced by `filters.svg` and `filters.json`.
- With `--json`, `filters.json` with `{ definitions, configuration, profiles }` (`definitions` holds the SVG inner markup without the outer `<svg>` wrapper; `profiles` lists `{ name, className, axis, strength, progressive }`).
- `tw-fade-manifest.json`, recording generated files so subsequent runs protect local edits and prune obsolete masks.

Serve the output directory over same-origin HTTP(S). Keep the generated asset filenames. The command refuses to overwrite unowned files or generated files you have edited.

## Install once per document

Load the generated stylesheet:

```html
<link rel="stylesheet" href="/tw-fade/blur.css">
```

Insert the contents of `filters.svg` once through your document template or static HTML build. The definitions must be inline in the document; loading this file through an `img` element will not install them. Do not import `tw-fade/blur.css` here: `blur.css` already bundles the standalone base fade utilities. Keep in mind that `filters.svg` adds roughly `240 kB` raw inline SVG per standard profile (`~4-6 kB` gzipped), and more when progressive stops or multiple axes are included. An agent can wire this include and the asset directory into your build once.

The setup does not rewrite application children. Each scroller uses normal HTML:

```html
<div class="card fade-blur-frame">
  <div class="messages fade-blur-scroll fade-blur-y" tabindex="0" aria-label="Messages">
    <div class="content">
      <!-- Your normal content and controls -->
    </div>
  </div>
</div>
```

```css
.card {
  --fade-blur-corner-radius: 12px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 15%);
}

.messages {
  height: 24rem;
}

.content {
  padding: 1rem;
}
```

### SSR & Meta-Framework Document Includes (Next.js, Astro, SvelteKit, Nuxt)

Run `tw-fade generate --config ./tw-fade.config.json --out public/tw-fade --asset-base /tw-fade/` before `dev`/`build`, load `/tw-fade/blur.css` in `<head>`, and inline `public/tw-fade/filters.svg` once in the root layout (for React/Next.js, wrap `<div hidden dangerouslySetInnerHTML={{ __html: filtersSvg }} />` inside a server layout/root component so real JSX children stay clean). Validate generated HTML and assets with `npx tw-fade check --dist public/tw-fade --json`.

For combined effects, add `fade-y` or `fade-x` to the inner scroller beside its blur selector.

The outer div owns the radius setting, background and shadow. The inner `fade-blur-scroll` div scrolls and clips its filtered output. Keep that structural class when removing `fade-blur-y` to disable the effect. The library draws the scroller's keyboard focus outline on the outer frame. You can style that indication with `.card:has(> .messages:focus-visible)`.

The renderer owns the scroller's `filter` and `box-shadow`. Put authored shadows on the outer frame.

Keep padding and borders out of the structural frame and scroller. Put content spacing inside the scroller. The wrapper adds no background, padding or rim. Use `--fade-blur-corner-radius` for rounding; setting only `border-radius` will not configure the inner clip.

For a horizontal profile, use `fade-blur-scroll` plus the profile class (`fade-blur-x` or a named class such as `fade-blur-rail`) on the inner element. Set an explicit HTML `dir="ltr"` or `dir="rtl"` on the frame and let the scroller inherit it. CSS `direction` alone and `dir="auto"` are outside this setup’s supported contract. Set its width and arrange its children horizontally with your normal CSS. One profile blurs both ends of its selected axis. Use the [per-instance generator](../BLUR.md) for single-edge blur. To combine up to 4 profiles across horizontal and vertical axes or different strengths in a single `blur.css` and `filters.svg`, configure `tw-fade.config.json` and pass `--config`. When using single-profile CLI flags instead, install at most one output per axis into separate output directories (`--out`).

## Settings and current limits

`--strength` accepts a finite, nonnegative radius in nominal CSS pixels. `--progressive` uses multiple radii toward the edges. `--stops` accepts 2 through 12 and requires `--progressive`. Combinations exceeding the renderer's work budget are rejected. Standard blur keeps scroll cost lowest; limit progressive blur to one visible scroller with `4` to `6` stops, as several simultaneous large `8`-stop progressive scrollers can drop frame rates sharply even on Apple Silicon.

Rebuild when strength, progressive mode, stop count or axis changes. Corner rounding and layout dimensions remain CSS settings. The prepared edge bands occupy 20% of the scrolling viewport on each selected side. Scroll onset uses discrete precompiled states. Browsers without the required scroll timelines keep both selected edges active.

Automatic onset uses the inner scroller's `::before` and `::after` pseudo-elements and its first and last children's view-timeline properties. Avoid assigning competing effects to those properties. The setup does not provide responsive or state variants of blur strength, nor simultaneous two-axis blur on one scroller.

By default, `filters.svg` embeds PNG masks as `data:` URLs. Pass `--asset-base <url>` to write all PNG masks as separate `.png` files in `--out` so a strict `img-src 'self'` Content Security Policy can block `data:` images. Because `filters.svg` is inlined into HTML documents, its PNG URLs resolve relative to each page URL. Use a root-relative path such as `/tw-fade/` when pages live at multiple URL depths. The command never changes your security policy.

The generated assets preserve normal HTML children. An application's own controls may use JavaScript; tw-fade adds none for blur. The local plain-HTML preview also demonstrates native controls with page scripting disabled.
