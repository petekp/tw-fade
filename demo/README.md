# Demo Code Map

This demo is static output served over HTTP(S). Generated blur assets require same-origin hosting.

- `index.template.html` and `sections/` contain authored markup. `scripts/demo-sources.mjs` expands their includes before blur generation. `index.html` is generated.
- `styles.css` is generated Tailwind utility output from `demo/input.css`. Its scan includes the main demo and blur lab; the safelist supplies complete class names selected dynamically by controls.
- `styles/` contains authored theme, component, and graphic styling. `demo.css` concatenates those sections during `build:demo`.
- `animations/swell.js` draws the glass folds at the end of their travel. The background responds to layout and palette changes and stays fixed during scrolling. Browsers without WebGL use the SVG waves or the static CSS fallback with reduced motion.
- `animations/scroll-and-composable.js` runs the list and class names on browser animation timelines. `animations/eased-curve.js` moves the ribbon and lights each anchor as it passes. Add `?tune` to adjust its speed along the curve.
- `sections/blur-feature.html` shows progressive blur on three rings. The top and bottom blur bands widen as the rings separate. The graphic uses no opacity fade, pauses offscreen and respects reduced motion.
- `torph.js` is the vendored [torph](https://github.com/lochie/torph) text-morph library wrapped for a classic script (`window.Torph`). It must load before `demo-controls.js`, which morphs the Advanced class names and palette names. The bundle includes the core and the `tokens` plugin. `controls/fade-edge-morph.js` adds the shared sweep and a quicker version for the color slider.
- `demo-animations.js` owns the local spring runtime, decorative SVG animations and the page background. It must run before `demo-controls.js`.
- `controls/` contains authored control sections. `demo-controls.js` concatenates them in their existing execution order during `build:demo`. They own: the color slider and palette captions, rail card selection, clipboard feedback, advanced fade controls, and edge toggles.
- The hero entrance and pointer tilt use the pinned Motion browser script loaded by `index.html`. The pointer tilt keeps the root blur layer anchored and is inactive for touch or reduced motion. The other controls use the local spring runtime.
- `hero-lab.html`, `wave-lab.html`, and `blur-lab.html` are noindex design scratchpads. They are excluded from the production `/tw-fade` static export.
- `blur-lab.html` consumes the independent public opacity and blur selectors from `styles.css`. Its existing variants cover opacity only, single blur with opacity, progressive blur with opacity, and blur only. `blur-lab.css` and `blur-lab.js` provide presentation, separate effect selection maps, shared scrolling, and controls. Strength classes configure blur; they do not activate it.
- `../build/demo-static.mjs` owns the production static export contract for `/tw-fade`.
- `../build/verify-demo-assets.mjs` checks local asset links, script order, static export rewriting, spring rest thresholds and background markup.
- `../build/verify-demo-runtime.mjs` runs browser smoke checks for the source HTTP server and exported `/tw-fade` route across desktop, mobile, WebKit iPhone, keyboard, and reduced-motion contexts.
- `../build/verify-dist.mjs` checks the public effect API and blur pixels through both the prebuilt and Tailwind source paths. `../build/verify-blur-lab.mjs` checks the existing lab and its controls. Follow the [root README](../README.md) for API semantics and [migration guide](../MIGRATING.md#migrating-to-090) for old draft classes.

Before finishing demo edits, run:

```sh
npm run build
npm run build:demo
npm test
npm run verify
npm run verify:blur-lab
npm run export:demo -- --out .tmp/demo-static
git diff --check
```

For visual changes, serve `demo/` over HTTP and smoke-test it in Chromium and check the masthead, theme switcher, horizontal rail default state, vertical list, advanced controls, edge toggles, and animated graphics. Run `npm run export:demo -- --out .tmp/demo-static` when you need the same `/tw-fade` asset paths used by production.

The horizontal, vocabulary, and chat examples share Fade, Blur, and Both radio controls in the floating appearance panel. The effect icons have hover and keyboard-focus tooltips. Surface colors and effects remain separate radio groups. The main examples and Advanced share the effect and Progressive blur settings. The Advanced specimen attaches its extra blur layers only when progressive blur is active. Each uses an inner `fade-blur-frame` so the outer card can draw its decorative border. The cards use `isolation: auto` to preserve translucent background tones. Each blur frame inside a card paints the card's surface color at full opacity and sets `will-change: filter`, which keeps the blurred bands from darkening the rounded corners. The Advanced preview panel and blur lab shells also use `fade-blur-frame`. Each frame owns its effect configuration. Their first children own scrolling. The generated homepage uses GPU-composited `backdrop-filter` overlays. The older blur lab uses progressive spans after its scroller. The [stylesheet-only blur reference](../docs/stylesheet-blur.md) documents that CSS-only structure.

For blur changes, check the existing lab with separate opacity and blur selections. Verify axis changes replace prior selectors, readouts match active classes, and reset restores both effects' configuration. Blur-only fallback must not introduce opacity fading. A bundled WebKit viewport does not establish physical iPhone or current Safari blur behavior; record those verification gaps separately.

The homepage source is `index.template.html`. `npm run build:demo` generates `index.html` and `generated-blur.css`, then compiles the styles. The generator runs only at build time. It renders every blur configuration the controls offer and scopes each one's CSS to a `data-blur-config` value on its frame. The blur strength, edge size, and progressive blur controls change that attribute, so the page never reloads.

The default export updates the demo files in `.tmp/demo-static/tw-fade`. For a custom location, choose a fresh directory. The exporter keeps unrelated files and refuses conflicting files with the same names.

`npm run ship-demo` requires a clean `public/tw-fade` in the site checkout, including untracked and ignored files. It replaces the tracked demo, removes retired assets and commits only that directory. `--no-push` still creates the local commit when files change.

Serve the export over HTTP(S) from one origin; direct file access is unsupported.
