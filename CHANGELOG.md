# Changelog

Notable changes since 0.11.0 are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Authoring rules

- Put user-visible changes under `Unreleased` using `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, or `Security`.
- Start each bullet with the affected public API or behavior.
- Keep one `**Migration:**` line as the first content under `Unreleased`. Update it when a change requires user action.
- Put that migration line directly below every dated release heading. The release script moves the current line into the release and seeds `Unreleased` with `**Migration:** None.`.
- Link the migration procedure when a release requires user action.
- Do not rewrite released entries except to correct a factual error.
- Before this file reaches 20,000 bytes, move its oldest releases to a file in `docs/`, link it under "Older releases" and add it to `files` in `package.json`.
- Keep these rules outside `Unreleased`. `npm run release -- <bump>` moves everything under `Unreleased` into the next dated release.

## [Unreleased]

**Migration:** None.

## [0.14.4] - 2026-12-29

**Migration:** If your CI runs `tw-fade check --dist`, run it on the built site and fix what it reports. It now finds more markup mistakes.

### Changed

- `tw-fade check --dist` now fails when markup stops an effect from showing. It reports a `.fade-blur-surface` that isn't the first child of its frame, and a frame that has a surface along with `backdrop-filter` or `will-change: filter`. It also reports strength classes such as `fade-blur-md` on precompiled blur, and a named profile on a frame that has no `.fade-blur-scroll`.
- `tw-fade check --dist` now fails when the corners of a `.fade-blur-frame` have different or elliptical radii, because Chrome breaks the blur on them. It reads `--fade-blur-corner-radius` and inline styles. To round only some corners, [round a wrapper](./docs/blur.md#rounded-frames-and-glass).
- `tw-fade check --dist` now fails when `fade-blur-mask` is on the scroller, or when it is on the frame but the opacity class, such as `fade-y`, is still on the scroller. The mask has no effect in either case. [Put both on the frame](./docs/blur.md#add-the-wrapper).
- `tw-fade check --dist` warns when a frame has some `.fade-blur-layer` elements but not exactly four. Those layers have no effect.

### Fixed

- `tw-fade check` no longer tells you to move `.fade-blur-surface` from the frame to the scroller. It now says to put it on its own element, first inside the frame.

### Security

- `renderFadeBlur`, `tw-fade/vite` and `tw-fade check` now use parse5 8.1.1 or later in the 8.x series to address [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84).

## [0.14.3] - 2026-12-26

**Migration:** Rebuild generated blur CSS. Keep the manifest with the original CSS for [Vite](./docs/blur.md#share-settings--verify-builds) or [standalone verification](./docs/blur-without-vite.md#verify-the-output).

### Fixed

- `tw-fade init --undo` stops if the helper or package file changes during confirmation.
- `tw-fade/vite` loads generated defaults before the app stylesheet so Tailwind breakpoint utilities can override them.
- Nested blur frames keep their own edge direction and clear the blur when the inner profile is removed.
- `tw-fade check --dist` rejects missing manifests, modified stylesheets and links with the wrong recorded Vite base. Older Vite manifests produce a warning about the unchecked prefix.
- `renderFadeBlur` limits the number of progressive blur schedules it retains across server requests.
- The Advanced demo switches between standard and progressive blur when both axes are selected.

## [0.14.2] - 2026-12-25

**Migration:** Rebuild generated blur CSS. No class or HTML changes are needed.

### Fixed

- `.fade-blur-frame` shows its fade and blur again in Safari 27.3 and in other iPhone browsers on iOS 27.3. Neither effect appeared there before. Two cases still show nothing in Safari 27.3: a ninth or later frame in the same parent, and a frame whose parent sets its own `timeline-scope`. Wrap those frames in an extra element. See [browser rendering limits](./docs/blur.md#browser-rendering-limits).

## [0.14.1] - 2026-12-25

**Migration:** None.

### Changed

- The blur docs have clearer names. Start with [docs/blur.md](./docs/blur.md), which links to the guides for apps without Vite and for HTML strings.

## [0.14.0] - 2026-12-25

**Migration:** Rebuild generated blur CSS. If you have a blur profile called `mask`, rename it first. If your CI runs `tw-fade check`, run it with `--dist` and fix what it reports. Existing classes and markup otherwise keep working. Check your edges and glass corners. [Migrating to 0.14.0](./MIGRATING.md#migrating-to-0140) has the steps and the settings that bring back a look close to 0.13.0.

After updating, fades and blur start more gently as you scroll. Lists that can only scroll a few pixels now fade faintly. Five-layer progressive blur is weaker because its layers now combine to the strength you set. The gray band where a fade meets generated blur is almost gone. Blur no longer fades out near rounded `.fade-blur-surface` corners, so a page much brighter than the glass can now glow through.

### Added

- `.fade-blur-mask` fades a `.fade-blur-frame` with an opaque background after the blur is drawn, so no blurred color is left at the outer edge. This optional class fades the frame's own background too. Put it on the frame with the `fade-*` class. In precompiled blur, keep the blur class on the scroller. The profile name `mask` is now reserved for it. See the [blur setup](./docs/blur.md#add-the-wrapper).

### Changed

- `fade-*` and `fade-blur-*` now start light and deepen over the whole travel distance. With the default travel, a fade's edge is 4% transparent after 4px of scrolling, instead of 97%, and fully transparent after 32px. A fully open fade looks almost the same. A list with only 8px to scroll now fades faintly: its edge reaches 16% instead of 99%. Progressive precompiled blur also brings in its stronger layers later in the scroll.
- `--tw-fade-onset` defaults to `1` instead of `8`. Higher values make a faded edge transparent sooner.
- `fade-*` gradients show less grain from the dither pattern that hides banding.
- Five-layer progressive blur is weaker because its layers now combine to the strength you set. They used to reach 1.31 times that strength in precompiled blur and in `renderFadeBlur` on one axis. They reached twice that strength in stylesheet-only blur and in `renderFadeBlur` on both axes. Standard and two-layer blur already matched.
- Precompiled blur bands now cap at `4.5rem`, covering 20% of the container up to that limit. With a 16px root font size, containers longer than 360px along the blur axis get shorter bands than before.
- Two-layer progressive blur builds up more gradually toward the edge. Without an opacity fade, content further from the edge stays clearer.
- Frames with a `.fade-blur-surface` no longer fade blur out near their rounded corners. In 0.13.0, that fade could hide letters or leave them sharp in two-layer blur. A page much brighter than the glass can now glow through.
- `tw-fade check` now reports misplaced scrollers, unknown or multiple blur profiles, duplicate blur stylesheet links, invalid manifests, and Vite builds without HTML. Each Vite entry must load the tagged stylesheet from the build. With inline Vite options, `classes` and `profiles` stay empty until you build and pass `--dist`.
- [The agent guide](./AGENTS.md) separates opacity, precompiled blur, and server-generated HTML.

### Fixed

- Precompiled blur and `renderFadeBlur` leave almost no gray band at the edge when combined with a fade. Content now becomes fully transparent slightly before the edge, at up to 1.2 times the blur strength, or 3.6px by default. In Chrome, with white content on black and 6px blur, the outermost row drops from 26 to 4 of 255 levels in standard precompiled blur.
- Two-layer precompiled blur keeps blurring when you add an opacity class such as `fade-y` to a scroller with no background. Sharp text used to show through the blur.
- `tw-fade check --dist` now reads emitted profiles, resolves standalone stylesheets relative to their manifests, and distinguishes asset checks from HTML checks.
- `tw-fade generate` setup hints now put borders and shadows on an outer wrapper and remind you to set `dir` on horizontal frames.

## [0.13.0] - 2026-12-13

**Migration:** If you named a precompiled profile `surface`, rename it as [migrating to 0.13.0](./MIGRATING.md#migrating-to-0130) describes.

### Added

- `.fade-blur-surface` is an optional first child of `.fade-blur-frame` that paints the frame's surface, such as frosted glass, under the scroller and the blur bands. A `backdrop-filter` on the frame itself stopped the bands from blurring; on the surface, glass cards keep their edge blur. On such frames the bands fade out near the rounded corners, so the page outside them does not show through as a haze. See the [blur setup](./docs/blur.md#add-the-wrapper).

### Changed

- `surface` is now a reserved profile name, because a profile named `surface` would compile `.fade-blur-surface`.

## [0.12.0] - 2026-12-11

**Migration:** If `tw-fade check` now reports a horizontal blur frame without `dir`, or a page that uses a named profile without the blur stylesheet link, fix it as [migrating to 0.12.0](./MIGRATING.md#migrating-to-0120) describes.

### Changed

- `tw-fade check` fails a horizontal blur frame (`fade-blur-x` or a named profile with `axis: "x"`) whose `.fade-blur-frame` has no explicit `dir="ltr"` or `dir="rtl"`. It also finds blur classes by class name, including named profile classes, so a page that uses only a named profile now needs the precompiled stylesheet link too.
- Blur setup docs and agent templates give rounded frames an opaque background with `will-change: filter` and move borders and shadows to a wrapper around the frame. This stops the blur bands from darkening the corners in Chromium, Firefox and Safari. See [rendering limits](./docs/blur.md#browser-rendering-limits).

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

- Unified Chromium, Firefox, and Safari 26+ generated blur onto hardware-composited `backdrop-filter` overlays (band-sized edge strips on single-axis frames, automatic zero-DOM 2-layer progressive upgrade on 2-div precompiled frames or 5-layer progressive blur when 4 `.fade-blur-layer` spans are present), eliminating inline SVG filter banks, PNG mask assets, discrete precompiled onset steps, and Safari/Firefox composited-descendant and CPU SVG bottlenecks. Sets zero-specificity `min-inline-size: 0` on blur frames so Grid and Flex layouts constrain horizontal scrollers cleanly. Transparent frame backgrounds soften in blurred edge bands and bright-on-dark rounded cards can show a subtle `0.10` corner rim; see [rendering limits](./docs/blur.md#browser-rendering-limits).
- Precompiled scrollers match literal unprefixed `fade-blur-always` and `fade-blur-none` mode classes on the scrolling child, animate onset smoothly via band-scoped scroll timelines, and inherit `fade-travel-*` from `.fade-blur-frame`.
- The demo site uses deterministic generated blur keys and shared Fade, Blur, and Both controls.

### Fixed

- `fade-scrollbar-safe-y`, `fade-scrollbar-safe-x`, and `fade-scrollbar-safe-xy` protect opacity fades whether placed on `fade-blur-frame` or directly on its scrolling child.
- Horizontal right-to-left scrollers clear their trailing opacity fade and precompiled blur at maximum scroll on fractional pixel widths.
- Opacity fades apply zero-bias 4x4 ordered dithering via two full-size `repeating-linear-gradient` mask layers, which Firefox paints without stalling scroll, alongside Chromium's zero-specificity single-pass `backdrop-filter: opacity(1)`, eliminating 8-bit contour steps and banding stripes on dark and low-contrast surfaces while preserving strict CSP compatibility and author `backdrop-*` overrides (`backdrop-filter` makes plain Chromium scrollers containing blocks for `position: fixed` descendants; use `backdrop-filter-none` if fixed descendants must escape).

### Security

- The build dependency `source-map-js` is updated to `1.2.2`.

## Older releases

See [releases 0.7.0 through 0.10.0](./docs/changelog-0.7-to-0.10.md).

[Unreleased]: https://github.com/petekp/tw-fade/compare/v0.14.4...HEAD
[0.14.4]: https://github.com/petekp/tw-fade/compare/v0.14.3...v0.14.4
[0.14.3]: https://github.com/petekp/tw-fade/compare/v0.14.2...v0.14.3
[0.14.2]: https://github.com/petekp/tw-fade/compare/v0.14.1...v0.14.2
[0.14.1]: https://github.com/petekp/tw-fade/compare/v0.14.0...v0.14.1
[0.14.0]: https://github.com/petekp/tw-fade/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/petekp/tw-fade/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/petekp/tw-fade/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/petekp/tw-fade/compare/v0.10.0...v0.11.0
