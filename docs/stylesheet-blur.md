# Stylesheet-only blur (`0.10.0` API)

The following setup is the CSS-only `backdrop-filter` overlay API introduced in `0.10.0`. For new `0.11.0+` projects, start with [AGENTS.md](../AGENTS.md) or the [precompiled setup](./blur.md), which renders hardware-composited band-sized `backdrop-filter` overlays without manual progressive span boilerplate across Chromium, Firefox, and Safari 26+.

Put `fade-blur-frame`, effect selectors, and configuration on the outer frame. Its first child must be the scrolling element. Size that child for your layout and give it `overflow: auto`.

```html
<div class="fade-blur-frame fade-blur-y" style="border-radius: 1rem">
  <div style="height: 20rem; overflow: auto">
    ...
  </div>
</div>
```

Keep `fade-blur-frame` unprefixed in the markup; it is structural and cannot be used through `@apply`. Apply responsive and state variants to the effect and configuration utilities on that frame.

With Tailwind, use `rounded-xl` on the frame and `h-80 overflow-y-auto` on the child. Set `dir` on the frame or an ancestor so its controls and scrolling child share the same direction. The frame renderer is available in both the Tailwind source and prebuilt CSS.

The stylesheet-only frame reads its child's scroll timelines. It applies opacity fading to that child and renders blur beside it, outside the fade mask. The blur samples content together with the visible page background. Transparent backgrounds stay visible and also soften within the selected blur bands. Layout and compositing can still produce halos or darker corners; the generated setup uses a different renderer.

Put borders and equal-radius round corners on the frame; keep its scrolling child borderless. Unequal radii and `corner-shape` shapes other than `round` can cause Chromium to blur the center despite its mask. See [Chromium issue 574875260](https://issues.chromium.org/issues/574875260).

Keep masks, filters, opacity below `1`, and backdrop filters off the frame and its ancestors between the frame and the visible background. They can isolate that background from the renderer and restore the halo. Avoid `isolation: isolate` on translucent containers around the frame; it can create brightness bands in Chromium. Put transforms on the frame rather than the scrolling child. Paint containment clips content outside the frame and makes it a containing block for positioned descendants; place popovers outside it when they need to escape. Use an inset focus indicator on the scroller, such as `outline-offset: -2px`, or draw the indicator on the frame.

Block, flex, grid, relative, and absolute scrollers can use the frame. An absolutely positioned scroller needs a sized frame and can fill it with `inset: 0`. Keep the scrollport inside the frame's bounds. Large effect bands can meet in the middle; leave space between the selected bands when you want a crisp center.

The frame renderer requires version `0.10.0` or newer. See [migration guidance](../MIGRATING.md#containing-existing-blur-scrollers) when upgrading from `0.9.0`.

### Progressive blur

The default uses one blur layer. Add exactly four empty spans to the frame, after the scrolling child, for five increasing blur radii.

```html
<div class="fade-blur-frame fade-y fade-blur-y fade-blur-md" style="border-radius: 1rem">
  <div style="height: 20rem; overflow: auto">
    ...
  </div>
  <span class="fade-blur-layer" aria-hidden="true"></span>
  <span class="fade-blur-layer" aria-hidden="true"></span>
  <span class="fade-blur-layer" aria-hidden="true"></span>
  <span class="fade-blur-layer" aria-hidden="true"></span>
</div>
```

`fade-blur-sm`, `fade-blur-md`, and `fade-blur-lg` set strength only. They do nothing without a blur selector. The single radii are `2px`, `3px`, and `6px`; a selector without a strength class uses `md` (`3px`). There is no arbitrary-radius utility in this API. Override `--fade-blur-sm`, `--fade-blur-md`, or `--fade-blur-lg` with a CSS length to tune a preset.

Progressive mode stacks five smaller radii over strips that narrow toward the edge. Where all five overlap at the edge, they combine to the chosen strength. It approximates a gradual change in blur, without promising an exact radius at every pixel. Layer counts other than four use single blur. The scrolling element must remain the first child. Keep the structural `fade-blur-layer` marker unprefixed; apply variants to the parent blur utilities. Conditional switching between single and progressive structure is not a utility feature.

Blur strength does not change opacity. `fade-size-*`, per-edge sizes, `fade-clear-*`, travel, and onset configure both effects. Activation is independent: `fade-none` disables opacity, and `fade-blur-none` disables blur. See [activation controls](./utilities.md#activation-controls).

Both renderers preserve pointer input. A blur selector reserves the frame's `::after` and `anchor-scope`. The frame reserves its own `timeline-scope` and its child's `anchor-name` and `scroll-timeline`. From Safari 27.3, it also sets `timeline-scope` on its parent; see [browser rendering limits](./blur.md#browser-rendering-limits). Layers use z-index 1000–1004 inside the frame; keep content below that range. Use a frame that permits direct spans, such as a `div`. Its scrolling child may be a native list.

Blur needs backdrop filters, CSS anchor positioning and scope, filtered `:nth-child()`, scroll-driven animations, and `timeline-scope`. Blur selectors outside a `fade-blur-frame` do not render blur. See [fallbacks and support](../README.md#browser-support) for the effect-specific result.

Blur uses the same raw scroll state as opacity fading. The [dynamic-content limitation](../README.md#dynamic-content-on-a-stable-scrollport) applies to both. When an axis cannot overflow, disable each selected effect on that axis.

