# Build/server blur

Generate blur markup in Node.js during a build or server render. The browser applies the effect through CSS and SVG. No browser JavaScript or React dependency is required.

For native children with a shared stylesheet and SVG bank, see the [precompiled plain-HTML setup](./BLUR-SETUP.md). The API below generates markup for each instance.

This generator requires `tw-fade` version `0.11.0` or newer. Both ESM (`import { renderFadeBlur } from 'tw-fade/blur'`) and Node 20.19+ CommonJS (`require('tw-fade/blur')`) are supported. The existing opacity-only CSS interface is unchanged.

> **HTML strings only:** `renderFadeBlur` wraps a trusted static HTML string (`scrollerHtml`). It cannot wrap live React, Vue, or Svelte component trees; for real component children, use the [precompiled setup](./BLUR-SETUP.md) or [standalone generator](./docs/blur-manual.md).

```js
import { renderFadeBlur } from 'tw-fade/blur';

const { html, css, assets } = renderFadeBlur({
  key: 'messages-feed',
  scrollerHtml: '<div class="messages" tabindex="0">...</div>',
  className: 'fade-y fade-blur-y',
  strength: 6,
  size: 0.2,
  cornerRadius: 12,
  progressive: { stops: 8, easing: 'smoothstep' },
  assetBase: '/assets/blur/',
});
```

Insert `html` into your page. Add `css` to a stylesheet loaded by that page. Write each asset's `data` to `asset.fileName` under the directory served at `assetBase`. Assets with the same filename have the same contents and can be shared between frames. The generator returns output; it does not write files or start a server.

Load `tw-fade/css` and `tw-fade/blur.css`, then the returned CSS. Tailwind users can load `tw-fade` and `tw-fade/blur.css` instead. Keep the generator import in your build or server code. It requires Node.js 20.19 or later.

The caller supplies one native scroll container and gives it a height or width through CSS. Supported root elements are `div`, `section`, `article`, `aside`, `main`, `nav`, `ul`, and `ol`. Its tag, content, accessibility attributes, and layout classes are preserved. `scrollerHtml` must be trusted template output. The generator does not sanitize HTML.

## Settings

| Option | Meaning | Default |
| --- | --- | --- |
| `key` | Optional stable seed for deterministic CSS class and SVG filter names | omitted |
| `strength` | Maximum blur radius, in nominal CSS pixels | `3` |
| `size` | Fraction of the visible scroller occupied by each edge band | `0.2` |
| `cornerRadius` | Equal rounded corners, in CSS pixels | `0` |
| `progressive` | Standard blur, or a progression through multiple blur radii | `false` |
| `className` | Frame styling and fade/blur selection classes | `fade-blur-y` |
| `attributes` | Frame ID, direction, language, role, title, and accessibility/data attributes | `{}` |
| `assetBase` | Same-origin URL directory for returned PNG mask assets | `./tw-fade-assets/` |

`size: 0.2` means 20% of the visible height at each vertical edge and 20% of the visible width at each horizontal edge. It follows resizing without measuring the element in JavaScript. Values must be greater than zero and less than `0.5`, leaving a crisp center. Fixed-pixel bands, clear zones, different sizes per edge, and elliptical corners are not supported by this generator.

`strength` accepts finite, nonnegative numbers, including fractions. There is no preset strength ceiling, but combinations that exceed the renderer's work budget throw an error. More blur levels and higher strength cost more to render. Standard single-pass blur keeps scroll cost low; keep progressive blur to one visible scroller with moderate stops (`4` to `6`), since several simultaneous large `8`-stop progressive scrollers can drop frame rates sharply even on Apple Silicon. Exact blur appearance varies by browser and display density.

Use `progressive: true` for eight blur levels with smooth easing. An object accepts `stops` from 2 through 12 and `easing: 'smoothstep'` or `'linear'`. Each level blurs the source content separately. Neighboring levels blend across the edge band. Standard blur uses one radius with a gradual transition to the sharp center.

Change strength, size, corners, stops, or easing by generating new output. The demo navigates between pre-generated pages for these settings. Existing size, clear-zone, corner, and blur-strength utility classes are rejected on generated frames. Responsive and state variants of effect classes are also rejected. Use your own layout CSS for responsive container dimensions.

Effect selectors and activation modes remain independent: `fade-y`, `fade-blur-y`, individual edge classes, and their `always`, `auto`, and `none` modes. `fade-travel-*` scales `renderFadeBlur` onset distance from its default of about `4px` without changing band width. Precompiled blur in `tw-fade init` and `tw-fade generate` uses a fixed `8px` onset ramp instead. Browsers without scroll-driven animations keep selected edges active. Fade-only containers can still use the original CSS classes directly without generation.

Decorate the frame using `className`. The caller owns its background, border, outline and shadow. The generator sets zero-specificity `min-inline-size: 0` on `.tw-fade-generated` so `1fr` CSS Grid and Flex parents can shrink horizontal scrollers cleanly, and adds no background, padding or visible rim; inside CSS Grid, still use explicit `minmax(0, 1fr)` columns or widths rather than implicit `auto` tracks. Keep frame decorations outside the scrolling element's clip.

In Chromium and Firefox, the renderer owns the scroller's `filter` and uses its `box-shadow` for hidden geometry sampling. Put authored shadows on the frame. `fade-scrollbar-safe-*` shields classic scrollbars from opacity masks, while the SVG filter on `.tw-fade-scroll` still blurs space-consuming classic scrollbars inside the scroller. In Safari 26+, `renderFadeBlur` routes blur to a hardware-composited `backdrop-filter` overlay on `.tw-fade-generated::after` (plus four `.fade-blur-layer` spans inside the frame when `progressive` is enabled) so composited descendants (`will-change: transform`, `translateZ(0)`) still blur at frame rate; transparent frame backgrounds also soften within blurred bands and rounded corners can show a subtle `0.10` corner rim. Older Safari versions fall back to opacity fading. Use the effect selectors for fading instead of replacing generated masks. For a focusable scroller, style the frame with a selector such as `.frame:has(> :focus-visible)` so its focus outline remains outside the clip.

For automatic text direction, including an ancestor with `dir="auto"`, pass `attributes: { dir: 'ltr' }` or `{ dir: 'rtl' }`. Safari can lay out nested automatic content right-to-left while selecting the left-to-right CSS rules. An explicit override applies to both the frame and scroller.

Call the generator separately for each instance on a page. Pass a unique `key` per frame when you want stable class and filter names across builds. Edits inside `scrollerHtml` keep the same generated names, while changes to blur options produce a new hash. When `key` is omitted, each call generates a fresh identifier and ignores `attributes.id`. Copying the same returned `html` twice duplicates its filter identifiers. Cache an instance's HTML and CSS together and retain the referenced assets with them.

`@media (prefers-reduced-transparency: reduce)` disables edge blur in Chromium while keeping opacity fades active. Safari does not yet expose the operating system Reduced Transparency setting to CSS. `@media (forced-colors: active)` disables blur in High Contrast modes across browsers.

## Browser rendering limits

Chromium uses the GPU-accelerated native SVG filter bank (`-native`) and Firefox uses the geometry-corrected convolution SVG filter bank (`-geometry`). Because SVG filters paint the scroller content directly, transparent frame backgrounds stay sharp in Chromium and Firefox while rounded corners clip cleanly.

In Safari 26+, WebKit bypasses ancestor SVG filters on composited descendants (such as `will-change: transform`, `transform: translateZ(0)`, active animations, video, or canvas) and evaluates large `feConvolveMatrix` passes synchronously on CPU. Routing Safari 26+ to the compositor `backdrop-filter` overlay keeps composited children blurred at frame rate, with the trade-offs that transparent backgrounds soften in the edge bands and rounded corners can show a subtle corner rim. Ancestors animating `opacity` or `transform` can also isolate `backdrop-filter` sampling during the animation.

Fractional container sizes and positions can produce a lighter halo or darker band inside blurred edges in Firefox. This affects both standard and progressive blur; uniform fills and translucent surfaces make the color change easier to see. Check your layouts at the display densities you support, and reserve progressive blur for one visible scroller because Firefox runs multiple CPU passes per stop.

Blur remains active in these browsers, and the browser selects its renderer automatically. The library adds no canvas background of its own. Opacity-only fading is unchanged.

## Content Security Policy

Generated markup uses no inline styles, scripts, or `data:` images. Serve its CSS and PNG mask assets from URLs allowed by your site's policy. A same-origin static page can use:

```text
Content-Security-Policy: default-src 'none'; style-src 'self'; style-src-attr 'none'; img-src 'self'; script-src 'none'
```

The site owns the policy. The generator never changes it. Your supplied markup and other page resources must also comply; caller-authored inline styles and event handlers are preserved, not converted or authorized.

A server may put the returned CSS in a style element with a nonce permitted by its own policy. Generate that nonce in the application. The generator does not create credentials or policy exceptions.

Serve the page and generated assets over HTTP(S) on the same origin. Opening the HTML through `file://` is unsupported.

`assetBase` validates syntax at build time (`./`, `../`, `/` root path, or `https://.../` ending in `/`); your server/hosting setup is still responsible for keeping assets on the same origin at runtime. PNG references resolve against the HTML document, while SVG filters stay inline in the returned markup.

Serve `.png` files as `image/png`. Keep asset filenames unchanged. Chromium and Firefox resolve their blur filters from the inline SVG definitions, and Safari 26+ renders blur through hardware-composited `backdrop-filter` overlays.
