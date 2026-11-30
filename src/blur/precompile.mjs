import { parseFragment, serializeOuter } from 'parse5';
import { renderBlurFrame, renderSamplingStyles, samplingShadow } from './renderer.mjs';
import { createHash } from 'node:crypto';
import { compactDefinitions } from './compact.mjs';

const walk = node => [node, ...(node.childNodes ?? []).flatMap(walk)];
export function compileBlur({ strength = 6, stops = 8, steps = 8, axis = 'y', selector = '.fade-blur-y', viewportSelector = selector, progressive = true } = {}) {
  const prefix = 'tw-bank-' + createHash('sha256').update(JSON.stringify({ strength, stops, steps, axis, progressive })).digest('hex').slice(0, 10);
  const template = renderBlurFrame({ radius: strength, band: .2, progressive, stops, easing: 'smoothstep', axis });
  const count = progressive ? stops : 1;
  const knots = count * 16;
  const compactTables = Array.from({ length: count }, (_, levelIndex) => {
    const level = levelIndex + 1;
    return Array.from({ length: knots + 1 }, (__, knotIndex) => {
      const fraction = Math.max(0, Math.min(1, (knotIndex / knots) * count - level + 1));
      return Number((fraction * fraction * (3 - 2 * fraction)).toFixed(4));
    }).join(' ');
  });
  const bank = { geometry: [], native: [] };
  const declarations = { geometry: [], native: [] };
  const rtlDeclarations = { geometry: [], native: [] };
  const states = Array.from({ length: steps + 1 }, (_, index) => [index / steps, 1]).concat(Array.from({ length: steps }, (_, index) => [1, 1 - (index + 1) / steps]));
  for (const [index, [leading, trailing]] of states.entries()) {
    const mirror = steps * 2 - index;
    const filters = walk(parseFragment(template)).filter(node => node.tagName === 'filter');
    for (const filter of filters) {
      const originalId = filter.attrs.find(attribute => attribute.name === 'id').value;
      const mode = originalId.endsWith('-native') ? 'native' : 'geometry';
      const suffix = `-${mode}`;
      const id = `${prefix}-${index}${suffix}`;
      filter.attrs.find(attribute => attribute.name === 'id').value = id;
      const activation = axis === 'y' ? {leading,trailing} : {horizontalLeading:leading,horizontalTrailing:trailing};
      const selectedEdges = new Set();
      for (const node of walk(filter)) {
        const result = node.attrs?.find(attribute => attribute.name === 'result')?.value;
        const isActivation = node.tagName === 'feFlood' && Object.hasOwn(activation, result);
        if (!isActivation) continue;
        node.attrs = node.attrs.filter(attribute => attribute.name !== 'style');
        node.attrs.push({ name: 'flood-opacity', value: String(activation[result]) });
        selectedEdges.add(result);
      }
      if (selectedEdges.size !== Object.keys(activation).length) {
        throw new Error('The renderer does not expose all four blur activation fields');
      }
      const tableFunctions = walk(filter).filter(
        node => node.tagName === 'feFuncA' && node.attrs?.some(attribute => attribute.name === 'type' && attribute.value === 'table'),
      );
      if (tableFunctions.length !== count) {
        throw new Error('Unexpected coverage transfer table count');
      }
      for (const [levelIndex, fn] of tableFunctions.entries()) {
        fn.attrs.find(attribute => attribute.name === 'tableValues').value = compactTables[levelIndex];
      }
      bank[mode].push(serializeOuter(filter));
      declarations[mode].push(`--${prefix}-${index}:url("#${id}");`);
      rtlDeclarations[mode].push(`--${prefix}-${index}:url("#${prefix}-${mirror}${suffix}");`);
    }
  }
  const reference = index => strength === 0 ? 'none' : `var(--${prefix}-${index})`;
  const entering = `0%{--${prefix}-current:${reference(0)}}` + Array.from({ length: steps }, (_, index) => `${100 * (index + .5) / steps}%{--${prefix}-current:${reference(index + 1)}}`).join('') + `100%{--${prefix}-current:${reference(steps)}}`;
  const exiting = `0%{--${prefix}-current:${reference(steps)}}` + Array.from({ length: steps }, (_, index) => `${100 * (index + .5) / steps}%{--${prefix}-current:${reference(steps + index + 1)}}`).join('') + `100%{--${prefix}-current:${reference(steps * 2)}}`;
  const direction = axis === 'y' ? 'block' : 'inline';
  const flags = ['leading-allowed','trailing-allowed','first-below','last-above','pseudo-leading','pseudo-trailing'];
  const readiness = ['pseudo-start-unready','pseudo-end-unready'];
  const gate = [...readiness, ...flags].reduceRight((value, name) => value ? `var(--${prefix}-${name},${value})` : `var(--${prefix}-${name})`, '');
  const gateFrames = (name, property, entering, ready) => {
    const readinessRule = ready ? `--${prefix}-${ready}:initial;` : '';
    return entering
      ? `@keyframes ${prefix}-${name}{0%,.001%{--${prefix}-${property}:initial;${readinessRule}}.002%,100%{--${prefix}-${property}: ;${readinessRule}}}`
      : `@keyframes ${prefix}-${name}{0%,99.998%{--${prefix}-${property}: ;${readinessRule}}99.999%,100%{--${prefix}-${property}:initial;${readinessRule}}}`;
  };
  const sampling = strength === 0 ? 'none' : `var(--${prefix}-sampling-shadow,none)`;
  const activeSelector = `:where(:root:has(#${prefix}-ready)) ${selector}`;
  const animationRanges = [
    'var(--tw-fade-animation-range-t,normal)',
    'var(--tw-fade-animation-range-b,normal)',
    'var(--tw-fade-animation-range-l,normal)',
    'var(--tw-fade-animation-range-r,normal)',
    '0.1px 100%',
    '0px min(50%,var(--tw-blur-onset-distance,8px))',
    'max(50%,calc(100% - var(--tw-blur-onset-distance,8px))) 100%',
    'exit-crossing 0px exit-crossing var(--tw-blur-onset-distance,8px)',
    'entry-crossing calc(100% - var(--tw-blur-onset-distance,8px)) entry-crossing 100%',
    'entry-crossing calc(100% - var(--tw-blur-onset-distance,8px)) entry-crossing 100%',
    'exit-crossing 0px exit-crossing var(--tw-blur-onset-distance,8px)',
    'exit-crossing 0px exit-crossing var(--tw-blur-onset-distance,8px)',
    'entry-crossing calc(100% - var(--tw-blur-onset-distance,8px)) entry-crossing 100%',
  ];
  const rtlAnimationRanges = animationRanges.with(
    6,
    'max(50%,calc(100% - var(--tw-blur-onset-distance,8px) - 1px)) max(50%,calc(100% - 1px))',
  );
  const childMatch = selector.match(/^(.+?)\s*>\s*(.+)$/);
  let safariOverlayCss = '';
  if (childMatch && strength > 0) {
    const [, parent, child] = childMatch;
    const frameSel = `${parent}:has(> ${child})`;
    const maskBg = axis === 'y'
      ? `linear-gradient(to bottom,rgb(0 0 0 / var(--tw-blur-ov-a-t)) 0 calc(var(--tw-blur-ov-s-t) * 0.5),transparent var(--tw-blur-ov-s-t)),linear-gradient(to top,rgb(0 0 0 / var(--tw-blur-ov-a-b)) 0 calc(var(--tw-blur-ov-s-b) * 0.5),transparent var(--tw-blur-ov-s-b))`
      : `linear-gradient(to right,rgb(0 0 0 / var(--tw-blur-ov-a-l)) 0 calc(var(--tw-blur-ov-s-l) * 0.5),transparent var(--tw-blur-ov-s-l)),linear-gradient(to left,rgb(0 0 0 / var(--tw-blur-ov-a-r)) 0 calc(var(--tw-blur-ov-s-r) * 0.5),transparent var(--tw-blur-ov-s-r))`;
    const maskVars = axis === 'y'
      ? `--tw-blur-ov-a-t:min(1,calc(var(--tw-fade-t,0) * 8));--tw-blur-ov-a-b:min(1,calc(var(--tw-fade-b,0) * 8));--tw-blur-ov-s-t:calc(20% * var(--tw-fade-t,0));--tw-blur-ov-s-b:calc(20% * var(--tw-fade-b,0));`
      : `--tw-blur-ov-a-l:min(1,calc(var(--tw-fade-l,0) * 8));--tw-blur-ov-a-r:min(1,calc(var(--tw-fade-r,0) * 8));--tw-blur-ov-s-l:calc(20% * var(--tw-fade-l,0));--tw-blur-ov-s-r:calc(20% * var(--tw-fade-r,0));`;
    const timeline = axis === 'y' ? '--tw-fade-y' : '--tw-fade-inline';
    const animNames = axis === 'y' ? 'tw-fade-travel-t,tw-fade-travel-b' : 'tw-fade-travel-l,tw-fade-travel-r';
    const ltrRange = '0.1px max(0.1px,var(--tw-blur-ov-travel)),min(calc(100% - var(--tw-blur-ov-travel)),calc(100% - 0.1px)) calc(100% - 0.1px)';
    const rtlRange = '0.1px max(0.1px,var(--tw-blur-ov-travel)),min(calc(100% - var(--tw-blur-ov-travel)),calc(100% - 1px)) calc(100% - 1px)';
    const rtlRule = axis === 'x'
      ? `${frameSel}:dir(rtl)::after{animation-name:tw-fade-travel-r-leading,tw-fade-travel-l-trailing;animation-range:${rtlRange}}`
      : '';
    safariOverlayCss = `@supports (not ((-moz-appearance:none) or (-webkit-app-region:drag) or (app-region:drag))) and (anchor-name:--tw-fade-blur) and (position-anchor:--tw-fade-blur) and (anchor-scope:--tw-fade-blur) and (backdrop-filter:blur(1px)) and (animation-timeline:scroll()) and (timeline-scope:--tw-fade-y){
${frameSel}{anchor-scope:--tw-fade-blur}
${frameSel}::after{content:"";position:absolute;position-anchor:--tw-fade-blur;top:anchor(top,0px);left:anchor(left,0px);width:anchor-size(width,0px);height:anchor-size(height,0px);box-sizing:border-box;margin:0;padding:0;border:0;border-radius:var(--fade-blur-corner-radius,0px);background:transparent;pointer-events:none;z-index:1000;backdrop-filter:blur(${strength}px);-webkit-backdrop-filter:blur(${strength}px);--tw-blur-ov-travel:var(--tw-fade-travel,var(--fade-travel-sm,calc(var(--spacing,0.25rem) * 8)));${maskVars}mask-image:${maskBg};mask-composite:add;mask-mode:alpha;mask-repeat:no-repeat;animation-name:${animNames};animation-duration:auto;animation-timing-function:linear;animation-fill-mode:both;animation-timeline:${timeline},${timeline};animation-range:${ltrRange}}
${rtlRule}
${parent}:has(> ${child}:is(.fade-blur-always,.fade-blur-always-${axis}))::after{animation-name:none;--tw-fade-t:1;--tw-fade-b:1;--tw-fade-l:1;--tw-fade-r:1}
${parent}:has(> ${child}:is(.fade-blur-none,.fade-blur-none-${axis}))::after{content:none;display:none}
@media(prefers-reduced-transparency:reduce),(forced-colors:active){${frameSel}::after{content:none!important;display:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}}
}`;
  }
  let css = `${renderSamplingStyles(viewportSelector, activeSelector)}
@property --${prefix}-current{syntax:"*";inherits:false;initial-value:none}
@property --${prefix}-current-shadow{syntax:"*";inherits:false;initial-value:none}
@property --${prefix}-available{syntax:"*";inherits:false}
@property --${prefix}-leading-allowed{syntax:"*";inherits:false}
@property --${prefix}-trailing-allowed{syntax:"*";inherits:false}
${[...flags.slice(2), ...readiness].map(name => `@property --${prefix}-${name}{syntax:"*";inherits:false}`).join('\n')}
.tw-fade-filter-bank{position:absolute;width:0;height:0;overflow:hidden;pointer-events:none}
@keyframes ${prefix}-base{from,to{--${prefix}-current:${reference(steps)};--${prefix}-current-shadow:${sampling}}}
@keyframes ${prefix}-enter{${entering}}
@keyframes ${prefix}-exit{${exiting}}
@keyframes ${prefix}-leading-gate{0%,.001%{--${prefix}-leading-allowed:initial}.002%,100%{--${prefix}-leading-allowed: }}
@keyframes ${prefix}-trailing-gate{0%,99.998%{--${prefix}-trailing-allowed: }99.999%,100%{--${prefix}-trailing-allowed:initial}}
${gateFrames('first-below-gate','first-below',false)}
${gateFrames('last-above-gate','last-above',true)}
${gateFrames('pseudo-leading-gate','pseudo-leading',true,'pseudo-start-unready')}
${gateFrames('pseudo-trailing-gate','pseudo-trailing',false,'pseudo-end-unready')}
@supports (-moz-appearance:none) or (-webkit-app-region:drag) or (app-region:drag) {
${selector}{--${prefix}-sampling-shadow:none;filter:${reference(steps)}}
${activeSelector}{--${prefix}-available: ;--${prefix}-shadow:${sampling}}
@supports(-moz-appearance:none){${selector}{--${prefix}-sampling-shadow:${samplingShadow};${declarations.geometry.join('')}}${axis === 'x' ? `${selector}:dir(rtl){${rtlDeclarations.geometry.join('')}}` : ''}}
@supports(-webkit-app-region:drag) or (app-region:drag){${selector}{--${prefix}-sampling-shadow:${samplingShadow};${declarations.native.join('')}}${axis === 'x' ? `${selector}:dir(rtl){${rtlDeclarations.native.join('')}}` : ''}}
@supports (animation-timeline:scroll(self ${direction})) and (animation-range:0px min(50%,8px)) {
${selector}{--${prefix}-current:none;${flags.map(name => `--${prefix}-${name}:initial;`).join('')}${readiness.map(name => `--${prefix}-${name}: ;`).join('')}filter:${gate} var(--${prefix}-current);box-shadow:${gate} var(--${prefix}-available) var(--${prefix}-current-shadow,none);timeline-scope:--${prefix}-start,--${prefix}-end,--${prefix}-pseudo-start,--${prefix}-pseudo-end;
animation-name:var(--tw-fade-animation-t,none),var(--tw-fade-animation-b,none),var(--tw-fade-animation-l,none),var(--tw-fade-animation-r,none),${prefix}-base,${prefix}-enter,${prefix}-exit,${prefix}-leading-gate,${prefix}-trailing-gate,${prefix}-first-below-gate,${prefix}-last-above-gate,${prefix}-pseudo-leading-gate,${prefix}-pseudo-trailing-gate;
animation-duration:auto;
animation-timing-function:linear,linear,linear,linear,steps(1,end),steps(1,end),steps(1,end),steps(1,end),steps(1,end),steps(1,end),steps(1,end),steps(1,end),steps(1,end);
animation-fill-mode:both,both,both,both,both,backwards,forwards,both,both,both,both,both,both;
animation-timeline:var(--tw-fade-timeline-t,none),var(--tw-fade-timeline-b,none),var(--tw-fade-timeline-l,none),var(--tw-fade-timeline-r,none),scroll(self ${direction}),scroll(self ${direction}),scroll(self ${direction}),--${prefix}-start,--${prefix}-end,--${prefix}-start,--${prefix}-end,--${prefix}-pseudo-start,--${prefix}-pseudo-end;
animation-range:${animationRanges.join(',')};}
${axis === 'x' ? `${selector}:dir(rtl){animation-range:${rtlAnimationRanges.join(',')}}` : ''}
 :where(${selector}){position:relative}
${selector}::before,${selector}::after{content:"";display:${axis === 'y' ? 'block' : 'inline-block'};position:absolute;${axis === 'y' ? 'inset-inline-start' : 'inset-block-start'}:0;width:0;height:0;padding:0;border:0;margin:0;opacity:0;pointer-events:none;background:none;box-shadow:none}
${selector}::before{view-timeline-name:--${prefix}-pseudo-start;view-timeline-axis:${direction}}
${selector}::after{view-timeline-name:--${prefix}-pseudo-end;view-timeline-axis:${direction}}
@supports(-webkit-app-region:drag) or (app-region:drag){${selector}::before,${selector}::after{${axis === 'y' ? 'height' : 'width'}:1px}${selector}::after{${axis === 'y' ? 'margin-block-start' : 'margin-inline-start'}:-1px}}
${selector}>:first-child{view-timeline-name:--${prefix}-start;view-timeline-axis:${direction}}
${selector}>:last-child{view-timeline-name:--${prefix}-end;view-timeline-axis:${direction}}
${selector}>:only-child{view-timeline-name:--${prefix}-start,--${prefix}-end;view-timeline-axis:${direction}}
}
${selector}:is(.fade-blur-always,.fade-blur-always-${axis}){filter:${reference(steps)};box-shadow:var(--${prefix}-available) var(--${prefix}-shadow,none)}
${selector}:is(.fade-blur-none,.fade-blur-none-${axis}){filter:none;box-shadow:none}
@media(prefers-reduced-transparency:reduce){${selector}{filter:none!important;box-shadow:none!important}}
${strength===0?`${selector}{box-shadow:none}`:''}
}
${safariOverlayCss}`;
  return {
    css,
    assets: [],
    definitions: compactDefinitions([...bank.geometry, ...bank.native].join('')),
    readyId: `${prefix}-ready`,
    prefix,
    configuration: { strength, stops, steps, axis, selector, progressive, externalSource: false },
  };
}
