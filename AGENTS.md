# Setup Guide for Coding Agents

Follow this sequence when installing or configuring `tw-fade` in an application repository. Do not inspect `demo/` or run maintainer scripts from this repository inside a consumer project.

## 1. Inspect the Target App First

Read the target project's `package.json`, workspace lockfile, bundler config, HTML shell, and main CSS entry before choosing a path:

- **Package manager:** `pnpm-lock.yaml` (`pnpm`), `yarn.lock` (`yarn`), `bun.lock` / `bun.lockb` (`bun`), or `package-lock.json` (`npm`). Check monorepo ancestor directories too.
- **Bundler / framework:** Vite client-side (`spa` / `mpa` with `index.html`), Next.js / Astro / SvelteKit / Nuxt (SSR or template-based), or plain static HTML.
- **CSS setup:** Tailwind CSS v4 (`@import "tailwindcss";`) vs standalone CSS.

## 2. Choose One Path

`tw-fade` has three current paths (`0.11.0+`). Keep blur setups on one generated path; only consult [stylesheet-blur.md](./docs/stylesheet-blur.md) when maintaining a legacy `0.10.0` `fade-blur-layer` integration.

| Path | When to choose | Install & setup | Where classes go | Stylesheet to load |
| :--- | :--- | :--- | :--- | :--- |
| **Opacity only** | Edge fade without blur | Add `@import "tw-fade";` (Tailwind v4) or `import "tw-fade/css";` | Directly on the scrolling element (`fade-y`, `fade-x`, `fade-top`, etc.) | `@import "tw-fade";` or `tw-fade/css` |
| **Precompiled blur** *(default for React/Vue/Svelte & HTML)* | Real framework components or plain HTML children inside blurred edges | Vite: `tw-fade init --yes` or direct `twFade()` from `tw-fade/vite`. Non-Vite / SSR frameworks: `tw-fade generate --config tw-fade.config.json` | Outer `.fade-blur-frame`, inner `.fade-blur-scroll.<profile-class>` (+ optional `fade-y`/`fade-x`) | Emitted `blur-*.css` or `blur.css` (already includes base fade CSS; keep `@import "tw-fade";` only if using Tailwind variants like `md:fade-x`). **Do not import `tw-fade/blur.css`.** |
| **Per-instance SSR blur** (`renderFadeBlur`) | Build-time or SSR templates generating **trusted HTML strings** needing custom per-frame `size`, single edges, or `cornerRadius` | Call `renderFadeBlur(...)` from `tw-fade/blur` (`BLUR.md`) | On `.fade-blur-frame` emitted by `renderFadeBlur` | `tw-fade` (or `tw-fade/css`), `tw-fade/blur.css`, and returned `css` |

> **Critical constraint:** `renderFadeBlur` wraps an HTML string (`scrollerHtml`). It cannot wrap live React, Vue, or Svelte component children. For component trees, always use **Precompiled blur**.

## 3. Install & Configure by Stack

### Package Installation

```sh
# npm
npm install -D tw-fade
# pnpm
pnpm add -D tw-fade
# yarn
yarn add -D tw-fade
# bun
bun add -d tw-fade
```

Use regular dependencies instead of `-D` if deploying a runtime SSR server that calls `tw-fade/blur`.

### Path A — Vite Client HTML App (`spa` / `mpa`)

1. If npm + root `index.html` + standard Vite scripts (`dev`, `build`), preview then apply:
   ```sh
   npx tw-fade init --dry-run
   npx tw-fade init --yes
   ```
   *(In pnpm/yarn/bun or custom Vite setups, install `tw-fade` first; if `init` refuses custom scripts or non-npm installs, wire the plugin directly instead:)*
   ```js
   // vite.config.mjs / vite.config.ts
   import twFade from 'tw-fade/vite';
   // Optional inline config ({ version: 1, profiles: ... }) OR use tw-fade.config.json (never both):
   export default { plugins: [twFade()] };
   ```
2. If custom axis, strength, or progressive mode are needed, create `tw-fade.config.json` (1 to 4 profiles):
   ```json
   {
     "$schema": "https://unpkg.com/tw-fade/tw-fade.config.schema.json",
     "version": 1,
     "profiles": {
       "default": { "axis": "y", "strength": 6 },
       "rail": { "axis": "x", "strength": 4 }
     }
   }
   ```
   - Profile named `"default"` compiles `.fade-blur-{axis}` (`fade-blur-y` or `fade-blur-x`).
   - Any other profile name `<name>` compiles `.fade-blur-{name}` (e.g. `rail` compiles `.fade-blur-rail`, **not** `.fade-blur-x`).
   - Reserved profile names are rejected by `tw-fade` and listed in [`tw-fade.config.schema.json`](./tw-fade.config.schema.json).
3. Update markup to use the two-wrapper structure and Tailwind retrofit pattern below.

### Path B — SSR Frameworks (Next.js, Astro, SvelteKit, Nuxt) & Plain HTML

1. Create `tw-fade.config.json` (same schema above) or pass single-profile CLI flags, then run before build/dev:
   ```sh
   npx tw-fade generate --config ./tw-fade.config.json --out public/tw-fade
   ```
   *(Avoid naming the output `public/tw-fade` if `tw-fade/vite` is also active in the same project.)*
2. Link `/tw-fade/blur.css` in your document `<head>` (`docs/blur-manual.md` has framework snippets for Next.js, Astro, SvelteKit, and Nuxt).

## 4. Retrofit Markup Safely (Positive Template)

Never place padding (`p-4`), borders (`border`), Tailwind border radius (`rounded-xl`), or shadows (`shadow-*`) on `.fade-blur-scroll`, and avoid placing `transform`, `will-change`, `filter`, or `backdrop-filter` on `.fade-blur-scroll` (so 2-layer progressive pseudo-elements clip cleanly to `.fade-blur-frame`). Keep `padding` off `.fade-blur-frame`, set `--fade-blur-corner-radius` and any `fade-travel-*` on `.fade-blur-frame` instead of relying on `rounded-*`, and move content spacing onto an inner child wrapper.

**Rounded frames (required).** Every `.fade-blur-frame` with a corner radius needs all three of these, or the blur bands darken its corners. The exception is a translucent or frosted-glass frame: skip rules 1 and 2 for it.

1. An opaque background on the frame: a color with no transparency, such as `bg-zinc-900`, or an opaque gradient.
2. `will-change: filter` on the frame (`[will-change:filter]` in Tailwind). It makes the frame the bands' Backdrop Root, so they cannot read the page outside the corner. Do not substitute `filter: brightness(1)` or any other no-op filter: Firefox ignores it. Never add it to a transparent or translucent frame: it leaves the scrolled content sharp under the blur.
3. No `border`, `outline`, `ring-*` or `shadow-*` on the frame. The bands read everything the frame paints. Put borders and shadows on an outer wrapper whose border radius equals the frame's `--fade-blur-corner-radius` plus the border width, as in the template below.

**Before:**
```html
<div class="h-64 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-900 p-4 shadow-lg">
  <!-- items -->
</div>
```

**After (vertical blur + opacity fade, Tailwind v4, border and shadow on a wrapper):**
```html
<div class="rounded-[13px] border border-zinc-800 shadow-lg">
  <div class="fade-blur-frame [--fade-blur-corner-radius:12px] bg-zinc-900 [will-change:filter]">
    <div class="fade-blur-scroll fade-y fade-blur-y h-64" tabindex="0" aria-label="Messages">
      <div class="p-4">
        <!-- items -->
      </div>
    </div>
  </div>
</div>
```

**Horizontal scroller (explicit `dir="ltr"` or `dir="rtl"` required on `.fade-blur-frame`):**
```html
<div dir="ltr" class="fade-blur-frame [--fade-blur-corner-radius:12px] min-w-0 bg-zinc-900 [will-change:filter]">
  <div class="fade-blur-scroll fade-x fade-blur-rail" tabindex="0" aria-label="Cards">
    <div class="flex gap-4 p-4">
      <!-- cards -->
    </div>
  </div>
</div>
```

- **Frosted glass (any frame, rounded or not):** never put `backdrop-filter` or `will-change: filter` on `.fade-blur-frame` when it is see-through; it stops the blur bands from blurring the content. Put the glass on a `<div class="fade-blur-surface" aria-hidden="true">` placed as the frame's first child.
- **Performance default:** Standard (`progressive: false`) or 2-layer precompiled progressive blur works with the 2-div wrapper alone; adding four `<span class="fade-blur-layer" aria-hidden="true"></span>` children inside `.fade-blur-frame` upgrades precompiled progressive blur to 5-layer progressive blur automatically.
- **CSS Grid parents:** Put `min-w-0` / `grid-template-columns: minmax(0, 1fr)` on parent Grid tracks holding horizontal scrollers.

## 5. Completion Verification Gate (Required Before Reporting Done)

Run all three checks on the consumer project before concluding:

1. **Build & verify artifacts + DOM references:**
   ```sh
   npx tw-fade check --dist dist --json
   ```
   *(Pass `--dist public/tw-fade` for plain HTML standalone `generate` output, or the built static output directory.)* Confirm `"ok": true` and `missingAssets: []`. This also verifies that horizontal blur frames in emitted HTML carry an explicit `dir="ltr"` or `dir="rtl"` attribute.
2. **Inspect emitted HTML (for precompiled Vite builds):** Confirm every HTML entry contains one `<link data-tw-fade-css ...>`.
3. **Browser pixel/runtime check (when headless browser is available):**
   - Zero console errors, zero `404` responses for `/tw-fade/blur*.css`, and zero CSP violations.
   - With scroller scrolled off `0` and overflowing:
     - Chromium/Firefox/Safari: `getComputedStyle(scroller).filter` is `none` and `getComputedStyle(frame, "::before").backdropFilter` / `getComputedStyle(frame, "::after").backdropFilter` (or `webkitBackdropFilter`) resolve to `blur(...)`; `.fade-blur-frame::before` and `.fade-blur-frame::after` are reserved for these compositor band overlays (alongside `.fade-blur-scroll::before` / `::after` for zero-DOM 2-layer progressive blur, or four `.fade-blur-layer` spans for 5-layer progressive blur).
   - Every horizontal blur frame carries an explicit `dir="ltr"` or `dir="rtl"` attribute. `tw-fade check` reads only emitted HTML files, so check frames that a client-side app renders here.
   - On a translucent or frosted-glass frame: `getComputedStyle(frame).backdropFilter` and `webkitBackdropFilter` are `none`, `willChange` does not include `filter`, and any glass is on a `.fade-blur-surface` first child.
   - On every rounded `.fade-blur-frame` (except a deliberately translucent or frosted-glass one), with its scroller not focused: `getComputedStyle(frame).willChange` includes `filter`; `backgroundColor` has no transparency, or `backgroundImage` is an opaque gradient; `borderTopWidth`, `borderRightWidth`, `borderBottomWidth` and `borderLeftWidth` are all `0px`; `outlineStyle` is `none`; and `boxShadow` is `none`.
