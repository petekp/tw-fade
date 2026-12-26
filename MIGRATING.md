# Migrating tw-fade

Use the [0.14.0 migration](#migrating-to-0140) for the new fade and blur look. Use the [0.13.0 migration](#migrating-to-0130) for the reserved `surface` profile. Use the [0.12.0 migration](#migrating-to-0120) for the stricter `tw-fade check`. Use the [0.9.0 migration](#migrating-to-090) for independent opacity and blur controls. The [0.6.x to 0.7+ procedure](#migrating-from-tw-fade-06x-to-07) covers the earlier direction and travel renames. Apply required migrations in release order.

## Migrating to 0.14.0

1. If you named a precompiled profile `mask`, rename it in the settings and update its class on each scroller. The build fails until you do. The name `fade-blur-mask` now belongs to the [frame mask](./docs/blur.md#add-the-wrapper).
2. Rebuild any precompiled blur stylesheet and any `renderFadeBlur` output. Vite projects do this in their normal build. For standalone generation, run `tw-fade generate` again. Update the package and the generated CSS together.
3. If your CI runs `tw-fade check`, run it on the built site with `--dist` and fix what it reports. It now finds more mistakes.
4. Scroll each faded or blurred container and check its edges, especially lists that can only scroll a few pixels. Their fade and blur are now much fainter.
5. If you use a `fade-blur-surface`, check its rounded corners over your brightest background. The blur no longer fades out there, so a bright page can glow through. No setting brings the old corner fade back. A smaller corner radius, or less contrast between the page and the glass, reduces the glow.

If you preferred the previous look, these settings bring back something close to it:

- For a quicker opacity fade, set `--tw-fade-onset: 8` on the element that has the `fade-*` class. In Tailwind, add `[--tw-fade-onset:8]`. The edge then becomes fully transparent after about 8px of scrolling with the default travel, instead of 32px. This setting does not change precompiled blur or single-axis `renderFadeBlur` blur.
- For stronger five-layer blur in precompiled blur, or in `renderFadeBlur` on one axis, multiply `strength` by 1.3. The default of `3` becomes `3.9`. For `renderFadeBlur` on both axes, double it.
- For stronger five-layer blur with the stylesheet-only setup, double the radius. `fade-blur-lg` is twice `fade-blur-md`.

## Migrating to 0.13.0

If you named a precompiled profile `surface`, rename it in the settings and update its class on each scroller. For example, `panel` generates `fade-blur-panel`. Rebuild the CSS. The name `fade-blur-surface` now belongs to the [glass surface](./docs/blur.md#rounded-frames-and-glass).

## Migrating to 0.12.0

`tw-fade check` now fails a horizontal blur frame whose `.fade-blur-frame` has no explicit `dir` attribute. A horizontal frame is one whose scroller uses `fade-blur-x` or a named profile with `axis: "x"`. Add `dir="ltr"` or `dir="rtl"` to the frame. The setup guide already required it; `check` now enforces it.

`check` also finds named profile classes such as `fade-blur-rail`. A page that uses only a named profile now fails `check` when it does not load the precompiled blur stylesheet.

No other change needs action. To stop the blur bands from darkening rounded corners, follow the rounded-frame guidance in the [blur setup](./docs/blur.md#add-the-wrapper): an opaque frame background, `will-change: filter` on the frame, and borders and shadows on a wrapper.

## Adopting generated blur

Generated blur is an opt-in replacement for the stylesheet-only blur renderer. Updating the package alone does not change existing blur containers. Opacity-only containers need no migration.

1. Choose the [precompiled plain-HTML setup](./docs/blur.md) for shared settings, or the [build/server generator](./docs/blur-html-strings.md) for per-instance settings, individual edges, or custom band sizes.
2. For precompiled blur, choose the [Vite integration](./docs/blur.md) or [standalone generation](./docs/blur-without-vite.md). Serve the output over same-origin HTTP(S).
3. Keep `fade-blur-frame` on the outer div. Set `dir="ltr"` or `dir="rtl"` on that frame for horizontal blur. Put `fade-blur-scroll`, one profile class and any opacity selector on the inner scroller. Keep `transform`, `will-change`, `filter`, and `backdrop-filter` off the scroller. Replace old strength classes with [profile settings](./docs/blur.md#configure-strength-and-progressive-blur). For progressive profiles, remove the layer spans for two layers or keep four sibling spans after the scroller for five layers.
4. Put backgrounds, `fade-travel-*`, and `--fade-blur-corner-radius` on the outer frame without frame padding, and put borders and shadows on a wrapper around it. Keep scrolling dimensions and ordinary interactive children on the inner scroller. The build/server generator configures rounding through `cornerRadius` instead.
5. Verify your scroll endpoints, direction, native controls and supported display densities. Review the [browser rendering limits](./docs/blur.md#browser-rendering-limits) for transparent-background softening and high-contrast rounded corner rims.

The precompiled setup supports one axis per scroller. Both the Vite integration and the standalone command (`tw-fade generate --config`) support 1 to 4 named profiles in one stylesheet (single-profile CLI flags also remain available). Use the per-instance generator for single-edge selectors or mixed edges. Generated blur does not adopt the stylesheet-only strength presets, clear zones or responsive effect variants.

## Containing existing blur scrollers

Version `0.10.0` replaces the scroller-owned blur in `0.9.0` with a frame renderer. Use the [stylesheet-only frame setup](./docs/stylesheet-blur.md):

1. Add the unprefixed `fade-blur-frame` class to the outer frame; do not use it through variants or `@apply`. Keep the scrolling element as its first child.
2. Move effect selectors, strength, size, clear-zone, travel, activation, scrollbar-safe classes, and custom configuration from the scroller to the frame. Set `dir` on the frame so the scrolling child inherits it.
3. Keep height, overflow, focusability, and content layout on the scrolling child. Move the optional four `fade-blur-layer` spans out of it and place them after it as frame children.
4. Put borders and equal-radius round corners on the frame and keep the scrolling child borderless. Keep masks, filters, translucent opacity, and backdrop filters off the frame and ancestors that separate it from the visible background.
5. Check scroll endpoints, RTL, pointer and keyboard input, and the center. The blur now softens the visible background within its edge bands as well as the content.

Opacity-only usages on plain scrollers are unchanged. Blur selectors on an element without `fade-blur-frame` no longer render the old overlay. A manual wrapper with only containment and clipping is not equivalent to the new renderer; upgrade to `0.10.0` or newer.

## Migrating to 0.9.0

Version `0.9.0` keeps ordinary opacity-only selectors and their appearance. Review overlapping activation modes when upgrading from `0.8.0` or earlier, even if your project does not use blur. Projects using the earlier draft blur API also need the selector changes below.

The draft blur API coupled a strength class to opacity selection. The revised API selects opacity with `fade-*` directions and blur with `fade-blur-*` directions. Strength classes configure blur without activating it. See the [current API reference](./README.md#direction-utilities) for the complete contract.

### Replace draft blur usages

| Current draft usage | Replacement with the same intent |
| --- | --- |
| `fade-y` | unchanged |
| `fade-y fade-blur-md` | `fade-y fade-blur-y fade-blur-md` |
| `fade-y fade-blur-md fade-opaque` | `fade-blur-y fade-blur-md` |
| `fade-x fade-blur-sm fade-opaque` | `fade-blur-x fade-blur-sm` |
| `fade fade-blur-md` | `fade fade-blur fade-blur-md` |
| `fade-top fade-end fade-blur-lg` | `fade-top fade-end fade-blur-top fade-blur-end fade-blur-lg` |
| `fade-top fade-end fade-blur-lg fade-opaque` | `fade-blur-top fade-blur-end fade-blur-lg` |
| `fade-none` intended to disable both effects | `fade-none fade-blur-none` |
| `fade-none-y` intended to disable both vertically | `fade-none-y fade-blur-none-y` |
| `fade-always` intended to force both effects | `fade-always fade-blur-always` |

Add only the blur directions the call site intended. Do not replace every strength class with all-edge `fade-blur`. An explicit `fade-blur-md` may be omitted after migration because `md` (`3px`) is the default strength.

Remove `fade-opaque`; there is no compatibility alias. If it appeared without blur, remove the opacity selector to request no effect. Use `fade-none` when an explicit opacity override is needed. A blur selector alone now produces the blur-only result.

Keep exactly four empty direct `fade-blur-layer` spans to retain progressive rendering. Keep the marker unprefixed. Zero or any other layer count uses single blur. No renderer-mode class is needed.

### Review activation and conditional composition

Opacity and blur now have separate `auto`, `always`, and `none` families. Each supports global, `x`, `y`, `top`, `bottom`, `start`, and `end` scopes. Edge overrides axis, axis overrides global, and an absent mode falls through to automatic behavior. Explicit `auto` restores scrolling at that scope; it is not an unset operation.

At the same scope and identical variant chain, conflicts resolve as `none` > `auto` > `always`. The old implementation made `always` win over `none`. To retain forced opacity from `fade-y fade-none fade-always`, remove `fade-none`. To retain disabled opacity, remove `fade-always`. Reordering the class string does not change the result.

A matching conditional mode can replace the base at the same scope. `fade-none md:fade-always` remains a valid disabled-to-forced transition. A broader conditional mode cannot replace a narrower scope: change `fade-blur-none-y md:fade-blur-auto` to `fade-blur-none-y md:fade-blur-auto-y` when the intent is to restore automatic vertical blur.

Selectors remain additive. Use `max-md:fade-y md:fade-x` to switch axes. `fade-y md:fade-x` now selects both axes at `md`, because the previously inert prefixed selector is generated on the source path. To let a global mode resume after a breakpoint, bound a narrower mode: `fade-y fade-always max-md:fade-auto-y`. There is no public unset utility.

### Rebuild and verify

1. Record the starting diff and preserve unrelated work. Inventory authored class strings, class builders, safelists, and any code reading internal `--tw-fade-*` values.
2. Migrate each call site by intent. Keep opacity-only controls unchanged. Apply both disable namespaces when an app knows an axis cannot overflow and uses both effects.
3. Rebuild generated CSS from source. The standalone stylesheet contains named, unprefixed utilities; responsive and state variants require Tailwind's source path and the app's theme. Safelist complete dynamic class names.
4. Check pure opacity, pure blur, combined effects, and mixed edges at both scroll endpoints and mid-scroll. Check LTR/RTL, nested scrollers, and conditional entry and exit. Confirm geometry, scrollbar protection, and four-span progressive rendering retain their intended behavior.
5. Check fallbacks. Unsupported or anchor-ineligible blur-only hosts keep unmodified content. Combined hosts retain opacity fading. Without scroll timelines, opacity uses its static fallback and blur is omitted. Disabled effects remain disabled.
6. Remove active `fade-opaque` usages and implicit blur activation through strength classes. Historical notes and focused negative tests can retain the retired name.

Internal raw scroll amounts no longer encode selected, forced, or disabled effects. Diagnostics that display treatment should read effective opacity/blur amounts; prefer the public mode utilities for application controls. See [How it works](./README.md#how-it-works) and [dynamic-content guidance](./README.md#dynamic-content-on-a-stable-scrollport).

## Migrating from tw-fade 0.6.x to 0.7+

Start with the [inventory and direction decisions](./docs/migrate-0.7-inventory.md), then [apply and verify the migration](./docs/migrate-0.7-apply.md).
