# Build/server blur

Generate blur markup and CSS in Node.js during a build or server render. The browser applies the effect through CSS GPU-composited `backdrop-filter` overlays with no SVG `<filter>` graphs, PNG mask assets, or browser JavaScript required.

For native children with a shared stylesheet, see the [precompiled plain-HTML setup](./BLUR-SETUP.md). The API below generates markup and per-instance CSS for each instance.

This generator requires `tw-fade` version `0.11.0` or newer. Both ESM (`import { renderFadeBlur } from 'tw-fade/blur'`) and Node 20.19+ CommonJS (`require('tw-fade/blur')`) are supported. The existing opacity-only CSS interface is unchanged.

> **HTML strings only:** `renderFadeBlur` wraps a trusted static HTML string (`scrollerHtml`). It cannot wrap live React, Vue, or Svelte component trees; for real component children, use the [precompiled setup](./BLUR-SETUP.md) or [standalone generator](./docs/blur-manual.md).

```js
import { renderFadeBlur } from 'tw-fade/blur';

const { html, css } = renderFadeBlur({
  key: 'messages-feed',
  scrollerHtml: '<div class="messages" tabindex="0" aria-label="Messages">...</div>',
  className: 'messages-frame fade-y fade-blur-y',
  strength: 6,
  size: 0.2,
  cornerRadius: 12,
  progressive: true,
});
```

Give the scroller a height and the rounded frame an opaque surface.

```css
.messages { height: 24rem; }
.messages-frame { background-color: white; will-change: filter; }
```

Insert `html` into your page. Add `css` to a stylesheet loaded by that page. The generator returns `{ html, css }`; it does not write files or start a server.

Load `tw-fade/css` and `tw-fade/blur.css`, then the returned CSS. Tailwind users can load `tw-fade` and `tw-fade/blur.css` instead. Keep the generator import in your build or server code. It requires Node.js 20.19 or later.

Put effect classes in `className`. The generator rejects fade classes on the input scroller. Use `attributes: { dir: 'rtl' }` or `attributes: { dir: 'ltr' }` for horizontal frames. Keep `fade-blur-scroll` for the precompiled integration.

The caller supplies one native scroll container and gives it a height or width through CSS. Supported root elements are `div`, `section`, `article`, `aside`, `main`, `nav`, `ul`, and `ol`. Its tag, content, accessibility attributes, and layout classes are preserved. `scrollerHtml` must be trusted template output. The generator does not sanitize HTML.

## Settings

| Option | Meaning | Default |
| --- | --- | --- |
| `key` | Optional stable seed for deterministic CSS class names | omitted |
| `strength` | Maximum blur radius, in nominal CSS pixels | `3` |
| `size` | Fraction of the visible scroller occupied by each edge band | `0.2` |
| `cornerRadius` | Equal rounded corners, in CSS pixels | `0` |
| `progressive` | Standard blur, or a 5-layer progressive edge ramp | `false` |
| `className` | Frame styling and fade/blur selection classes | `fade-blur-y` |
| `attributes` | Frame ID, direction, language, role, title, and accessibility/data attributes | `{}` |

`size: 0.2` means 20% of the visible height at each vertical edge and 20% of the visible width at each horizontal edge. It follows resizing without measuring the element in JavaScript. Values must be greater than zero and less than `0.5`, leaving a crisp center. Fixed-pixel bands, clear zones, different sizes per edge, and elliptical corners are not supported by this generator.

`strength` accepts finite, nonnegative numbers, including fractions. Because Chromium, Firefox, and Safari render blur through GPU-composited `backdrop-filter` overlays rather than SVG convolution kernels, there is no SVG work-budget cap. Exact blur appearance varies by browser and display density.

Use `progressive: true` to emit four `.fade-blur-layer` spans inside `.tw-fade-generated`, producing a 5-layer progressive blur ramp (`1` frame pseudo-element tier plus `4` layer span tiers; single-axis frames use band-sized strips) scheduled by the minimax MTF-optimal Gaussian cascade with an exact `1.00×` cumulative peak. Standard blur uses a single uniform edge blur (`::before` / `::after` band strips for single-axis frames, or a single `::after` overlay for four-edge frames).

When combining opacity fading with blur on an opaque frame, you can add `fade-blur-mask` to `className` so the opacity mask wraps the blurred frame (Blur-then-Fade) for zero outer-edge leakage. Without `fade-blur-mask`, the generator adds a `1.2σ` outer opacity dead zone automatically.

Change strength, size, corners, or progression by generating new output. Existing size, clear-zone, corner, and blur-strength utility classes are rejected on generated frames. Responsive and state variants of effect classes are also rejected. Use your own layout CSS for responsive container dimensions.

Effect selectors and activation modes remain independent: `fade-y`, `fade-blur-y`, individual edge classes, and their `always`, `auto`, and `none` modes. `fade-travel-*` scales onset distance from its default of about `32px` (`fade-travel-sm` = `2rem`) or ~`4px` on four-edge frames without changing band width. Browsers without scroll-driven animations or `backdrop-filter` (plus anchor positioning on multi-axis frames) degrade cleanly to opacity fades or unblurred scrolling. Fade-only containers can still use the original CSS classes directly without generation.

Decorate the frame using `className`. The caller owns its background. Put borders and shadows on a wrapper around the frame, not on the frame; see [Browser rendering limits](#browser-rendering-limits). Keep frame `padding` off `.tw-fade-generated` on single-axis frames so padding-box edge bands align to the scrollport. The generator sets zero-specificity `min-inline-size: 0` on `.tw-fade-generated` so `1fr` CSS Grid and Flex parents can shrink horizontal scrollers cleanly, and adds no background, padding or visible rim; inside CSS Grid, still use explicit `minmax(0, 1fr)` columns or widths rather than implicit `auto` tracks. Keep frame decorations outside the scrolling element's clip.

Across Chromium, Firefox, and Safari 26+, `renderFadeBlur` renders blur through hardware-composited `backdrop-filter` overlays (band-sized padding-box `::before`/`::after` strips for single-axis frames; anchor-positioned `.tw-fade-generated::after` plus four `.fade-blur-layer` spans for multi-axis / 5-layer progressive frames). Composited descendants (`will-change: transform`, `translateZ(0)`, animations, video, and canvas) stay blurred at frame rate. `fade-scrollbar-safe-*` shields classic scrollbars from opacity masks and backdrop blur gutters. Because `backdrop-filter` reads what sits behind the overlay, transparent frame backgrounds also soften within blurred edge bands, and bright-on-dark rounded cards can show a subtle `0.10` corner rim. An opaque frame background with `will-change: filter` removes the rim; see [Browser rendering limits](#browser-rendering-limits). For a focusable scroller, style the frame with a selector such as `.frame:has(> :focus-visible)` so its focus outline remains outside the clip.

For automatic text direction, including an ancestor with `dir="auto"`, pass `attributes: { dir: 'ltr' }` or `{ dir: 'rtl' }`. Safari can lay out nested automatic content right-to-left while selecting the left-to-right CSS rules. An explicit override applies to both the frame and scroller.

Call the generator separately for each instance on a page. Pass a unique `key` per frame when you want stable deterministic class names across builds. Edits inside `scrollerHtml` keep the same generated class name, while changes to blur options produce a new hash. When `key` is omitted, each call generates a fresh identifier and ignores `attributes.id`. Cache an instance's HTML and CSS together.

`@media (prefers-reduced-transparency: reduce)` disables edge blur in Chromium and Firefox while keeping opacity fades active. Safari does not yet expose the operating system Reduced Transparency setting to CSS. `@media (forced-colors: active)` disables blur in High Contrast modes across browsers.

## Verify the result

Build or render the page. Check that the returned frame surrounds the original scroll element and that its generated class matches the returned CSS. Check the [scroll behavior in the browser](./AGENTS.md#verify-the-app). This generator returns no precompiled manifest for `tw-fade check`.

## Browser rendering limits

Chromium, Firefox, and Safari 26+ all render blur through GPU-composited `backdrop-filter` overlays aligned to each scrolling edge (band-sized padding-box strips on single-axis frames; anchor-positioned overlays on multi-axis frames), eliminating inline SVG filter banks and PNG mask assets while keeping composited children (`will-change: transform`, `translateZ(0)`, video, canvas) blurred smoothly.

Because `backdrop-filter` samples the rendered surface behind the frame:
- Transparent frame backgrounds soften inside blurred edge bands alongside the scrolling content.
- Bright-on-dark opaque rounded cards can show a subtle `0.10` corner rim where `backdrop-filter` samples across the outer border radius. Progressive blur stacks several overlays, so the rim is stronger there. A page much brighter than the frame shows a stronger glow. Frosted-glass frames cannot avoid it, because they cannot use `will-change: filter`.
- Ancestors with `opacity < 1`, filters, masks, or `transform` animations can isolate `backdrop-filter` sampling. A filter on the frame itself has the same effect. On a transparent or translucent frame, that leaves content sharp under a blurred halo. Give the frame an opaque `background-color` as well, then add `will-change: filter`: the bands blur only the frame and its content, and the page outside the rounded corner no longer reaches them. This keeps the corners clean in Chromium, Firefox and Safari, in standard and 5-layer progressive blur. 2-layer progressive blur was checked in Chromium only. Firefox ignores a filter that changes nothing, such as `filter: brightness(1)`, so use `will-change` instead. The bands also read everything the frame paints, so a `border`, `outline` or `box-shadow` on the frame can tint the corners: put borders and shadows on a wrapper whose border radius is the corner radius plus the border width. The frame looks the same, but the browser gives it its own compositing layer, and a `backdrop-filter` inside the frame can no longer read past it. A `backdrop-filter` on the frame itself, such as frosted glass, isolates sampling the same way. Precompiled frames can carry the glass on a `.fade-blur-surface` first child instead; see the [blur setup](./BLUR-SETUP.md#add-the-wrapper). Generated frames already use `contain: layout`, which creates a stacking context and contains positioned descendants, so `will-change: filter` adds neither.
- Overlay scrollbars sit under the blur bands, so they blur at the edges, just as the opacity fade fades them. To keep a scrollbar clear, use `fade-scrollbar-safe-*`. It pins a classic scrollbar and insets the bands beside it. Setting `scrollbar-width` or `scrollbar-color` on the scroller cancels the pin.

Browsers without the required scroll-driven animations or `backdrop-filter` support (plus CSS anchor positioning on multi-axis frames, and Safari < 26 or older Firefox releases) fall back cleanly to opacity fading or unmodified scrolling. Blur remains active where supported, and the library adds no canvas background of its own.

## Content Security Policy

Generated markup uses no inline styles, scripts, external SVG filter files, or `data:` images. Serve its CSS from a URL allowed by your site's policy. A same-origin static page can use:

```text
Content-Security-Policy: default-src 'none'; style-src 'self'; style-src-attr 'none'; script-src 'none'
```

The site owns the policy. The generator never changes it. Your supplied markup and other page resources must also comply; caller-authored inline styles and event handlers are preserved, not converted or authorized.

A server may put the returned CSS in a style element with a nonce permitted by its own policy. Generate that nonce in the application. The generator does not create credentials or policy exceptions.
