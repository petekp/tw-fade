# Changelog

Notable changes since 0.7.0 are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Authoring rules

- Put user-visible changes under `Unreleased` using `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, or `Security`.
- Start each bullet with the affected public API or behavior.
- Keep one `**Migration:**` line as the first content under `Unreleased`. Update it when a change requires user action.
- Put that migration line directly below every dated release heading. The release script moves the current line into the release and seeds `Unreleased` with `**Migration:** None.`.
- Link the migration procedure when a release requires user action.
- Do not rewrite released entries except to correct a factual error.
- Keep these rules outside `Unreleased`. `npm run release -- <bump>` moves everything under `Unreleased` into the next dated release.

## [Unreleased]

**Migration:** None.

## [0.14.0] - 2026-12-25

**Migration:** Rename any blur profile called `mask`, then rebuild generated blur CSS. Fades and blur now start more gently and five-layer progressive blur is weaker, so check how your edges look. [Migrating to 0.14.0](./MIGRATING.md#migrating-to-0140) has the steps and the settings that bring back a look close to 0.13.0.

This release changes how fades and blur are drawn. Both ease in as you scroll, progressive blur reaches the strength you set, and combining a fade with generated blur no longer leaves a gray band at the edge. Your existing classes and markup keep working, apart from a profile called `mask`. The measurements below come from Chrome at 2x display density, in a 240px tall container.

### Added

- `.fade-blur-mask` is an optional class for a `.fade-blur-frame` with an opaque background. It fades the whole frame after the blur is drawn, so no blurred color is left at the outer edge. The frame's own background fades too. Put it on the frame with the `fade-*` class. In precompiled blur, keep the blur class on the scroller. The profile name `mask` is now reserved for it. See the [blur setup](./BLUR-SETUP.md#add-the-wrapper).

### Changed

- `fade-*` and `fade-blur-*` ease in over the whole travel distance. A fade's edge used to be 97% transparent after 4px of scrolling, in a thin strip. It now starts wide and light, then deepens. With the default travel, it is 4% transparent after 4px, 50% after 16px and 100% after 32px. A fully open fade looks almost the same as before. A list that can only scroll a few pixels now fades and blurs faintly. With 8px to scroll, the edge reaches 16% instead of 99%. Progressive precompiled blur also brings in its stronger layers later in the scroll.
- `--tw-fade-onset` defaults to `1` instead of `8`. Higher values make a faded edge transparent sooner.
- `fade-*` gradients show less grain. Dither, a fine pattern that hides banding, now varies by up to 5 of 255 levels across a row of pixels instead of 10.
- Five-layer progressive blur is weaker, because its layers now combine to the strength you set. They used to reach 1.31 times that strength in precompiled blur and in `renderFadeBlur` on one axis. They reached twice that strength in stylesheet-only blur and in `renderFadeBlur` on both axes. Standard and two-layer blur already matched.
- Two-layer progressive blur builds up more gradually toward the edge. Without an opacity fade, content further from the edge stays clearer. In a test with fine stripes and 6px blur, 27% of the contrast was left 24px from the edge, up from 2%.
- Precompiled blur bands cover 20% of the container up to `4.5rem`. With a 16px root font size, containers longer than 360px along the blur axis get shorter bands than before.
- With Brotli compression, the blur CSS for one progressive profile grows from 1.8 KB to 2.8 KB.
- `tw-fade check` reports more mistakes: misplaced scrollers, unknown or multiple blur profiles, duplicate blur stylesheet links, invalid manifests and Vite builds without HTML files. Each Vite entry must load the tagged stylesheet from the build. With inline Vite options, `classes` and `profiles` stay empty until you build and pass `--dist`.
- [The agent guide](./AGENTS.md) separates opacity, precompiled blur and server-generated HTML.

### Fixed

- Two-layer precompiled blur keeps blurring when you add an opacity class such as `fade-y` to a scroller with no background. Sharp text used to show through the blur. In the same stripe test, contrast 16px from the edge drops from 20% to 6%.
- Precompiled blur and `renderFadeBlur` no longer leave a gray band at the edge when combined with an opacity fade. Content now becomes fully transparent slightly before the edge, at up to 1.2 times the blur strength, or 3.6px by default. With white content on black and 6px blur, the outermost row drops from 26 to 4 of 255 levels in standard precompiled blur, and from 39 to 5 in five-layer precompiled blur.
- Two-layer progressive blur now fades content near the rounded corners of frosted-glass frames, as standard and five-layer blur already did.
- `tw-fade check --dist` reads emitted profiles, resolves standalone stylesheets relative to their manifests and distinguishes asset checks from HTML checks.
- The setup hints that `tw-fade generate` prints put borders and shadows on an outer wrapper, and remind you to set `dir` on horizontal frames.

## [0.13.0] - 2026-12-13

**Migration:** None.

### Added

- `.fade-blur-surface` is an optional first child of `.fade-blur-frame` that paints the frame's surface, such as frosted glass, under the scroller and the blur bands. A `backdrop-filter` on the frame itself stopped the bands from blurring; on the surface, glass cards keep their edge blur. On such frames the bands fade out near the rounded corners, so the page outside them does not show through as a haze. See the [blur setup](./BLUR-SETUP.md#add-the-wrapper).

### Changed

- `surface` is now a reserved profile name, because a profile named `surface` would compile `.fade-blur-surface`.

## [0.12.0] - 2026-12-11

**Migration:** If `tw-fade check` now reports a horizontal blur frame without `dir`, or a page that uses a named profile without the blur stylesheet link, fix it as [migrating to 0.12.0](./MIGRATING.md#migrating-to-0120) describes.

### Changed

- `tw-fade check` fails a horizontal blur frame (`fade-blur-x` or a named profile with `axis: "x"`) whose `.fade-blur-frame` has no explicit `dir="ltr"` or `dir="rtl"`. It also finds blur classes by class name, including named profile classes, so a page that uses only a named profile now needs the precompiled stylesheet link too.
- Blur setup docs and agent templates give rounded frames an opaque background with `will-change: filter` and move borders and shadows to a wrapper around the frame. This stops the blur bands from darkening the corners in Chromium, Firefox and Safari. See [rendering limits](./BLUR.md#browser-rendering-limits).

### Fixed

- `BLUR.md` no longer says `renderFadeBlur` returns an `assets` array. It returns `{ html, css }`.
- `AGENTS.md` and `BLUR-SETUP.md` point to `tw-fade.config.schema.json` for the full list of reserved profile names, which the old inline lists left incomplete.

## [0.11.0] - 2026-11-30

**Migration:** Build-time blur is opt-in. Updating the package alone leaves existing opacity fades and `0.10.0` CSS-only blur unchanged. Follow [adopting generated blur](./MIGRATING.md#adopting-generated-blur) for band-sized GPU-composited blur across Chrome, Firefox, and Safari without manual progressive span boilerplate.

### Added

- `tw-fade init`, `tw-fade/vite`, and `tw-fade generate` compile precompiled edge-blur CSS from `tw-fade.config.json` (1 to 4 profiles, optional `$schema`), supporting Vite 5 through 8 `spa`/`mpa` builds, SSR frameworks via `--config`, `init --undo`, `tw-fade check [--dist <dir>] [--json]`, `--version`, and `AGENTS.md` agent setup routing. `tw-fade/presets` encodes and validates shareable settings codes.
- `tw-fade/blur` and `tw-fade/presets` support both ESM `import` and Node 20.19+ CommonJS `require()`.
- `tw-fade generate` writes standalone CSS and ownership metadata for plain HTML blur wrappers with no framework or browser JavaScript, and emits no external `.png` mask assets.
- `renderFadeBlur` in `tw-fade/blur` generates per-instance blur markup and CSS during a build or server render. Passing an optional `key` string keeps generated CSS class names stable across builds when only inner HTML text changes.
- `tw-fade` prints usage and exits cleanly on bare `tw-fade`, `--help`, and `-h`, including subcommand help flags.
- `@media (prefers-reduced-transparency: reduce)` disables edge blur in Chromium and Firefox while keeping opacity fades active. Safari does not yet expose the operating system Reduced Transparency setting to CSS. `@media (forced-colors: active)` disables blur in High Contrast modes across browsers.

### Changed

- Unified Chromium, Firefox, and Safari 26+ generated blur onto hardware-composited `backdrop-filter` overlays (band-sized edge strips on single-axis frames, automatic zero-DOM 2-layer progressive upgrade on 2-div precompiled frames or 5-layer progressive blur when 4 `.fade-blur-layer` spans are present), eliminating inline SVG filter banks, PNG mask assets, discrete precompiled onset steps, and Safari/Firefox composited-descendant and CPU SVG bottlenecks. Sets zero-specificity `min-inline-size: 0` on blur frames so Grid and Flex layouts constrain horizontal scrollers cleanly. Transparent frame backgrounds soften in blurred edge bands and bright-on-dark rounded cards can show a subtle `0.10` corner rim; see [rendering limits](./BLUR.md#browser-rendering-limits).
- Precompiled scrollers match literal unprefixed `fade-blur-always` and `fade-blur-none` mode classes on the scrolling child, animate onset smoothly via band-scoped scroll timelines, and inherit `fade-travel-*` from `.fade-blur-frame`.
- The demo site uses deterministic generated blur keys and shared Fade, Blur, and Both controls.

### Fixed

- `fade-scrollbar-safe-y`, `fade-scrollbar-safe-x`, and `fade-scrollbar-safe-xy` protect opacity fades whether placed on `fade-blur-frame` or directly on its scrolling child.
- Horizontal right-to-left scrollers clear their trailing opacity fade and precompiled blur at maximum scroll on fractional pixel widths.
- Opacity fades apply zero-bias 4x4 ordered dithering via two full-size `repeating-linear-gradient` mask layers, which Firefox paints without stalling scroll, alongside Chromium's zero-specificity single-pass `backdrop-filter: opacity(1)`, eliminating 8-bit contour steps and banding stripes on dark and low-contrast surfaces while preserving strict CSP compatibility and author `backdrop-*` overrides (`backdrop-filter` makes plain Chromium scrollers containing blocks for `position: fixed` descendants; use `backdrop-filter-none` if fixed descendants must escape).

### Security

- The build dependency `source-map-js` is updated to `1.2.2`.

## [0.10.0] - 2026-10-19

**Migration:** Blur scrollers need a containing wrapper. Move effect configuration to `fade-blur-frame` and progressive spans beside its scrolling child. See [blur wrapper migration](./MIGRATING.md#containing-existing-blur-scrollers). Opacity-only usages are unchanged.

### Added

- `fade-blur-frame` owns effect configuration and reads its first child's scroll timelines. Blur layers sit outside the child's fade mask to replace sharp edges over transparent backgrounds. Progressive spans are frame children. Equal-radius round corners are supported; the background also softens within blur bands.
- The homepage's Advanced demo includes Fade, Blur, and Both modes, a blur-strength control, and frame setup instructions.

## [0.9.0] - 2026-10-17

**Migration:** Draft blur users must adopt independent selectors and controls. Existing opacity users should review overlapping modes: `none` now wins over `always` at the same scope and condition. Follow the [0.9.0 migration procedure](./MIGRATING.md#migrating-to-090).

### Added

- `fade-blur`, `fade-blur-x`, `fade-blur-y`, and the `top`, `bottom`, `start`, and `end` blur selectors choose edges independently of opacity fading. Single blur needs no layer elements; four direct `fade-blur-layer` spans opt into progressive blur.
- `fade-auto` and the independent `fade-blur-auto`, `fade-blur-always`, and `fade-blur-none` controls configure selected edges. Both effect families support global, axis, and edge scopes, with edge-over-axis-over-global resolution.
- Responsive and state variants now work for effect selectors, activation controls, named blur strengths, and scrollbar-safe controls through the Tailwind source path. The prebuilt stylesheet remains the named, unprefixed API.

### Changed

- The prebuilt stylesheet shares renderer rules across direction selectors while preserving the single-class API.
- The demo shows more of the first scrolling example on mobile.
- `fade-blur-sm`, `fade-blur-md`, and `fade-blur-lg` now set strength only. Blur selectors default to `md` (`3px`); size, clear zones, travel, and onset remain shared between effects.
- Activation modes at the same scope and identical variant chain now resolve as `none` > `auto` > `always`, independently of class-string order. Active conditional modes can still replace base modes at the same scope. Explicit `auto` restores scrolling there.
- Blur fallback preserves the requested effects: blur-only content remains unmodified, while combined usage retains opacity fading. Force controls do not bypass missing renderer support or ineligible anchors.
- Documentation: shortened the README and made the 0.6.x migration procedure explicit about package updates, RTL decisions, scan scope, recovery, and verification.
- Release metadata: release preparation now requires a first-line migration status and at least one change-note bullet under `Unreleased`.

### Fixed

- Component-layer `@apply` configuration and authored `--tw-fade-onset` values override internal defaults. Onset stays local to each scroller.
- Demo scrollers show keyboard focus on their unmasked containers. The surface picker keeps one Tab stop on the selected color and shows keyboard focus.
- Failed install-command copies show and announce the recovery action.

### Removed

- Draft `fade-opaque` was removed. Select blur without opacity directions for blur-only rendering. No alias is provided.

## [0.8.0] - 2026-07-31

**Migration:** None. Existing fade utilities keep their behavior; scrollbar helpers are opt-in.

### Added

- `fade-scrollbar-safe-y`, `fade-scrollbar-safe-x`, and `fade-scrollbar-safe-xy` shield classic scrollbars from the fade. The suffix names the scroll axis. Use `-y` with `overflow-y`, `-x` with `overflow-x`, and `-xy` for both. Apply `-x` or `-xy` only while horizontal overflow exists.
- `fade-scrollbar-width-sm`, `fade-scrollbar-width-md`, and `fade-scrollbar-width-lg` set the opted-in bar and shield to `11px`, `15px`, and `17px`. They inherit and do not enable protection by themselves. Theme with `--fade-scrollbar-width-*` or set `--tw-fade-scrollbar-width` directly. Set `--tw-fade-scrollbar-thumb` to override the thumb color.
- Browser support: scrollbar shielding requires scroll-driven animations and `::-webkit-scrollbar`. Release Firefox, Safari 17.x, and Safari 18.x keep their native scrollbars unchanged.
- Compatibility: do not combine a safe utility with `scrollbar-width`, `scrollbar-color`, or Tailwind's `scrollbar-thin`, `scrollbar-auto`, `scrollbar-none`, `scrollbar-thumb-*`, or `scrollbar-track-*`. Either CSS property cancels the scrollbar pin in Blink; `scrollbar-width` also cancels it in WebKit. The mask strip remains and can cover content.
- Geometry: any safe utility pins both scrollbar axes on that element, including on macOS. Safari can place the vertical shield over content when `overflow-y-auto` does not overflow. Use `overflow-y-scroll` or apply `fade-scrollbar-safe-y` only while vertical overflow exists.

See [Scrollbars](./README.md#scrollbars) for setup, limits, and examples.

### Fixed

- `fade-scrollbar-safe-y` and `fade-scrollbar-safe-xy` now make the inline-end ramp reach full transparency at the content edge beside a classic vertical scrollbar.
- Scrollbar mask layers now have explicit fallbacks, so the fade still works in engines without `@property`.
- Scrollbar shields now use the padding box, which keeps them aligned on bordered scroll containers.
- Negative scrollbar widths now clamp to `0px` before they reach the bar or mask.

## [0.7.1] - 2026-06-29

**Migration:** None.

### Fixed

- Scroll-driven animation ranges now avoid exact start and end endpoints, so Chromium resets fade amounts when a mounted scrollport changes from overflowing to non-overflowing content.

### Changed

- Documentation: added [guidance for dynamic content on a stable scrollport](./README.md#dynamic-content-on-a-stable-scrollport), including remount, reset-helper, and `fade-none-*` options.

## [0.7.0] - 2026-06-28

**Migration:** Required from 0.6.x. Follow [MIGRATING.md](./MIGRATING.md).

### Added

- `fade-start` and `fade-end` select direction-aware horizontal edges through `:dir()`.
- `fade-none`, `fade-none-x`, and `fade-none-y` disable selected fades.
- `fade-always`, `fade-always-x`, and `fade-always-y` pin selected fades at full strength.
- `fade-size-top-*`, `fade-size-bottom-*`, `fade-size-start-*`, and `fade-size-end-*` set one edge's fade size.
- `fade-clear-top-*`, `fade-clear-bottom-*`, `fade-clear-start-*`, and `fade-clear-end-*` set one edge's clear zone.

### Changed

- Breaking: `fade`, `fade-y`, `fade-top`, `fade-bottom`, `fade-x`, `fade-start`, and `fade-end` replace the old direction names.
- Breaking: `fade-x` keeps its name but selects inline start and end rather than fixed physical left and right. Review RTL surfaces.
- Breaking: `fade-range-*` and `--fade-range-*` became `fade-travel-*` and `--fade-travel-*`.
- Breaking: `fade-clear-t-*`, `fade-clear-b-*`, `fade-clear-l-*`, and `fade-clear-r-*`, including their `-var` forms, became the `top`, `bottom`, `start`, and `end` families. The matching `--fade-clear-t`, `--fade-clear-b`, `--fade-clear-l`, and `--fade-clear-r` properties changed the same way. Follow [MIGRATING.md](./MIGRATING.md) for left and right RTL decisions.
- Breaking: `fade-clear-xy-*`, `fade-clear-xy-var`, and `--fade-clear-xy` became `fade-clear-*`, `fade-clear-var`, and `--fade-clear`.
- Breaking: `fade-static` became `fade-always`.
- Edge transparency is separate from travel. `fade-travel-*` controls how fast the soft band opens; `--tw-fade-onset` controls edge speed.
- The default travel changed from `md` to `sm`.
- The README's prebuilt CSS URL is pinned to a release instead of following the newest version.

### Removed

- The old direction classes `fade-t`, `fade-b`, `fade-l`, `fade-r`, and `fade-xy` were removed.
- Their old per-edge families `fade-size-t-*`, `fade-size-b-*`, `fade-size-l-*`, `fade-size-r-*`, `fade-clear-t-*`, `fade-clear-b-*`, `fade-clear-l-*`, and `fade-clear-r-*` were removed.
- The global `fade-range-*` family was removed in favor of `fade-travel-*`.
- No public `fade-left` or `fade-right` alias is provided.

[Unreleased]: https://github.com/petekp/tw-fade/compare/v0.14.0...HEAD
[0.14.0]: https://github.com/petekp/tw-fade/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/petekp/tw-fade/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/petekp/tw-fade/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/petekp/tw-fade/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/petekp/tw-fade/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/petekp/tw-fade/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/petekp/tw-fade/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/petekp/tw-fade/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/petekp/tw-fade/releases/tag/v0.7.0
