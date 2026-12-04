# backdrop-filter: limiting what blur() reads to the visible region

This explainer backs a proposal on [w3c/csswg-drafts#14908](https://github.com/w3c/csswg-drafts/issues/14908). That issue asks whether the "clipped" border box in the `backdrop-filter` edge rule includes clips from ancestors, and whether an `overflow` clip with `border-radius` should limit what a descendant's `backdrop-filter` reads.

The testcase is [repro-edge.html](repro-edge.html). Draft reftests are in [tests/](tests/), and the simulation behind the figures is in [simulation/](simulation/).

## Proposed resolution

This proposes two resolutions. The first is cheap to implement and can stand alone.

1. A clip that applies to the element and has straight, aligned edges, such as a plain `overflow` clip, shrinks the rectangle `blur()` mirrors at, so the blur stops at the clip edge.
2. Where the visible region is not that rectangle, such as a rounded ancestor clip or the element's own shaped border edge, `blur()` weights each pixel by how much of it lies inside the region, and renormalizes.

Together they answer both questions in #14908. "Clipped" includes clips from ancestors, and an `overflow` clip limits what a descendant's `backdrop-filter` reads without becoming a Backdrop Root.

## What happens today

The testcase covers the cases below. Each card is white on a black page, so any gray inside a card is page color blurred in from outside a clip.

![Chromium 158 rendering of the test cases](repro-edge-chrome.png)

| Case | Pixel sampled | Chromium 158 |
|---|---|---|
| 1. Ancestor `overflow: clip` with `border-radius: 32px` | 12px, 12px from the corner | rgb(175 175 175) |
| 2. The element's own `border-radius`, black only outside its curve, no ancestor clip | 12px, 12px | rgb(176 176 176) |
| 3. Element extends 60px past a straight `overflow: clip` edge | 2px inside the edge | rgb(149 149 149) |
| 4. Ancestor clip with `corner-shape: squircle` | 14px, 14px | rgb(207 207 207) |
| 5. No blur (control) | 12px, 12px | rgb(255 255 255) |

Case 1 gives the same value in Chromium 159. Firefox and Safari are not tested yet.

In Chromium there are two causes:
- Cases 1, 3 and 4: Blink sets the compositor's `backdrop_filter_bounds` from the element's own border geometry, which "has no knowledge of ancestor clips" (from the commit message of [CL 7530257](https://chromium-review.googlesource.com/c/chromium/src/+/7530257)). The renderer mirrors at the element's own rectangle and blurs everything inside it.
- Case 2: the bounds are the element's rounded path. The renderer mirrors at the path's bounding rectangle ([L3234](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L3234), [L3294](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L3294)) and erases what lies outside the path only after filtering ([`ClearOutsideBackdropBounds`](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L956)).

## Why

- Pixels outside an ancestor's clip lie behind no visible part of the element, since the element is clipped away there. Blurring them in shows content that isn't behind what the user sees. fxtf-drafts#342 clipped the input to the border box so content outside the element would not bleed into the blur. fxtf-drafts#374 kept that and replaced edgeMode="duplicate" with "mirror", because duplicate made thin lines at the edge flicker.
- For the element's own curve (case 2), #14717 resolved that `backdrop-filter` follows the shaped border edge, and #14868 defines the mirror edge that way. The pixels outside the element's own curve are visible beside the element, so this changes how rounded glass elements look near their corners today. Resolution 2 says how to meet #14868's text at a curve.
- The workaround only works on opaque ancestors. `clip-path`, `mask` or `filter` on the clipping ancestor make it a Backdrop Root, which stops the bleed. On a transparent ancestor, such as a scroll frame with a transparent background, content drawn inside it then shows through the blur unblurred (#14720).
- The error compounds. A progressive blur stacks several blurred layers. With five layers, the pixel in case 1 drops from 175 to 118.

## Proposed text

Against the text in #14868. Two definitions:

> The <dfn>backdrop sampling region</dfn> of an element E is the area, in 2D screen-space, that lies inside E's [=shaped border edge=] and inside every clip that applies to E's painting from E's ancestors, up to and including its [=Backdrop Root=]. These clips are: the clip an element applies to its overflowing content (from 'overflow' or paint containment), at its [=overflow clip edge=], following its [=shaped padding edge=] where 'border-radius', 'corner-shape' or 'border-shape' shape it, in the axes it clips; and the 'clip' property, except on the Backdrop Root itself, where it clips the Backdrop Root's output. Each shape is projected to 2D screen-space the same way the element's painted output is.
>
> The <dfn>backdrop mirror rectangle</dfn> of E is E's border box, intersected with each of those clips whose edges are parallel to E's border box edges once both are mapped into E's coordinate space. A clip's rounded or shaped corners are ignored here, and a clip in one axis bounds only that axis.

[Backdrop Root Image](https://drafts.csswg.org/filter-effects-2/#BackdropRoot), step 4:

> 4. Clip the final painted output to the [=backdrop sampling region=], with antialiasing.

The `blur()` edge sentence:

> If the filter functions list includes a blur() function, it is applied with edgeMode="mirror", with the edge defined by the transformed [=backdrop mirror rectangle=]. If the [=backdrop sampling region=] does not cover that rectangle, then for each blur() that comes before any drop-shadow() function or url() reference in the list, the result inside the region is the blur of its input divided by the blur of the region's coverage. The input is premultiplied color, the coverage is one value per pixel, and both blurs use the same mirror edge. Outside the region, and wherever the coverage blur is zero, the result is transparent black.
>
> Note: Pixels outside the region then contribute nothing, and pixels on its antialiased edge contribute in proportion to their coverage. Color filter functions keep transparent pixels transparent, so a later blur() sees the same region. Other filter functions see transparent pixels outside the region, as they see transparent pixels outside the border box today. Implementations need enough precision in the coverage blur that a thin region does not band.

Where the region covers the mirror rectangle, the division changes nothing, so a plain clip keeps today's mirror. A `blur()` after `drop-shadow()` or a `url()` filter keeps today's plain mirror, because those can move content outside the region.

If the group adopts only resolution 1, #14868's blur sentence stays, and "clipped" in it means intersected with the [=backdrop mirror rectangle=]. Step 4 then clips to E's [=shaped border edge=] intersected with that rectangle, and E's own curve is left as #14868 has it.

Two limits of this text:
- Clips above the Backdrop Root don't limit the region. The Backdrop Root Image is isolated from the Backdrop Root's ancestors ("No content that is a DOM ancestor of the Backdrop Root element should contribute to or affect the Backdrop Root Image"). If the Backdrop Root's own content overflows an ancestor's clip, the blur can still read it.
- An antialiased edge pixel already holds a mix of inside and outside color when the Backdrop Root Image is painted, and the clip then weights it by its coverage again. So the one-pixel edge still carries a trace of outside color: 252 instead of 255 at the case 1 pixel in the simulation. The tests below surround the card with a white ring to keep that edge white.

## Filling pixels outside a curve

![Five ways to extend the backdrop at a rounded corner](simulation/edge-treatments.png)

The sheet simulates one band, `blur(12px)`, over a textured card. The simulation reproduces Chromium's values for A (177 against 175 for one band, 117 against 118 for five), which checks its blur kernel and geometry. Chromium implements A. The other four are the simulation alone.

- A is the current behavior.
- B erases the pixels outside the clip and blurs what is left. The blur fades toward transparent near the curve, and step 7 composites it over the unblurred backdrop, so the dark lines show through sharp near the corner, as in #14720.
- C is the proposed text: coverage-weighted and renormalized, mirrored at the rectangle as today.
- D fills outside pixels by reflecting across the curve, then mirrors at the rectangle. It looks nearly the same as C. Defined exactly, it gets complicated where a reflected point lands outside the region again, in thin or non-convex regions such as `border-shape` or `corner-shape: scoop`.
- E repeats the nearest edge pixel. That is edgeMode="duplicate" along the curve, with the flicker fxtf-drafts#374 removed.

C is exact for any shape and needs only the region's coverage, which is why the text uses it.

## Compatibility

- Resolution 1 changes pixels within the blur radius of a straight clip edge that cuts the element. Today those show content from beyond the clip, which lies behind no visible part of the element.
- Resolution 2 changes pixels within the blur radius of a curved clip edge. For ancestor clips, the same holds. For the element's own curve, they show visible content beside the element, as described under Why.

I have no usage data on pages that depend on either.

## Implementation notes

For Chromium:
- Resolution 1 needs the ancestor's clip rectangle to reach the renderer's crop. The crop itself is the existing `SkImageFilters::Crop(rect, SkTileMode::kMirror)` ([L3294](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L3294)) with a smaller rectangle.
- Resolution 2 adds a coverage mask of the region, a single-channel blur of it, and a divide. When the blur's input is opaque, with no `opacity()` before it, the coverage can ride in the alpha channel, so one blur and an unpremultiply do both.
- The divisor needs precision. In case 1 it stays above 0.59 inside the region (simulated), but a thin region under a large blur drives it toward zero, below what an 8-bit channel holds. A 16-bit float buffer covers common cases. A very thin region under a very large blur may need more.
- The renderer already clips a quad to one rounded rectangle ([L1729](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L1729)). Intersecting nested or shaped clips into one coverage mask is new work, and the renderer's own comment notes that Skia path operations are "very expensive" ([L3259](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L3259)).
- The region moves every frame when a scroller sits between the element and its clip, so the mask and its blur are per-frame work. The reviewer of CL 7530257 objected to putting ancestor clips into `backdrop_filter_bounds`, which "serve[s] different purposes" from the clips. They also objected to "forcing viz to potentially do more clip intersection every vsync". Implementers are better placed to say where the region should come from.

Transforms: the region is in 2D screen-space, like the current step 4, and the mirror rectangle is transformed like the current edge. Chromium crops in the render pass's content space ([L3248](https://github.com/chromium/chromium/blob/c0a6c116ed811f124fe46872dd66c6684e708cee/components/viz/service/display/skia_renderer.cc#L3248)). The two agree for translations and scales, and can differ under rotation or perspective, which the current text already leaves open.

## Tests

Three draft reftests for resolution 2, in [tests/](tests/), share one reference: a white rounded card inside a 2px white ring, with black beyond. The ring keeps the antialiased edge pixels white, so a blur that reads only inside the clip leaves the card exactly white.

| Test | What it catches | Chromium 158 |
|---|---|---|
| `001`: a blurred band at the card's rounded corner | reading past the clip | fails, max difference 72 on 2848 pixels |
| `002`: adds a 1px black line near the corner, under the blur | B (100 off in the simulation) and a missing blur (255 off) | fails, 77 on 4202 pixels |
| `003`: the white fill and the line are painted by a sibling behind a transparent card | turning the clip into a Backdrop Root, which leaves the line sharp | fails, 77 on 4202 pixels |

In the simulation C, D and E all pass. C differs from the reference by at most 13.6 on about 2440 pixels in `002`, which sets its fuzz at `maxDifference=0-24;totalPixels=0-5000`. Adding `filter: blur(0px)` to the card in `003` makes Chromium fail it with the line fully sharp (255). `003` has the same geometry as `002` and uses the same fuzz. These tests check where the blur reads from, not the blur's exact shape. They don't separate C from D or E, and they would also pass if the line disappeared entirely.

Tests for case 2, and for resolution 1's straight clip edge (case 3), would follow the same pattern. Existing tests such as `backdrop-filter-nested-border-radius-clip.html` use `invert()`, which reads no neighboring pixels, so they check the output clip but not what a blur reads.

## Open questions

1. Should the Backdrop Root's own `clip-path` limit the region? `clip-path` can't appear between the element and its Backdrop Root, because it makes its element a Backdrop Root.
2. Should clips above the Backdrop Root count, despite the isolation note? See the limits above.
3. Should the element's own `clip-path` or `mask` limit the region? fxtf-drafts#368 applies them to the output only. Glass text clipped to letter shapes may want the blur to read around the letters.
4. Should the spec use D instead of C, if implementers prefer reflection?
