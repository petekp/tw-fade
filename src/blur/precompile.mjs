export const horizontalBands = `
  --tw-band-writing-mode:vertical-lr;
  --tw-band-leading-inset:0 auto var(--tw-band-bottom) var(--tw-band-left);
  --tw-band-trailing-inset:0 var(--tw-band-right) var(--tw-band-bottom) auto;
  --tw-band-leading-direction:right;
  --tw-band-trailing-direction:left;
  --tw-band-leading-corner:calc(0px - var(--tw-band-left)) calc(100% + var(--tw-band-bottom));
  --tw-band-trailing-corner:calc(100% + var(--tw-band-right)) 0px;`;

export function compileBlur({ strength = 3, axis = 'y', selector = '.fade-blur-y', progressive = false } = {}) {
  const child = selector.split('>').at(-1).trim();
  const frame = `.fade-blur-frame:has(> ${child})`;
  const bands = '&::before,&::after,& > .fade-blur-layer::before,& > .fade-blur-layer::after,& > .fade-blur-scroll::before,& > .fade-blur-scroll::after';
  const timeline = axis === 'y' ? '--tw-fade-y' : '--tw-fade-inline';
  const horizontal = axis === 'x';
  const completeLayers = ':has(> .fade-blur-layer:nth-child(4 of .fade-blur-layer):nth-last-child(1 of .fade-blur-layer))';
  const ltrRange = '.1px max(.1px,var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - .1px)) calc(100% - .1px)';
  const rtlRange = '.1px max(.1px,var(--tw-band-travel)),min(calc(100% - var(--tw-band-travel)),calc(100% - 1px)) calc(100% - 1px)';
  const css = strength === 0
    ? `${frame}{--tw-band-content:none;--tw-band-inner:none;--tw-band-layer-display:none}`
    : `
${frame}{
  --tw-band-content:"";
  --tw-band-strength:${strength}px;
  --tw-band-size:20%;
  --tw-band-travel:var(--tw-fade-travel,var(--fade-travel-sm,32px));
  ${horizontal ? horizontalBands : ''}
  ${progressive ? '--tw-band-inner:"";--tw-band-factor:.89;--tw-band-solid:0;--tw-band-extent:.55;--tw-band-layer-display:contents;' : ''}
  ${bands}{
    --tw-band-leading:var(--tw-fade-t);
    --tw-band-trailing:var(--tw-fade-b);
    @supports (animation-timeline:scroll()){
      animation:tw-fade-travel-t auto linear both,tw-fade-travel-b auto linear both;
      animation-timeline:${timeline},${timeline};
      animation-range:${ltrRange};
    }
  }
  ${horizontal ? `&:dir(rtl){${bands}{--tw-band-leading:var(--tw-fade-b);--tw-band-trailing:var(--tw-fade-t);animation-range:${rtlRange}}}` : ''}
  &:has(> :is(.fade-blur-always,.fade-blur-always-${axis})){${bands}{animation:none;--tw-band-leading:1;--tw-band-trailing:1}}
  &:has(> :is(.fade-blur-none,.fade-blur-none-${axis})){--tw-band-content:none;--tw-band-inner:none;--tw-band-layer-display:none}
  ${progressive ? `&${completeLayers}{--tw-band-factor:.3;--tw-band-solid:.8;--tw-band-extent:1;--tw-band-inner:none}` : ''}
}`;
  return {
    css: strength === 0 ? css : css + surfaceCorners({ child, axis, timeline, ltrRange, rtlRange, frameSelector: progressive ? `.fade-blur-frame${completeLayers}` : '.fade-blur-frame' }),
    configuration: { strength, axis, selector, progressive },
  };
}

// Where the bands fade out near a see-through frame's corners, the scroller
// hides its content there too while it is scrolled away from that edge. It sits
// in the base layer at zero specificity so any fade-* mask replaces it.
// 2-layer progressive frames skip it: their inner bands are the scroller's own
// pseudo-elements, and a mask on the scroller stops them blurring.
function surfaceCorners({ child, axis, timeline, ltrRange, rtlRange, frameSelector }) {
  const radius = 'var(--fade-blur-corner-radius,0px)';
  const corner = (at, amount) =>
    `radial-gradient(circle at ${at},rgb(0 0 0/max(0,1 - var(${amount}) * 8)) calc(${radius} * 1.39),#000 calc(${radius} * 1.78))`;
  const [nearA, nearB, farA, farB] = axis === 'x'
    ? ['left top', 'left bottom', 'right top', 'right bottom']
    : ['left top', 'right top', 'left bottom', 'right bottom'];
  const scroller = `${frameSelector}:has(> .fade-blur-surface:first-child) > ${child}:not(.fade-blur-none,.fade-blur-none-${axis})`;
  return `
@layer base{
  @supports (animation-timeline:scroll()) and (timeline-scope:--tw-fade-y) and (backdrop-filter:blur(1px)) and selector(:nth-child(1 of .fade-blur-layer)){
    :where(${scroller}){
      --tw-corner-near:var(--tw-fade-t);
      --tw-corner-far:var(--tw-fade-b);
      animation:tw-fade-travel-t auto linear both,tw-fade-travel-b auto linear both;
      animation-timeline:${timeline},${timeline};
      animation-range:${ltrRange};
      mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000),${corner(nearA, '--tw-corner-near')},${corner(nearB, '--tw-corner-near')},${corner(farA, '--tw-corner-far')},${corner(farB, '--tw-corner-far')};
      mask-composite:add,add,intersect,intersect,intersect,intersect;
      mask-repeat:no-repeat;
      mask-origin:padding-box,padding-box,border-box,border-box,border-box,border-box;
      mask-size:100% var(--tw-fade-scrollbar-block,0px),var(--tw-fade-scrollbar,0px) 100%,100% 100%,100% 100%,100% 100%,100% 100%;
      mask-position:0% 100%,100% 0%,0 0,0 0,0 0,0 0;
    }
    :where(${scroller}:dir(rtl)){${axis === 'x' ? `--tw-corner-near:var(--tw-fade-b);--tw-corner-far:var(--tw-fade-t);animation-range:${rtlRange};` : ''}mask-position:0% 100%,0% 0%,0 0,0 0,0 0,0 0}
    :where(${scroller}:is(.fade-blur-always,.fade-blur-always-${axis})){animation:none;--tw-corner-near:1;--tw-corner-far:1}
    @media (forced-colors:active),(prefers-reduced-transparency:reduce){
      :where(${scroller}){mask-image:none;animation:none}
    }
  }
}`;
}
