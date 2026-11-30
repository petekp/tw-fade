import { createHash } from 'node:crypto';

export const horizontalBands = `
  --tw-band-writing-mode:vertical-lr;
  --tw-band-leading-inset:0 auto var(--tw-band-bottom) var(--tw-band-left);
  --tw-band-trailing-inset:0 var(--tw-band-right) var(--tw-band-bottom) auto;
  --tw-band-leading-direction:right;
  --tw-band-trailing-direction:left;`;

export function compileBlur({ strength = 3, axis = 'y', selector = '.fade-blur-y', progressive = false } = {}) {
  const child = selector.split('>').at(-1).trim();
  const frame = `.fade-blur-frame:has(> ${child})`;
  const bands = '&::before,&::after,& > .fade-blur-layer::before,& > .fade-blur-layer::after,& > .fade-blur-scroll::before,& > .fade-blur-scroll::after';
  const timeline = axis === 'y' ? '--tw-fade-y' : '--tw-fade-inline';
  const horizontal = axis === 'x';
  const prefix = 'tw-bank-' + createHash('sha256').update(JSON.stringify({ strength, axis, progressive })).digest('hex').slice(0, 10);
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
    css,
    prefix,
    configuration: { strength, axis, selector, progressive },
  };
}
