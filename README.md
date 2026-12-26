# tw-fade

<img src="https://raw.githubusercontent.com/petekp/tw-fade/main/docs/assets/readme-hero.avif" alt="Three scroll containers using tw-fade: a vertical list, a horizontal row of cards and a chat thread. Each fades and blurs at the edges where more content is waiting." width="100%">

Scroll-aware opacity fades and edge blur for Tailwind CSS v4. Select either effect, or combine them. Each appears while content remains beyond an edge and clears when you reach it.

Tailwind's built-in `mask-*` utilities draw a fixed fade, which stays when you reach the end. tw-fade's fade follows the scroll position.

```html
<div class="fade-y h-64 overflow-y-auto">
  <!-- long content; top and bottom fade as you scroll -->
</div>
```

**[Live demo](https://pete.design/tw-fade)**

> For a coding agent, start with [AGENTS.md](./AGENTS.md). The same guide ships in the npm package as `node_modules/tw-fade/AGENTS.md`. It covers installation, setup by framework and how to verify the result.

Opacity fades use a single class. Current (`0.11.0+`) blur uses a plain div wrapper with GPU-composited `backdrop-filter` CSS prepared via Vite, the CLI, or `renderFadeBlur`.

| If you want | Path | Setup |
| :--- | :--- | :--- |
| **Opacity fade only** | CSS utility on scroller | `@import "tw-fade";` or `tw-fade/css` |
| **Blur (or fade + blur) with real DOM/framework children** | Precompiled blur (`0.11.0+`) | [Blur guide](./docs/blur.md) (`tw-fade init` / `tw-fade/vite`) or [Blur without Vite](./docs/blur-without-vite.md) (`tw-fade generate`) |
| **Per-instance dynamic SSR HTML blur** | `renderFadeBlur` (`0.11.0+`) | [Blur for HTML strings](./docs/blur-html-strings.md) (`tw-fade/blur`) |
| **Legacy `0.10.0` CSS-only blur** | Stylesheet-only renderer | [stylesheet-blur.md](./docs/stylesheet-blur.md) |

## Install

### Tailwind v4 source path

Use the source path in a Tailwind v4 app. It generates responsive and state variants, plus bracket values such as `fade-size-[2rem]`.

```bash
npm install -D tw-fade
```

```css
@import "tailwindcss";
@import "tw-fade";
```

### Prebuilt CSS

Use the prebuilt file with plain HTML, a CDN, or a bundler that imports CSS.

```html
<link rel="stylesheet" href="https://unpkg.com/tw-fade@0.14.1/dist/tw-fade.css" />
```

```js
import "tw-fade/css";
```

The prebuilt file contains the named, unprefixed utility set. Variants and bracket values require Tailwind's source path. Pin CDN imports to a version to avoid breaking changes.

## Usage

The following examples use opacity only. Put these classes on the element that actually scrolls. For blur, [choose a renderer](#blur-setup) before adding classes.

```html
<!-- Top and bottom -->
<div class="fade-y h-80 overflow-y-auto">...</div>

<!-- All four edges -->
<div class="fade h-80 overflow-auto">...</div>

<!-- Horizontal rail, direction-aware -->
<div class="fade-x overflow-x-auto">...</div>

<!-- Compose single edges -->
<div class="fade-top fade-end h-80 overflow-auto">...</div>

<!-- Tune the band and travel distance -->
<div class="fade-y fade-size-lg fade-travel-xl h-80 overflow-y-auto">...</div>
```

## Direction Utilities

The blur column applies to [`renderFadeBlur`](./docs/blur-html-strings.md) and [stylesheet-only blur](./docs/stylesheet-blur.md). Precompiled blur uses [one profile class](./docs/blur.md#configure-strength-and-progressive-blur) on the scroller instead. Individual edges and combined blur axes require a different renderer.

| Opacity selector | Frame blur selector | Edges |
| --- | --- | --- |
| `fade` | `fade-blur` | all four edges |
| `fade-y` | `fade-blur-y` | top + bottom |
| `fade-top` | `fade-blur-top` | top |
| `fade-bottom` | `fade-blur-bottom` | bottom |
| `fade-x` | `fade-blur-x` | horizontal start + horizontal end |
| `fade-start` | `fade-blur-start` | horizontal start |
| `fade-end` | `fade-blur-end` | horizontal end |

Selections add together within each effect. `fade-top fade-bottom` selects both opacity edges. `fade-blur-y fade-blur-x` selects all blur edges. Neither family changes the other's selection. Strength, geometry, and activation settings do not select edges by themselves.

`start` and `end` name horizontal edges and follow the HTML `dir` attribute. In LTR, start is left and end is right. RTL reverses them. `top` and `bottom` stay physical.

Opacity can inherit `dir` from an ancestor. For horizontal precompiled blur, set `dir="ltr"` or `dir="rtl"` directly on the frame. A CSS `direction: rtl` rule does not trigger RTL routing. See the [0.6.x to 0.7+ migration](./MIGRATING.md#migrating-from-tw-fade-06x-to-07) for how physical `fade-l`/`fade-r` names map to `fade-start`/`fade-end`.

```html
<div dir="rtl" class="fade-start overflow-x-auto">...</div>
```

## Blur

### Blur setup

For live children use [precompiled blur with Vite](./docs/blur.md) or [standalone generation](./docs/blur-without-vite.md). Both include the base opacity CSS (a C² polynomial ramp with symmetric DPR-exact ordered dithering, per-edge mask activation, and smoothstep scroll onset). With the default vertical profile, put `fade-blur-scroll fade-blur-y` on the scrolling child. Include `fade-y` to add opacity, or add `fade-blur-mask` on an opaque frame with `fade-y` on the frame for Blur-then-Fade. Progressive blur uses a minimax MTF-optimal Gaussian cascade at an exact `1.00×` cumulative peak across both two-layer zero-DOM dual masks and five-layer spans.

```html
<div class="fade-blur-frame">
  <div class="fade-blur-scroll fade-blur-y fade-y h-64" tabindex="0" aria-label="Messages">
    ...
  </div>
</div>
```

Horizontal profiles require an explicit `dir="ltr"` or `dir="rtl"` on the frame. A named profile such as `rail` uses `fade-blur-rail`. [Configure blur strength and progression](./docs/blur.md#configure-strength-and-progressive-blur) at build time.

Give a rounded blur frame an opaque `background-color` and `will-change: filter`, and put any border or shadow on a wrapper around it. Without these, the blur bands can darken the corners. For a frosted-glass card, put the glass on a `.fade-blur-surface` child instead of the frame. See the [rendering limits](./docs/blur.md#browser-rendering-limits) and the [blur setup](./docs/blur.md#add-the-wrapper).

Use the [per-instance SSR generator](./docs/blur-html-strings.md) when building trusted HTML strings on the server with custom per-frame `size`, individual edges, or `cornerRadius`.

For existing stylesheet-only blur, see the [legacy frame API](./docs/stylesheet-blur.md).

## Size

See [edge sizes](./docs/utilities.md#size), [travel distance](./docs/utilities.md#travel-distance), and [clear zones](./docs/utilities.md#clear-zones).

## Activation Controls

See [automatic, always, and disabled effects](./docs/utilities.md#activation-controls), including conditional composition.

## Scrollbars

See [scrollbar shielding and its limits](./docs/utilities.md#scrollbars).

## Fading The Whole Page

Fade the element that scrolls. For a full-page fade, make `<body>` the scroll container and keep the surface behind it on `<html>`.

```html
<html class="h-full overflow-hidden bg-neutral-950">
  <body class="fade-y h-full overflow-y-auto bg-transparent">
    ...
  </body>
</html>
```

1. `<body>` must have a fixed height and `overflow-y-auto`, otherwise the viewport scrolls instead.
2. The scroll container should be transparent if you want the mask to reveal the page surface behind it.

## Source Path Vs. Prebuilt

This table compares the base stylesheets. The blur selectors and strengths in this table are for the stylesheet-only renderer. Precompiled blur requires its generated stylesheet.

| | `@import "tw-fade"` | `tw-fade/css` |
| --- | --- | --- |
| Needs Tailwind v4 | yes | no |
| Opacity and blur selectors | yes | yes |
| Named blur strengths | yes | yes |
| Both activation families, at every scope | yes | yes |
| Named size/travel/clear utilities | yes | yes |
| `fade-scrollbar-safe-*` and named `fade-scrollbar-width-*` | yes | yes |
| `fade-clear-*-var` | yes | yes |
| Structural `fade-blur-frame` | yes, unprefixed | yes, unprefixed |
| Structural `fade-blur-layer` marker | yes, unprefixed | yes, unprefixed |
| Responsive and state variants | yes, using the app's theme | no |
| Arbitrary values like `fade-size-[6rem]` | yes | no |
| Integer clear values like `fade-clear-top-14` | yes | no |

The package build generates the prebuilt file from an explicit safelist. It excludes Tailwind Preflight, core Tailwind utilities, prefixed variants, arbitrary values, and integer `fade-clear-*` classes. Neither distribution provides arbitrary blur-radius utilities. When classes are built dynamically, include the complete names in Tailwind's scanned source or safelist.

## Exports

| Specifier | Resolves to |
| --- | --- |
| `tw-fade` | `./src/tw-fade.css` |
| `tw-fade/css` | `./dist/tw-fade.css` |
| `tw-fade/dist/tw-fade.css` | `./dist/tw-fade.css` |
| `tw-fade/vite` | Build plugin for Vite HTML apps |
| `tw-fade/presets` | Validated preset encoding and decoding |
| `tw-fade/blur` | Per-instance HTML/CSS blur generator |
| `tw-fade/blur.css` | Per-instance renderer styles |

`tailwindcss >=4.0.0` (for the source path) and `vite >=5.0.0 <9` (for `tw-fade/vite`) are optional peer dependencies. Neither is required for the prebuilt CSS or standalone generation. Node.js 20.19 or newer is supported across both ESM `import` and CommonJS `require()` callers.

## How It Works

The following describes the base opacity and stylesheet-only blur utilities. See [precompiled blur](./docs/blur.md) for the profile and wrapper rules.

Each effect host uses one shared four-slot animation list for raw scroll progress. Unselected edges have empty slots. Its opacity and blur amounts resolve independently from that progress, their selections, and their activation settings. For a selected edge, `auto` uses scroll progress, `always` uses the full amount, and `none` uses zero. Plain fades use `scroll(self y)` and `scroll(self inline)`. Frames use named timelines from their first child other than a glass surface, isolated by `timeline-scope`. The `:dir()` selector routes horizontal start and end.

Opacity uses a 12-layer mask stack: four cosine edge gradients, two full-size `repeating-linear-gradient` stripe layers that combine into a 4x4 ordered dither, four outer-edge guard layers, and two dormant scrollbar-shield strips. In Chromium, a zero-specificity `backdrop-filter: opacity(1)` rule keeps masked blending single-pass to prevent 8-bit banding reversals while allowing author `backdrop-*` utilities to override it (use `backdrop-filter-none` if a `position: fixed` descendant must escape a plain Chromium scroller). With a frame, this mask belongs to the scrolling child, while blur overlays render in front of it without masking the frame so the blur can sample the visible background. Missing blur capabilities leave opacity fading available and omit blur.

Raw progress normally stays at `0` when its axis cannot scroll. Forced modes do not change raw progress. Without scroll-driven animations, selected automatic opacity fades use the static full amount; disabled fades stay disabled. Blur remains unavailable even with `fade-blur-always`.

Effect selections and mode settings are local to each scroller. A nested scroller does not inherit the parent's activation or strength class. Theme tokens can inherit. Ancestor masks, opacity, and filters still affect the composed result; a child effect cannot undo them. An authored mask or `::after` on the same host can conflict with the plugin's rendering.

### Dynamic content on a stable scrollport

WebKit can retain a stale fade when a mounted scrollport swaps long content for short content. The common case starts with the scroll position at the end. Try these fixes in order:

1. Upgrade to the latest `tw-fade`.
2. Remount or key the scrollport by content identity.
3. Restart the fade animation after the content swap.
4. Add `fade-none-y` or `fade-none-x` when your app knows that axis cannot overflow. For blur, use `fade-blur-none-y` or `fade-blur-none-x`. An element using both effects needs both disable controls for that axis.

```tsx
<div key={activeTabId} className="fade-y overflow-y-auto">
  {items.map((item) => (
    <ListItem key={item.id} item={item} />
  ))}
</div>
```

Use this helper after the DOM update when remounting would discard useful element state:

```js
function resetTwFade(el) {
  const previous = el.style.animation
  el.style.animation = 'none'
  void el.offsetHeight
  requestAnimationFrame(() => {
    el.style.animation = previous
  })
}
```

The helper restarts the shared raw animations for both effects. It does not change selections or activation modes. Browser invalidation can still leave stale state after a content swap; do not treat the helper as a guarantee in affected WebKit builds.

### Public Properties

Theme with `--fade-size-*`, `--fade-travel-*`, `--fade-clear-*`, `--fade-blur-sm/md/lg`, and `--fade-scrollbar-width-*`. Runtime clear-zone properties such as `--fade-clear-top` feed the matching `-var` utilities.

The three author properties are `--tw-fade-onset`, `--tw-fade-scrollbar-width`, and `--tw-fade-scrollbar-thumb`. Treat other `--tw-fade-*` properties as internal. Raw scroll progress and effective opacity/blur amounts have different meanings; neither is an author-facing activation control.

## Accessibility

`tw-fade` changes appearance without moving content or changing focus order. Masking and blur reduce readability near an edge, so use modest bands and clear zones around controls or critical text. Blur layers pass pointer events through. Empty progressive spans should use `aria-hidden="true"`.

## Browser Support

This section describes the stylesheet-only effects. Generated blur uses the requirements and [rendering limits](./docs/blur.md#browser-rendering-limits) in its setup guide.

Opacity requires CSS masking. Its animated path also uses scroll-driven animations, registered numeric custom properties, and `:dir()` routing. Without scroll timelines, static opacity fallback remains available, including when property registration is unavailable. Activation still applies: selected automatic or forced edges show a static fade, and disabled edges stay clear.

Blur additionally requires backdrop filtering, anchor positioning and scope, and filtered `:nth-child()`. Syntax support alone does not prove that a browser renders blur correctly. `always` changes activation; it does not bypass the renderer's capability gate.

| Requested effects | Blur unsupported or anchor ineligible | Scroll timelines unavailable |
| --- | --- | --- |
| Opacity only | Opacity fade remains | Static opacity fade |
| Blur only | Unmodified content | Unmodified content |
| Both | Opacity fade remains | Static opacity fade; no blur |

Each effect's disable modes still apply in these fallback paths. A blur-only fallback never introduces an opacity fade. Transform, filter, or paint/layout containment on the scroller can make its anchor ineligible even when all required syntax is supported.

Native Safari 18.6 passes checks for static opacity, disabled effects, and blur-only fallback. It lacks the features required for blur. Safari 26.2 on an iPhone 17 Pro simulator passes single and progressive blur pixel checks through both import paths, plus scroll endpoints, RTL routing, and a tap through the overlay. Physical iPhone rendering remains unverified. WebKit can retain scroll-state residue after content shrinks; this also reproduces in the simulator. See the [dynamic-content guidance](#dynamic-content-on-a-stable-scrollport).

Older WebKit may need `-webkit-mask-*`. Run the prebuilt CSS through Autoprefixer if you support it.

## Migrating

Upgrading to `0.13.0` reserves the `surface` profile name for `.fade-blur-surface`; see [migrating to 0.13.0](./MIGRATING.md#migrating-to-0130). Upgrading to `0.12.0` can make `tw-fade check` fail on horizontal blur frames without `dir`; see [migrating to 0.12.0](./MIGRATING.md#migrating-to-0120). To adopt generated blur in `0.11.0`, follow [adopting generated blur](./MIGRATING.md#adopting-generated-blur). Upgrading stylesheet-only blur from `0.9.0` to `0.10.0+` uses [containing existing blur scrollers](./MIGRATING.md#containing-existing-blur-scrollers), and earlier upgrades cover the [0.9.0 migration](./MIGRATING.md#migrating-to-090) and [0.6.x to 0.7+ rename procedure](./MIGRATING.md#migrating-from-tw-fade-06x-to-07). Ordinary opacity-only usage keeps its names.

## Contributing

Read the [contributor rules](https://github.com/petekp/tw-fade/blob/main/CONTRIBUTING.md) before changing tw-fade itself.

The Tailwind entry is `src/tw-fade.css`. Edit the sources in `src/fade/` and rebuild `dist/tw-fade.css` with `npm run build`. The prebuilt file ships in the package and also feeds precompiled blur.

For blur setup, start at `src/init/cli.mjs`. The Vite plugin and standalone generator share `src/init/artifacts.mjs`. Keep configuration changes aligned across `src/init/config.mjs`, the type declarations and the [schema](./tw-fade.config.schema.json). The separate HTML generator lives in `src/blur/index.mjs`.

Run the relevant Node tests against the committed output before rebuilding. For setup changes, install an `npm pack` tarball in a separate app and follow its [agent guide](./AGENTS.md).

Maintainer build and verification commands for developing `tw-fade` itself (do not run inside consumer applications):

```bash
npm test
npm run build
npm run build:demo
npm run verify
npm run verify:generator
node build/verify-precompiled.mjs
```
