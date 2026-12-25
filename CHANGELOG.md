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

**Migration:** For precompiled blur, [check the built site](./AGENTS.md#verify-the-app). If you read `classes` or `profiles` from inline Vite options, pass `--dist` after building.

### Added

- Opt-in `.fade-blur-mask` structural marker on `.fade-blur-frame` applies opacity masking to the frame itself (Blur-then-Fade) for opaque frames with zero outer-edge blur leakage. Put `fade-*` opacity classes on the frame alongside `.fade-blur-mask` (and keep blur classes on the scroller).

### Changed

- Progressive blur now uses a minimax MTF-optimal Gaussian cascade (`src/blur/schedule.mjs`) normalized to an exact `1.00×` cumulative quadrature peak across standard, 2-layer, and 5-layer progressive modes.
- Two-layer precompiled progressive blur now renders both tiers on the frame's own `::before` and `::after` with zero-DOM dual masks, fixing blur loss when combined with `fade-y` on transparent scrollers and aligning rounded frosted-glass corners uniformly across standard, 2-layer, and 5-layer frames.
- Blur bands clamp inward to `min(50%, band + 2σ)` (with `--tw-band-span` normalizing mask percentages against the unpadded band) and default to `min(20%, 4.5rem)` (`1.5×` opacity stagger). Combined fade + blur injects a `1.2σ` outer opacity dead zone when `.fade-blur-mask` is not set (reset under `forced-colors` and `prefers-reduced-transparency`).
- Opacity fades use a 14-knot minimax C² 7th-degree polynomial curve with symmetric `[0, 3, 2, 5]/255` DPR-exact ordered dithering (peak `9.90 LSB`, RMS `2.52 LSB`), a compact non-squaring edge guard, and per-edge mask activation so unselected edges stay 2-stop identity masks.
- Scroll onset uses a smoothstep `linear(...)` curve with floor-coupled band growth (`0.3 + 0.7 × amount`), staggered tier `animation-range` delays, and `--tw-fade-onset` defaulting to `1`.
- `tw-fade check` flags misplaced scrollers and unknown or multiple blur profiles. Each Vite entry must load the tagged stylesheet from the build. A direct plugin import alone reports empty profile and class lists until you check the build.
- [The agent guide](./AGENTS.md) separates opacity, precompiled blur and server-generated HTML. Each path has its own verification steps.

### Fixed

- Two-layer precompiled progressive blur no longer drops edge blur when combined with `fade-y` on transparent scrollers.
- `tw-fade check --dist` reads emitted profiles, resolves standalone stylesheets relative to their manifests and distinguishes asset checks from HTML checks.
- `tw-fade generate` directs borders and shadows to an outer wrapper and calls out horizontal frame direction.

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

[Unreleased]: https://github.com/petekp/tw-fade/compare/v0.13.0...HEAD
[0.13.0]: https://github.com/petekp/tw-fade/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/petekp/tw-fade/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/petekp/tw-fade/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/petekp/tw-fade/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/petekp/tw-fade/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/petekp/tw-fade/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/petekp/tw-fade/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/petekp/tw-fade/releases/tag/v0.7.0
