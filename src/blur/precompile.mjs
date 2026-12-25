import {
  solveProgressiveSchedule,
  formatMaskStops,
  STAGGER_DELAYS,
  SMOOTHSTEP_EASING,
  bandPad,
  deadZone,
  fmt,
} from "./schedule.mjs";

export const horizontalBands = `
  --tw-band-writing-mode:vertical-lr;
  --tw-band-leading-inset:0 auto var(--tw-band-bottom) var(--tw-band-left);
  --tw-band-trailing-inset:0 var(--tw-band-right) var(--tw-band-bottom) auto;
  --tw-band-leading-direction:right;
  --tw-band-trailing-direction:left;
  --tw-band-leading-corner:calc(0px - var(--tw-band-left)) calc(100% + var(--tw-band-bottom));
  --tw-band-trailing-corner:calc(100% + var(--tw-band-right)) 0px;`;

const staggerRange = (delay, endInset) => {
  if (delay <= 0)
    return `.1px max(.1px,var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - ${endInset})) calc(100% - ${endInset})`;
  const d = `calc(var(--tw-band-travel)*${delay})`;
  return `calc(.1px + ${d}) max(calc(.1px + ${d}),var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - max(${endInset},${d}))) calc(100% - max(${endInset},${d}))`;
};
const ltrRange = (delay = 0) => staggerRange(delay, ".1px");
const rtlRange = (delay = 0) => staggerRange(delay, "1px");
const scrollRange = (range) =>
  `@supports (animation-timeline:scroll()){animation-range:${range}}`;

/** Rules for the five blur tiers: the frame's own bands, then its four layers. */
export function layerTierRules(strength, extraRules = () => "") {
  return solveProgressiveSchedule(strength, 5)
    .map((tier, index) => {
      const host =
        index === 0
          ? "&"
          : `& > .fade-blur-layer:nth-child(${index} of .fade-blur-layer)`;
      const bands = `${host}::before,${host}::after`;
      const stops = formatMaskStops(
        tier.stops,
        "var(--tw-band-reach)",
        "var(--tw-band-alpha)",
        1 / tier.extent,
      );
      return `${bands}{--tw-band-tier-sigma:${fmt(tier.sigma, 4)}px;--tw-band-pad:${bandPad(tier.sigma)};--tw-band-extent:${fmt(tier.extent, 5)};--tw-band-order:${1000 + index};--tw-band-tier-mask:linear-gradient(to var(--tw-band-direction),${stops})}${extraRules(bands, index)}`;
    })
    .join("\n");
}

// Both tiers sit on the frame's two pseudo-elements, so each one covers the
// whole frame and masks its leading and trailing edges together.
function frameTierRules(strength, horizontal) {
  const directions = horizontal ? ["right", "left"] : ["bottom", "top"];
  const edges = ["leading", "trailing"];
  const edgeVariables = edges
    .map(
      (edge) =>
        `--tw-band-${edge}-alpha:min(1,calc(var(--tw-band-${edge})*var(--tw-fade-onset,1)));--tw-band-${edge}-reach:calc(var(--tw-band-size)*(0.3 + 0.7*var(--tw-band-${edge})));`,
    )
    .join("");
  const tiers = solveProgressiveSchedule(strength, 2).map((tier, index) => {
    const band = index === 0 ? "&::before" : "&::after";
    const delay = STAGGER_DELAYS[2][index];
    const edgeMasks = edges
      .map(
        (edge, side) =>
          `linear-gradient(to ${directions[side]},${formatMaskStops(tier.stops, `var(--tw-band-${edge}-reach)`, `var(--tw-band-${edge}-alpha)`)})`,
      )
      .join(",");
    return `${band}{--tw-band-tier-sigma:${fmt(tier.sigma, 4)}px;--tw-band-order:${1000 + index};--tw-band-edge-masks:${edgeMasks};${scrollRange(ltrRange(delay))}}
${horizontal ? `&:dir(rtl){${band}{${scrollRange(rtlRange(delay))}}}` : ""}`;
  });
  const radius = "var(--fade-blur-corner-radius,0px)";
  const cornerMasks = ["0px 0px", "100% 0px", "0px 100%", "100% 100%"]
    .map(
      (corner) =>
        `radial-gradient(circle at ${corner},transparent calc(${radius}*.83),#000 calc(${radius}*1.44))`,
    )
    .join(",");
  const contentSize =
    "calc(100% - var(--tw-band-scrollbar)) calc(100% - var(--tw-band-bottom))";
  const contentPosition = "var(--tw-band-gutter-position,0% 0%)";
  return `&::before,&::after{${edgeVariables}inset:0;writing-mode:horizontal-tb;block-size:auto;width:auto;height:auto;border-radius:inherit;mask-image:var(--tw-band-edge-masks);mask-composite:add;mask-size:${contentSize};mask-position:${contentPosition}}
&:dir(rtl){&::before,&::after{--tw-band-gutter-position:100% 0%}}
${tiers.join("\n")}
&:has(> .fade-blur-surface:first-child){&::before,&::after{mask-image:${cornerMasks},var(--tw-band-edge-masks);mask-composite:intersect,intersect,intersect,intersect,add;mask-size:${"100% 100%,".repeat(4)}${contentSize},${contentSize};mask-position:${"0 0,".repeat(4)}${contentPosition},${contentPosition}}}`;
}

export function compileBlur({
  strength = 3,
  axis = "y",
  selector = ".fade-blur-y",
  progressive = false,
} = {}) {
  const child = selector.split(">").at(-1).trim();
  const frame = `.fade-blur-frame:has(> ${child})`;
  const bands =
    "&::before,&::after,& > .fade-blur-layer::before,& > .fade-blur-layer::after";
  const timeline = axis === "y" ? "--tw-fade-y" : "--tw-fade-inline";
  const horizontal = axis === "x";
  const completeLayers =
    ":has(> .fade-blur-layer:nth-child(4 of .fade-blur-layer):nth-last-child(1 of .fade-blur-layer))";
  const travel = `animation:tw-fade-travel-t auto ${SMOOTHSTEP_EASING} both,tw-fade-travel-b auto ${SMOOTHSTEP_EASING} both;animation-timeline:${timeline},${timeline};animation-range:${ltrRange()}`;

  if (strength === 0) {
    return {
      css: `${frame}{--tw-band-content:none;--tw-band-layer-display:none}`,
      configuration: { strength, axis, selector, progressive },
    };
  }

  const dzPx = deadZone(strength);
  const dzProps = horizontal
    ? `--tw-fade-deadzone-l:${dzPx};--tw-fade-deadzone-r:${dzPx}`
    : `--tw-fade-deadzone-t:${dzPx};--tw-fade-deadzone-b:${dzPx}`;
  const dzZeroProps = horizontal
    ? "--tw-fade-deadzone-l:0px!important;--tw-fade-deadzone-r:0px!important"
    : "--tw-fade-deadzone-t:0px!important;--tw-fade-deadzone-b:0px!important";

  const deadzoneCss = `
.fade-blur-frame:not(.fade-blur-mask) > ${child}:not(.fade-blur-none,.fade-blur-none-${axis}){${dzProps}}
@media (forced-colors:active),(prefers-reduced-transparency:reduce){.fade-blur-frame > ${child}{${dzZeroProps}}}`;

  const progressiveCss = progressive
    ? `
  &:not(${completeLayers}){
    ${frameTierRules(strength, horizontal)}
  }
  &${completeLayers}{
    --tw-band-layer-display:contents;
    ${layerTierRules(
      strength,
      (tierBands, index) =>
        `${tierBands}{${scrollRange(ltrRange(STAGGER_DELAYS[5][index]))}}` +
        (horizontal
          ? `&:dir(rtl){${tierBands}{${scrollRange(rtlRange(STAGGER_DELAYS[5][index]))}}}`
          : ""),
    )}
  }`
    : "";

  const css = `
${frame}{
  --tw-band-content:"";
  --tw-band-strength:${strength}px;
  --tw-band-size:min(20%,4.5rem);
  --tw-band-travel:var(--tw-fade-travel,var(--fade-travel-sm,32px));
  ${progressive ? "" : `--tw-band-pad:${bandPad(strength)};`}
  ${horizontal ? horizontalBands : ""}
  ${bands}{
    --tw-band-leading:var(--tw-fade-t);
    --tw-band-trailing:var(--tw-fade-b);
    @supports (animation-timeline:scroll()){${travel}}
  }
  ${horizontal ? `&:dir(rtl){${bands}{--tw-band-leading:var(--tw-fade-b);--tw-band-trailing:var(--tw-fade-t);animation-range:${rtlRange()}}}` : ""}
  ${progressiveCss}
  &:has(> :is(.fade-blur-always,.fade-blur-always-${axis})){${bands}{animation:none;--tw-band-leading:1;--tw-band-trailing:1}}
  &:has(> :is(.fade-blur-none,.fade-blur-none-${axis})){--tw-band-content:none;--tw-band-layer-display:none}
}${deadzoneCss}`;

  return {
    css: css + surfaceCorners({ child, axis, travel }),
    configuration: { strength, axis, selector, progressive },
  };
}

// Where the bands fade out near a see-through frame's corners, the scroller
// hides its content there too while it is scrolled away from that edge.
function surfaceCorners({ child, axis, travel }) {
  const radius = "var(--fade-blur-corner-radius,0px)";
  const corner = (at, amount) =>
    `radial-gradient(circle at ${at},rgb(0 0 0/max(0,1 - var(${amount}))) calc(${radius}*1.39),#000 calc(${radius}*1.78))`;
  const [nearA, nearB, farA, farB] =
    axis === "x"
      ? ["left top", "left bottom", "right top", "right bottom"]
      : ["left top", "right top", "left bottom", "right bottom"];
  const scroller = `.fade-blur-frame > .fade-blur-surface:first-child + ${child}:not(.fade-blur-none,.fade-blur-none-${axis})`;
  return `
@layer base{
  @supports (animation-timeline:scroll()) and (timeline-scope:--tw-fade-y) and (backdrop-filter:blur(1px)) and selector(:nth-child(1 of .fade-blur-layer)){
    :where(${scroller}){
      --tw-corner-near:var(--tw-fade-t);
      --tw-corner-far:var(--tw-fade-b);
      ${travel};
      mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000),${corner(nearA, "--tw-corner-near")},${corner(nearB, "--tw-corner-near")},${corner(farA, "--tw-corner-far")},${corner(farB, "--tw-corner-far")};
      mask-composite:add,add,intersect,intersect,intersect,intersect;
      mask-repeat:no-repeat;
      mask-origin:padding-box,padding-box,border-box,border-box,border-box,border-box;
      mask-size:100% var(--tw-fade-scrollbar-block,0px),var(--tw-fade-scrollbar,0px) 100%,100% 100%,100% 100%,100% 100%,100% 100%;
      mask-position:0% 100%,100% 0%,0 0,0 0,0 0,0 0;
    }
    :where(${scroller}:dir(rtl)){${axis === "x" ? `--tw-corner-near:var(--tw-fade-b);--tw-corner-far:var(--tw-fade-t);animation-range:${rtlRange()};` : ""}mask-position:0% 100%,0% 0%,0 0,0 0,0 0,0 0}
    :where(${scroller}:is(.fade-blur-always,.fade-blur-always-${axis})){animation:none;--tw-corner-near:1;--tw-corner-far:1}
    @media (forced-colors:active),(prefers-reduced-transparency:reduce){
      :where(${scroller}){mask-image:none;animation:none}
    }
  }
}`;
}
