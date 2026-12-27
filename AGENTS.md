# Set up tw-fade in an app

Use this guide in the consuming app. Prefer the copy in the installed package so the instructions match the version in use. If you're developing tw-fade itself, start with [Contributing](./README.md#contributing). Keep the library's `demo/` and maintainer scripts out of consumer setup.

## Find the scroll container

1. Identify the requested containers, edges and effects. Ask about any missing choices, including standard or progressive blur for each blurred container.
2. Read the app's `package.json`, workspace lockfile, build config, HTML shell or root layout, and CSS entry. Check ancestor directories for the package manager. Find existing imports, `twFade()`, `tw-fade.vite.mjs`, settings and generated links before adding anything. Reuse the existing integration. For upgrades, see [MIGRATING.md](./MIGRATING.md).
3. Find the element whose `scrollTop` or `scrollLeft` changes. Check its constrained height or width, overflow and text direction. Preserve its refs, event handlers, focus behavior and interactive children.

Run commands from the app package. The CLI and server generator require Node.js 20.19 or newer. Install once with the project's package manager. For a plain HTML opacity fade, a [versioned stylesheet link](./README.md#prebuilt-css) alone suffices.

Use the local executable. Replace `npx tw-fade` in examples with the equivalent below.

| Manager | Install for the build | Run |
| --- | --- | --- |
| npm | `npm install -D tw-fade` | `npx tw-fade` |
| pnpm | `pnpm add -D tw-fade` | `pnpm exec tw-fade` |
| Yarn | `yarn add -D tw-fade` | `yarn tw-fade` |
| Bun | `bun add -d tw-fade` | `bunx tw-fade` |

For Yarn Classic, use `yarn --silent tw-fade` when parsing JSON or capturing a preset. This keeps Yarn's command log out of stdout.

Keep an existing production dependency. Install as a regular dependency if the deployed server imports `tw-fade/blur` at runtime.

## Choose the effect

### Opacity only

In Tailwind v4, add `@import "tw-fade";` after `@import "tailwindcss";`. With a CSS bundler and no Tailwind, use `import "tw-fade/css";`. For plain HTML, [link the prebuilt CSS](./README.md#prebuilt-css).

Put `fade-y`, `fade-x`, `fade` or [individual edges](./README.md#direction-utilities) on the scroller itself. Keep its overflow and dimensions. Use [utilities](./docs/utilities.md) for size, travel, clear zones, activation and scrollbars. Skip blur setup and go to [verification](#verify-the-app).

### Blur or both effects with HTML or component children

Use precompiled blur for React, Vue, Svelte and other live children, including server-rendered components. Choose one way to generate the stylesheet. Both Vite paths require Vite 5 through 8, `spa` or `mpa`, and a same-origin absolute base like `/app/`. For other bases use standalone generation.

| App | Integration |
| --- | --- |
| npm + Vite client HTML with a root `index.html` and standard scripts | [Preview with `npx tw-fade init --dry-run`](./docs/blur.md#automatic-setup-for-vite). Inspect changes before `npx tw-fade init --yes`. |
| Other Vite client HTML apps, including custom scripts and workspaces | [Add `twFade()` to the existing plugins](./docs/blur.md#use-your-existing-vite-config-directly). Skip `init`. |
| Next.js, Astro, SvelteKit, Nuxt, plain HTML or other builds | [Run `tw-fade generate` before dev and build](./docs/blur-without-vite.md). Link the generated stylesheet once. |

The generated CSS includes the named opacity utilities. Keep the Tailwind source import for variants or arbitrary values. When using both, load the generated stylesheet first and include all utility names in the Tailwind scan, even the base classes. Do not import `tw-fade/blur.css` on this path.

[Configure profiles](./docs/blur.md#configure-strength-and-progressive-blur) for horizontal, progressive or custom-strength blur. The default is vertical standard blur at 3px. Use either `tw-fade.config.json` or inline plugin options. Use one profile per scroller. Only `default` maps to `fade-blur-y` or `fade-blur-x`. A profile named `rail` maps to `fade-blur-rail`. Check names against the [schema](./tw-fade.config.schema.json).

Wrap the existing scroller. This Tailwind example uses the default profile and adds opacity. Omit `fade-y` for blur alone.

```html
<div class="fade-blur-frame">
  <div class="fade-blur-scroll fade-blur-y fade-y h-64" tabindex="0" aria-label="Messages">
    <div class="p-4">…</div>
  </div>
</div>
```

- Keep the scroller as the first element child, after any glass surface. Put `fade-travel-*` on the frame. Move padding to the content and borders, rings and shadows to an outer wrapper. Keep transforms, filters, `will-change` and custom pseudo-elements off the scroller.
- For horizontal blur, set `dir="ltr"` or `dir="rtl"` on the frame itself. Let the scroller inherit it. Constrain the width and prevent the items from shrinking.
- For rounded or glass frames, follow the [wrapper examples](./docs/blur.md#add-the-wrapper). Use `--fade-blur-corner-radius` on the frame. Keep all four corners equal. To round only some, [clip a wrapper](./docs/blur.md#rounded-frames-and-glass) instead. Opaque rounded frames need `will-change: filter`. Translucent frames must omit it. Put frosted glass on a `fade-blur-surface` first child.

### Blur for trusted HTML strings

Use [renderFadeBlur](./docs/blur-html-strings.md) in a Node build or server template for individual edges, multiple blur axes or custom band sizes. Pass one trusted native scroll element as `scrollerHtml`. Never stringify live component children or interpolate untrusted HTML.

Put effects in `className` on the generated frame. Load `tw-fade/css`, `tw-fade/blur.css` and the returned CSS. If using the Tailwind source import instead of `tw-fade/css`, include every effect class in scanned source, even the default `fade-blur-y`. Render the matching returned HTML. If the requested blur geometry needs this API but the app has live children, explain the limitation before changing the effect.

## Verify the app

Run the app's normal build where applicable. Check the output for the path you used.

| Path | What to verify |
| --- | --- |
| Opacity | The loaded CSS includes the selected utilities. Tailwind must see complete class names in its sources. |
| Vite precompiled | Run `npx tw-fade check --dist dist --json` with the real output directory. Check every HTML entry for one `link[data-tw-fade-css]` pointing to the emitted stylesheet. |
| Standalone precompiled | [Check the site root or asset directory](./docs/blur-without-vite.md#verify-the-output). An asset-only check cannot inspect a page. |
| `renderFadeBlur` | Check the server output for the generated frame and its matching CSS rule. Verify both base stylesheets load. |

Only precompiled blur uses `tw-fade check`. Require a successful exit, `ok: true`, empty `errors` and `missingAssets`, and the intended profile classes. Check `warnings` for older manifests that omit the Vite base and for progressive layers that have no effect. Compare `checkedHtml` with the expected output. Check the emitted manifest for the requested axis, strength and progressive settings. The CLI cannot inspect client-rendered frames.

Serve the app over HTTP(S). In a browser, check each requested container after rendering.

1. Verify the stylesheets loaded as CSS. Check for console, network and Content Security Policy errors.
2. With enough content to scroll, inspect the start, middle and end. Automatic effects should clear at each reached edge and leave the center readable. Test keyboard scrolling, focus and clickable children.
3. For opacity, check the scroller's computed `mask-image`. For enabled precompiled blur in a supporting browser, check that the scroller's `filter` is `none`. Both frame pseudo-elements should have `backdrop-filter: blur(...)` or its WebKit equivalent. Verify the visible effect too.
4. Check horizontal direction and [rounded or glass styles](./docs/blur.md#rounded-frames-and-glass) on the rendered frames. Account for [browser and accessibility fallbacks](./docs/blur.md#browser-rendering-limits).

Report the containers changed, configuration used, checks run and any behavior you could not verify.
