# Fade utility reference

Use this reference for opacity and [stylesheet-only blur](./stylesheet-blur.md). For [precompiled blur](../BLUR-SETUP.md#configure-strength-and-progressive-blur), configure blur strength and progression in the profile. Size and clear utilities on the scrolling child affect only opacity. See [wrapper placement and modes](../BLUR-SETUP.md#add-the-wrapper) for travel and activation. For [`renderFadeBlur`](../BLUR.md#settings), use the generator options for geometry.

## Size

Size controls the reach of both effects from each selected edge.

| Utility | Affects |
| --- | --- |
| `fade-size-*` | all edges |
| `fade-size-y-*` | top + bottom |
| `fade-size-x-*` | start + end |
| `fade-size-top-*` | top |
| `fade-size-bottom-*` | bottom |
| `fade-size-start-*` | horizontal start |
| `fade-size-end-*` | horizontal end |

```html
<div class="fade fade-size-md fade-size-top-2xl overflow-auto">...</div>
```

Size precedence runs from edge to axis to global to default. For example, `fade-size-top-*` overrides `fade-size-y-*`, which overrides `fade-size-*`.

`tw-fade` caps the default at `min(12%, 3rem)`. Named sizes use Tailwind's `--spacing` token, with `0.25rem` as the fallback.

Explicit sizes are not capped. Opposing bands can overlap and cover the center of a small scroller.

| Step | Value | Step | Value |
| --- | --- | --- | --- |
| `xs` | `1.5rem` | `xl` | `5rem` |
| `sm` | `2rem` | `2xl` | `6rem` |
| `md` | `3rem` | `3xl` | `8rem` |
| `lg` | `4rem` | `4xl` | `10rem` |

You can override the tokens:

```css
@theme {
  --fade-size-md: 2.5rem;
}
```

The source path accepts named values, lengths, and percentages, including `fade-size-[15%]`.

## Travel Distance

`fade-travel-*` controls how far you scroll before either effect reaches its full band width. Travel is shared by opacity and blur. Onset is shared by opacity and [stylesheet-only blur](./stylesheet-blur.md).

```html
<div class="fade-y fade-travel-sm overflow-y-auto">...</div>
<div class="fade-y fade-travel-[80px] overflow-y-auto">...</div>
```

Smaller values open the band sooner. By default, the edge reaches its full fade or blur at the end of the travel, when the band reaches its full width.

Set `--tw-fade-onset` to a number on the element that has the `fade-*` class to make its edge transparent sooner. With stylesheet-only blur, that is the blur frame, and the setting applies to the blur too. The default is `1`. With `8`, the edge is fully transparent after about a quarter of the travel, while the band continues to widen. Onset stays local to each scroller. A nested scroller keeps its default unless you set a value on it. Precompiled blur bands and single-axis `renderFadeBlur` bands ignore this setting.

Travel uses the same named steps as size through its own `--fade-travel-*` tokens, and defaults to `sm`. The source path also accepts bracket values such as `fade-travel-[80px]`.

## Clear Zones

Clear zones offset an edge's opacity fade and blur. Use them for sticky headers, sticky footers, or fixed controls inside the scroll container. A clear zone applies to its edge; it does not protect a rectangle from other selected edges. For example, a top clear zone does not prevent a horizontal effect crossing the same header.

| Utility | Affects |
| --- | --- |
| `fade-clear-*` | all edges |
| `fade-clear-y-*` | top + bottom |
| `fade-clear-x-*` | start + end |
| `fade-clear-top-*` | top |
| `fade-clear-bottom-*` | bottom |
| `fade-clear-start-*` | horizontal start |
| `fade-clear-end-*` | horizontal end |

```html
<div class="fade-top fade-clear-top-[56px] h-80 overflow-y-auto">
  <header class="sticky top-0 h-14">...</header>
  ...
</div>
```

The source path accepts named values, lengths, percentages, and bare integers. An integer uses `--spacing * N`, so `fade-clear-top-4` resolves to `1rem` with the default spacing unit.

### Dynamic Clear Zones

Append `-var` when the clear zone depends on runtime layout:

```html
<div class="fade-top fade-clear-top-var" style="--fade-clear-top: 56px">
  ...
</div>
```

Use `fade-clear-var`, an axis form such as `fade-clear-y-var`, or an edge form such as `fade-clear-top-var`. Values fall back from edge to axis to global to `0px`.

```css
--fade-clear-top: 56px;
--fade-clear-y: 24px;
--fade-clear: 0px;
```

<a id="force-or-disable-a-fade"></a>

## Activation Controls

Each effect has its own activation settings. Pair a setting with an effect selector; a mode alone does not select an edge or create an effect.

| Meaning | Opacity | Blur |
| --- | --- | --- |
| Follow scrolling; default | `fade-auto` | `fade-blur-auto` |
| Force selected edges on | `fade-always` | `fade-blur-always` |
| Disable selected edges | `fade-none` | `fade-blur-none` |

Every mode supports global, `x`, `y`, `top`, `bottom`, `start`, and `end` scopes. Examples include `fade-auto-top`, `fade-none-y`, and `fade-blur-always-start`.

An edge setting wins over an axis setting, which wins over a global setting. An absent setting falls through to the broader scope, then to automatic behavior. An explicit `auto` stops that fallthrough. None of these modes removes an edge selection.

| Classes | Result |
| --- | --- |
| `fade fade-always fade-none-x` | Vertical opacity forced on; horizontal opacity off |
| `fade fade-none fade-always-y` | Vertical opacity forced on; horizontal opacity off |
| `fade-y fade-always fade-none-y fade-auto-top` | Top opacity follows scrolling; bottom opacity off |
| `fade-y fade-blur-y fade-none` | Blur remains automatic; opacity off |
| `fade-y fade-blur-y fade-none fade-blur-none` | Both effects off |

Prefer one mode per scope and condition. Conflicting modes at the same scope and identical variant chain resolve as **`none` > `auto` > `always`**, regardless of class-string order. Thus `fade-always fade-auto` is automatic, and adding `fade-none` disables it. This order is a tie-break within one condition; it does not outrank active conditional overrides.

### Conditional Composition

On the Tailwind source path, responsive and state variants replace the base mode at the same scope while their condition matches. When the condition ends, the base applies again. All six transitions work:

| Classes, alongside `fade-y` | Below `md` | At `md` and above |
| --- | --- | --- |
| `fade-auto md:fade-always` | automatic | forced on |
| `fade-auto md:fade-none` | automatic | off |
| `fade-always md:fade-auto` | forced on | automatic |
| `fade-always md:fade-none` | forced on | off |
| `fade-none md:fade-auto` | off | automatic |
| `fade-none md:fade-always` | off | forced on |

The same rules apply to `fade-blur-*` modes and state conditions such as `hover:`, `focus-visible:`, `group-hover:`, and `data-[open]:`. To disable both effects at a breakpoint, use both `md:fade-none` and `md:fade-blur-none`.

Scope still takes priority. `fade-blur-y fade-blur-none-y md:fade-blur-auto` stays disabled because the axis setting is narrower. Use `md:fade-blur-auto-y` to replace that setting.

Selectors add edges. `fade-y md:fade-x` selects both axes at `md`. Use `max-md:fade-y md:fade-x` to switch from vertical to horizontal selection, or `fade-y md:fade-x md:fade-none-y` to suppress the vertical treatment there. The same applies to blur.

There is no public unset mode. To resume broader-scope resolution, bound the narrower setting: `fade-y fade-always max-md:fade-auto-y` is automatic below `md` and forced at `md`. An unconditional `fade-auto-y` would continue to override the global mode.

Class concatenation is not a merge strategy. Remove obsolete selectors or modes when replacing a component's configuration. Different simultaneously active conditions use CSS specificity, cascade layers, and Tailwind's variant order. Custom variants can change those factors; equivalent conditions written as different variant chains are not treated as one conflict group.

## Scrollbars

Classic scrollbars sit inside the scroll container's box, so the mask can fade their ends. Overlay scrollbars on macOS, iOS, and Android paint above the mask and need no change.

If you can hide the scrollbar, use `scrollbar-none` or `scrollbar-width: none`. To keep a classic scrollbar visible, add a `fade-scrollbar-safe-*` class for the scroll axis:

| Utility | Effect |
| --- | --- |
| `fade-scrollbar-safe-y` | shields the vertical bar |
| `fade-scrollbar-safe-x` | shields the horizontal bar |
| `fade-scrollbar-safe-xy` | shields both bars |
| `fade-scrollbar-width-sm\|md\|lg` | sets `11px`, `15px` (default), or `17px` |

Choose the suffix from the scroll axis. Use `-y` with `overflow-y` and `-x` with `overflow-x`:

```html
<div class="overflow-y-auto fade-y fade-scrollbar-safe-y">...</div>
```

The wrong suffix can place the opaque shield over content.

`fade-scrollbar-width-*` sets an opted-in scroller's width and inherits, so you can place it on the scroller or an ancestor. It does not enable protection by itself:

```html
<body class="fade-scrollbar-width-lg">
  <!-- protected descendants use 17px bars -->
</body>
```

Override named widths through the `--fade-scrollbar-width-*` theme tokens. The source path accepts lengths such as `fade-scrollbar-width-[13px]`; bare integers do not compile. The plugin clamps negative widths to `0px`.

In Blink and WebKit, the safe utilities pin the scrollbar width and add a mask strip of the same size. The pin applies to the element, so both scrollbar axes become classic, including on macOS. The vertical strip follows the bar under RTL.

Use `--tw-fade-scrollbar-width` for a custom width and `--tw-fade-scrollbar-thumb` for the thumb color:

```html
<div class="fade-y fade-scrollbar-safe-y overflow-y-auto" style="--tw-fade-scrollbar-thumb: #888">...</div>
```

Do not combine a safe utility with `scrollbar-width`, `scrollbar-color`, or Tailwind's `scrollbar-thin`, `scrollbar-auto`, `scrollbar-none`, `scrollbar-thumb-*`, and `scrollbar-track-*` utilities. Both properties cancel the pin in Blink; `scrollbar-width` also cancels it in WebKit. The mask strip remains in place. Use `fade-scrollbar-width-*` for size and `::-webkit-scrollbar-track` or `::-webkit-scrollbar-thumb` for colors.

### Limits

- Firefox ignores `::-webkit-scrollbar`, so the safe utilities cannot shield its bars.
- Safari can place the vertical shield over content when `overflow-y-auto` has no vertical overflow. Use `overflow-y-scroll` or add `fade-scrollbar-safe-y` when vertical overflow exists.
- The safe utilities require scroll-driven animations. They leave native scrollbars unchanged in Safari 17.x, Safari 18.x, and Firefox release.

