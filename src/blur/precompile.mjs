import {
  solveProgressiveSchedule,
  formatMaskStops,
  STAGGER_DELAYS,
  SMOOTHSTEP_EASING,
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

const staggerRangeLtr = (delay) => {
  if (delay <= 0)
    return ".1px max(.1px,var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - .1px)) calc(100% - .1px)";
  const d = `calc(var(--tw-band-travel)*${delay})`;
  return `calc(.1px + ${d}) max(calc(.1px + ${d}),var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - max(.1px,${d}))) calc(100% - max(.1px,${d}))`;
};
const staggerRangeRtl = (delay) => {
  if (delay <= 0)
    return ".1px max(.1px,var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - 1px)) calc(100% - 1px)";
  const d = `calc(var(--tw-band-travel)*${delay})`;
  return `calc(.1px + ${d}) max(calc(.1px + ${d}),var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - max(1px,${d}))) calc(100% - max(1px,${d}))`;
};

function emitStripTierRules(tier, delay, horizontal, alphaExpr) {
  const leadDir = horizontal ? "right" : "bottom";
  const trailDir = horizontal ? "left" : "top";
  const sigma = fmt(tier.sigma, 4);
  const pad = fmt(2 * tier.sigma, 2);
  const extent = fmt(tier.extent, 5);
  const bandExpr = "calc(var(--tw-band-span)*(0.3 + 0.7*var(--tw-band-amount)))";
  const stopScale = tier.extent > 0 ? 1 / tier.extent : 1;
  const leadStops = formatMaskStops(tier.stops, bandExpr, alphaExpr, stopScale);
  const trailStops = formatMaskStops(tier.stops, bandExpr, alphaExpr, stopScale);
  const rangeLtr = staggerRangeLtr(delay);
  const rangeRtl = staggerRangeRtl(delay);
  const order = 1000 + tier.k - 1;
  const sel =
    tier.k === 1
      ? "&::before,&::after"
      : `& > .fade-blur-layer:nth-child(${tier.k - 1} of .fade-blur-layer)::before,& > .fade-blur-layer:nth-child(${tier.k - 1} of .fade-blur-layer)::after`;
  const leadSel =
    tier.k === 1
      ? "&::before"
      : `& > .fade-blur-layer:nth-child(${tier.k - 1} of .fade-blur-layer)::before`;
  const trailSel =
    tier.k === 1
      ? "&::after"
      : `& > .fade-blur-layer:nth-child(${tier.k - 1} of .fade-blur-layer)::after`;
  return `${sel}{--tw-band-tier-sigma:${sigma}px;--tw-band-pad:${pad}px;--tw-band-extent:${extent};--tw-band-order:${order};@supports (animation-timeline:scroll()){animation-range:${rangeLtr}}}
${horizontal ? `&:dir(rtl){${sel}{@supports (animation-timeline:scroll()){animation-range:${rangeRtl}}}}` : ""}
${leadSel}{--tw-band-tier-mask:linear-gradient(to ${leadDir},${leadStops})}
${trailSel}{--tw-band-tier-mask:linear-gradient(to ${trailDir},${trailStops})}`;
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
  const ltrRange = staggerRangeLtr(0);
  const rtlRange = staggerRangeRtl(0);
  const travel = `animation:tw-fade-travel-t auto ${SMOOTHSTEP_EASING} both,tw-fade-travel-b auto ${SMOOTHSTEP_EASING} both;animation-timeline:${timeline},${timeline};animation-range:${ltrRange}`;

  if (strength === 0) {
    return {
      css: `${frame}{--tw-band-content:none;--tw-band-layer-display:none}`,
      configuration: { strength, axis, selector, progressive },
    };
  }

  const dzPx = `${fmt(1.2 * strength, 2)}px`;
  const dzProps = horizontal
    ? `--tw-fade-deadzone-l:${dzPx};--tw-fade-deadzone-r:${dzPx}`
    : `--tw-fade-deadzone-t:${dzPx};--tw-fade-deadzone-b:${dzPx}`;
  const dzZeroProps = horizontal
    ? "--tw-fade-deadzone-l:0px;--tw-fade-deadzone-r:0px"
    : "--tw-fade-deadzone-t:0px;--tw-fade-deadzone-b:0px";

  const deadzoneCss = `
.fade-blur-frame:not(.fade-blur-mask) > ${child}:not(.fade-blur-none,.fade-blur-none-${axis}){${dzProps}}
@media (forced-colors:active),(prefers-reduced-transparency:reduce){.fade-blur-frame > ${child}{${dzZeroProps}}}`;

  const alphaExpr = "min(1,calc(var(--tw-band-amount)*var(--tw-fade-onset,1)))";
  const leadDir = horizontal ? "right" : "bottom";
  const trailDir = horizontal ? "left" : "top";
  const leadAmt = "min(1,calc(var(--tw-band-leading)*var(--tw-fade-onset,1)))";
  const trailAmt = "min(1,calc(var(--tw-band-trailing)*var(--tw-fade-onset,1)))";

  let progressiveCss = "";
  let basePadCss = `--tw-band-pad:${fmt(2 * strength, 2)}px;`;

  if (progressive) {
    const t2 = solveProgressiveSchedule(strength, 2);
    const t5 = solveProgressiveSchedule(strength, 5);
    const d2 = STAGGER_DELAYS[2];
    const d5 = STAGGER_DELAYS[5];

    const a1Tiers = [
      { pseudo: "&::before", tier: t2[0], delay: d2[0], order: 1000 },
      { pseudo: "&::after", tier: t2[1], delay: d2[1], order: 1001 },
    ];
    const leadBand = "calc(var(--tw-band-size)*(0.3 + 0.7*var(--tw-band-leading)))";
    const trailBand = "calc(var(--tw-band-size)*(0.3 + 0.7*var(--tw-band-trailing)))";
    const a1Rules = a1Tiers
      .map(({ pseudo, tier, delay, order }) => {
        const sLead = formatMaskStops(tier.stops, leadBand, leadAmt);
        const sTrail = formatMaskStops(tier.stops, trailBand, trailAmt);
        const rLtr = staggerRangeLtr(delay);
        const rRtl = staggerRangeRtl(delay);
        return `${pseudo}{inset:0;writing-mode:horizontal-tb;block-size:auto;width:auto;height:auto;border-radius:inherit;--tw-band-tier-sigma:${fmt(tier.sigma, 4)}px;--tw-band-pad:0px;--tw-band-order:${order};--tw-band-corner-masks:;mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000),linear-gradient(to ${leadDir},${sLead}),linear-gradient(to ${trailDir},${sTrail});mask-composite:intersect,intersect,add;mask-size:calc(100% - var(--tw-band-scrollbar)) 100%,100% calc(100% - var(--tw-band-bottom)),100% 100%,100% 100%;mask-position:var(--tw-band-a1-gpos,100% 0%),0% 0%,0 0,0 0;@supports (animation-timeline:scroll()){animation-range:${rLtr}}}
${horizontal ? `&:dir(rtl){${pseudo}{--tw-band-a1-gpos:0% 0%;@supports (animation-timeline:scroll()){animation-range:${rRtl}}}}` : ""}`;
      })
      .join("\n");

    const a1Glass = `&:has(> .fade-blur-surface:first-child){&::before{mask-image:radial-gradient(circle at 0px 0px,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),radial-gradient(circle at 100% 0px,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),radial-gradient(circle at 0px 100%,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),radial-gradient(circle at 100% 100%,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),linear-gradient(#000,#000),linear-gradient(#000,#000),linear-gradient(to ${leadDir},${formatMaskStops(t2[0].stops, leadBand, leadAmt)}),linear-gradient(to ${trailDir},${formatMaskStops(t2[0].stops, trailBand, trailAmt)});mask-composite:intersect,intersect,intersect,intersect,intersect,intersect,add}}`;

    const a1GlassT2 = `&:has(> .fade-blur-surface:first-child){&::after{mask-image:radial-gradient(circle at 0px 0px,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),radial-gradient(circle at 100% 0px,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),radial-gradient(circle at 0px 100%,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),radial-gradient(circle at 100% 100%,transparent calc(var(--fade-blur-corner-radius,0px)*.83),#000 calc(var(--fade-blur-corner-radius,0px)*1.44)),linear-gradient(#000,#000),linear-gradient(#000,#000),linear-gradient(to ${leadDir},${formatMaskStops(t2[1].stops, leadBand, leadAmt)}),linear-gradient(to ${trailDir},${formatMaskStops(t2[1].stops, trailBand, trailAmt)});mask-composite:intersect,intersect,intersect,intersect,intersect,intersect,add}}`;

    const fiveLayerRules = t5
      .map((tier, i) => emitStripTierRules(tier, d5[i], horizontal, alphaExpr))
      .join("\n");

    basePadCss = "";
    progressiveCss = `
  &:not(${completeLayers}){
    ${a1Rules}
    ${a1Glass}
    ${a1GlassT2}
  }
  &${completeLayers}{
    --tw-band-layer-display:contents;
    ${fiveLayerRules}
  }`;
  }

  const css = `
${frame}{
  --tw-band-content:"";
  --tw-band-strength:${strength}px;
  --tw-band-size:min(20%,4.5rem);
  --tw-band-travel:var(--tw-fade-travel,var(--fade-travel-sm,32px));
  ${basePadCss}
  ${horizontal ? horizontalBands : ""}
  ${bands}{
    --tw-band-leading:var(--tw-fade-t);
    --tw-band-trailing:var(--tw-fade-b);
    @supports (animation-timeline:scroll()){${travel}}
  }
  ${horizontal ? `&:dir(rtl){${bands}{--tw-band-leading:var(--tw-fade-b);--tw-band-trailing:var(--tw-fade-t);animation-range:${rtlRange}}}` : ""}
  ${progressiveCss}
  &:has(> :is(.fade-blur-always,.fade-blur-always-${axis})){${bands}{animation:none;--tw-band-leading:1;--tw-band-trailing:1}}
  &:has(> :is(.fade-blur-none,.fade-blur-none-${axis})){--tw-band-content:none;--tw-band-layer-display:none}
}${deadzoneCss}`;

  return {
    css:
      css +
      surfaceCorners({
        child,
        axis,
        travel,
        rtlRange,
        frameSelector: ".fade-blur-frame",
      }),
    configuration: { strength, axis, selector, progressive },
  };
}

// Where the bands fade out near a see-through frame's corners, the scroller
// hides its content there too while it is scrolled away from that edge.
// Because Option A1 puts both 2-layer progressive tiers on the frame itself,
// this now applies uniformly across standard, 2-layer, and 5-layer frames.
function surfaceCorners({ child, axis, travel, rtlRange, frameSelector }) {
  const radius = "var(--fade-blur-corner-radius,0px)";
  const corner = (at, amount) =>
    `radial-gradient(circle at ${at},rgb(0 0 0/max(0,1 - var(${amount}))) calc(${radius}*1.39),#000 calc(${radius}*1.78))`;
  const [nearA, nearB, farA, farB] =
    axis === "x"
      ? ["left top", "left bottom", "right top", "right bottom"]
      : ["left top", "right top", "left bottom", "right bottom"];
  const scroller = `${frameSelector} > .fade-blur-surface:first-child + ${child}:not(.fade-blur-none,.fade-blur-none-${axis})`;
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
    :where(${scroller}:dir(rtl)){${axis === "x" ? `--tw-corner-near:var(--tw-fade-b);--tw-corner-far:var(--tw-fade-t);animation-range:${rtlRange};` : ""}mask-position:0% 100%,0% 0%,0 0,0 0,0 0,0 0}
    :where(${scroller}:is(.fade-blur-always,.fade-blur-always-${axis})){animation:none;--tw-corner-near:1;--tw-corner-far:1}
    @media (forced-colors:active),(prefers-reduced-transparency:reduce){
      :where(${scroller}){mask-image:none;animation:none}
    }
  }
}`;
}
