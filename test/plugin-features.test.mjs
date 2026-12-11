/** Feature-specific CSS compiler contracts (scrollbars, scales, dithering). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileCss } from '../scripts/build-css.mjs'
import {
  css,
  customCss,
  sourceCss,
  SCALE,
  block,
  property,
  declValue,
  escaped,
} from './helpers/plugin-css.mjs'

test('scrollbar opt-ins keep the pin, strips, and gutter inside their capability gate', () => {
  for (const scope of ['x', 'y', 'xy']) {
    const body = block(`.fade-scrollbar-safe-${scope}`)
    const gated = block('@supports (animation-timeline: scroll())', body)
    assert.ok(gated, `missing gated scrollbar ${scope}`)
    const outside = body.replace(gated, '')
    assert.doesNotMatch(outside, /scrollbar-gutter:|scrollbar-width:|--tw-fade-scrollbar:|--tw-fade-scrollbar-block:|width:/)
    const pinned = block('&::-webkit-scrollbar', gated)
    assert.equal(declValue(pinned, 'width'), 'max(0px, var(--tw-fade-scrollbar-width, 15px))')
    assert.equal(declValue(pinned, 'height'), 'max(0px, var(--tw-fade-scrollbar-width, 15px))')
    const webkit = block('@supports selector(::-webkit-scrollbar)', gated)
    assert.ok(webkit)
    assert.equal(declValue(webkit, '--tw-fade-scrollbar'), scope === 'x' ? undefined : 'max(0px, var(--tw-fade-scrollbar-width, 15px))')
    assert.equal(declValue(webkit, '--tw-fade-scrollbar-block'), scope === 'y' ? undefined : 'max(0px, var(--tw-fade-scrollbar-width, 15px))')
    assert.equal(declValue(gated, 'scrollbar-gutter'), scope === 'x' ? undefined : 'stable')
  }
  for (const name of ['--tw-fade-scrollbar', '--tw-fade-scrollbar-block']) {
    assert.deepEqual(property(name), { syntax: '"<length>"', inherits: 'false', 'initial-value': '0px' })
  }
  assert.deepEqual(property('--tw-fade-scrollbar-width'), { syntax: '"<length>"', inherits: 'true', 'initial-value': '15px' })
})

test('negative arbitrary scrollbar width stays a setter and geometry consumers clamp it', () => {
  const negative = compileCss({ classes: 'fade-scrollbar-width-[-5px] fade-scrollbar-safe-x fade-scrollbar-safe-y fade-scrollbar-safe-xy' })
  assert.equal(declValue(block('.fade-scrollbar-width-\\[-5px\\]', negative), '--tw-fade-scrollbar-width'), '-5px')
  for (const name of ['x', 'y', 'xy']) {
    const body = block(`.fade-scrollbar-safe-${name}`, negative)
    for (const prop of ['width', 'height']) assert.equal(declValue(block('&::-webkit-scrollbar', body), prop), 'max(0px, var(--tw-fade-scrollbar-width, 15px))')
  }
})

test('leading and trailing keyframes include RTL horizontal variants', () => {
  const kf = (n) => block('@keyframes ' + n)
  assert.match(kf('tw-fade-travel-t'), /from\s*\{[^}]*--tw-fade-t:\s*0/)
  assert.match(kf('tw-fade-travel-t'), /to\s*\{[^}]*--tw-fade-t:\s*1/)
  assert.match(kf('tw-fade-travel-b'), /from\s*\{[^}]*--tw-fade-b:\s*1/)
  assert.match(kf('tw-fade-travel-b'), /to\s*\{[^}]*--tw-fade-b:\s*0/)
  assert.match(kf('tw-fade-travel-l'), /from\s*\{[^}]*--tw-fade-l:\s*0/)
  assert.match(kf('tw-fade-travel-r'), /from\s*\{[^}]*--tw-fade-r:\s*1/)
  assert.match(kf('tw-fade-travel-r-leading'), /from\s*\{[^}]*--tw-fade-r:\s*0/)
  assert.match(kf('tw-fade-travel-r-leading'), /to\s*\{[^}]*--tw-fade-r:\s*1/)
  assert.match(kf('tw-fade-travel-l-trailing'), /from\s*\{[^}]*--tw-fade-l:\s*1/)
  assert.match(kf('tw-fade-travel-l-trailing'), /to\s*\{[^}]*--tw-fade-l:\s*0/)
})

test('scrollbar vars never appear without a fallback, so @property stays optional', () => {
  const bare = [...css.matchAll(/var\((--tw-fade-scrollbar(?:-block|-width)?)\s*([,)])/g)].filter(
    (m) => m[2] === ')',
  )
  assert.deepEqual(
    bare.map((m) => m[0]),
    [],
    'every scrollbar var() must carry a fallback, e.g. var(--tw-fade-scrollbar, 0px)',
  )
})

test('fade-scrollbar-width-* is a pure setter over an absolute-px scale', () => {
  const theme = block(':root, :host')
  for (const [name, px] of [['sm', '11px'], ['md', '15px'], ['lg', '17px']]) {
    assert.equal(declValue(theme, `--fade-scrollbar-width-${name}`), px)
    const rule = block(`.fade-scrollbar-width-${name}`)
    assert.ok(rule, `missing .fade-scrollbar-width-${name}`)
    assert.equal(declValue(rule, '--tw-fade-scrollbar-width'), `var(--fade-scrollbar-width-${name})`)
    assert.equal(declValue(rule, 'scrollbar-gutter'), undefined)
    assert.equal(declValue(rule, '--tw-fade-scrollbar'), undefined)
    assert.equal(declValue(rule, '--tw-fade-scrollbar-block'), undefined)
  }

  const bare = compileCss({ classes: 'fade-scrollbar-width-4 fade-scrollbar-width-thin' })
  assert.equal(block('.fade-scrollbar-width-4', bare), null, 'a bare integer must not compile')
  assert.equal(block('.fade-scrollbar-width-thin', bare), null, 'must not shadow the real keyword')
})

test('exposes the size and travel scales as theme-backed utilities', () => {
  for (const [name] of SCALE) {
    assert.equal(declValue(block(`.fade-size-${name}`), '--tw-fade-size'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-size-y-${name}`), '--tw-fade-size-y'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-size-x-${name}`), '--tw-fade-size-x'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-size-top-${name}`), '--tw-fade-size-top'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-size-bottom-${name}`), '--tw-fade-size-bottom'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-size-start-${name}`), '--tw-fade-size-start'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-size-end-${name}`), '--tw-fade-size-end'), `var(--fade-size-${name})`)
    assert.equal(declValue(block(`.fade-travel-${name}`), '--tw-fade-travel'), `var(--fade-travel-${name})`)
  }
  const rootBlock = block(':root, :host')
  for (const [name, units] of SCALE) {
    const expected = `calc(var(--spacing, 0.25rem) * ${units})`
    assert.equal(declValue(rootBlock, `--fade-size-${name}`), expected)
    assert.equal(declValue(rootBlock, `--fade-travel-${name}`), expected)
  }
  assert.equal(block('.fade-range-sm'), null)
  assert.equal(block('.fade-size-left-sm'), null)
})

test('arbitrary size and travel utilities compile only through the source path', () => {
  assert.equal(declValue(block('.fade-size-\\[15\\%\\]', customCss), '--tw-fade-size'), '15%')
  assert.equal(declValue(block('.fade-size-top-\\[56px\\]', customCss), '--tw-fade-size-top'), '56px')
  assert.equal(declValue(block('.fade-travel-\\[80px\\]', customCss), '--tw-fade-travel'), '80px')
  assert.equal(block('.fade-size-\\[15\\%\\]'), null)
  assert.equal(block('.fade-travel-\\[80px\\]'), null)
})

test('exposes directional clear utilities and source-path integer clear values', () => {
  for (const [name] of SCALE) {
    assert.equal(declValue(block(`.fade-clear-${name}`), '--tw-fade-clear'), `var(--fade-clear-${name})`)
    assert.equal(declValue(block(`.fade-clear-y-${name}`), '--tw-fade-clear-y'), `var(--fade-clear-${name})`)
    assert.equal(declValue(block(`.fade-clear-x-${name}`), '--tw-fade-clear-x'), `var(--fade-clear-${name})`)
    assert.equal(declValue(block(`.fade-clear-top-${name}`), '--tw-fade-clear-top'), `var(--fade-clear-${name})`)
    assert.equal(declValue(block(`.fade-clear-bottom-${name}`), '--tw-fade-clear-bottom'), `var(--fade-clear-${name})`)
    assert.equal(declValue(block(`.fade-clear-start-${name}`), '--tw-fade-clear-start'), `var(--fade-clear-${name})`)
    assert.equal(declValue(block(`.fade-clear-end-${name}`), '--tw-fade-clear-end'), `var(--fade-clear-${name})`)
  }
  const expected = 'calc(var(--spacing, 0.25rem) * 14)'
  assert.equal(declValue(block('.fade-clear-14', customCss), '--tw-fade-clear'), expected)
  assert.equal(declValue(block('.fade-clear-top-14', customCss), '--tw-fade-clear-top'), expected)
  assert.equal(declValue(block('.fade-clear-start-14', customCss), '--tw-fade-clear-start'), expected)
  assert.equal(block('.fade-clear-left-sm'), null)
  assert.equal(block('.fade-clear-xy-sm'), null)
})

test('dynamic clear variables follow edge to axis to global precedence', () => {
  assert.equal(declValue(block('.fade-clear-var'), '--tw-fade-clear'), 'var(--fade-clear, 0px)')
  assert.equal(declValue(block('.fade-clear-y-var'), '--tw-fade-clear-y'), 'var(--fade-clear-y, var(--fade-clear, 0px))')
  assert.equal(declValue(block('.fade-clear-x-var'), '--tw-fade-clear-x'), 'var(--fade-clear-x, var(--fade-clear, 0px))')
  assert.equal(
    declValue(block('.fade-clear-top-var'), '--tw-fade-clear-top'),
    'var(--fade-clear-top, var(--fade-clear-y, var(--fade-clear, 0px)))',
  )
  assert.equal(
    declValue(block('.fade-clear-bottom-var'), '--tw-fade-clear-bottom'),
    'var(--fade-clear-bottom, var(--fade-clear-y, var(--fade-clear, 0px)))',
  )
  assert.equal(
    declValue(block('.fade-clear-start-var'), '--tw-fade-clear-start'),
    'var(--fade-clear-start, var(--fade-clear-x, var(--fade-clear, 0px)))',
  )
  assert.equal(
    declValue(block('.fade-clear-end-var'), '--tw-fade-clear-end'),
    'var(--fade-clear-end, var(--fade-clear-x, var(--fade-clear, 0px)))',
  )
})

test('Chromium fade compositing and pure-CSS Bayer dithering stay scoped without leaking backdrop state', () => {
  const sharedRule = block(':is(.fade, .fade-x, .fade-y, .fade-top, .fade-bottom, .fade-start, .fade-end)')
  assert.ok(sharedRule, 'expected shared prebuilt opacity fade rule')
  assert.match(sharedRule, /--tw-fade-dither-a:\s*repeating-linear-gradient/)
  assert.match(sharedRule, /--tw-fade-dither-b:\s*repeating-linear-gradient/)
  assert.doesNotMatch(sharedRule, /data:/)
  const sharedChromium = block('@supports (-webkit-app-region: drag) or (app-region: drag)', sharedRule)
  assert.ok(sharedChromium, 'expected Chromium gate inside shared opacity fade rule')
  assert.match(sharedChromium, /:where\([^)]*:not\(\.fade-blur-frame\):not\(\.fade-blur-scroll\)\)/)
  assert.match(sharedChromium, /:where\(&\.fade-blur-frame > :where\(:first-child:not\(\.fade-blur-surface\), \.fade-blur-surface:first-child \+ \*\):nth-child\(n\):not\(\.fade-blur-scroll\)\)/)
  assert.equal(declValue(sharedChromium, 'backdrop-filter'), 'opacity(1)')

  for (const selector of ['.fade-x', '.md\\:fade-y']) {
    const body = block(selector, sourceCss)
    assert.ok(body, `expected ${selector} in source build`)
    const gated = selector === '.md\\:fade-y' ? block('@media (width >= 48rem)', body) : body
    assert.match(gated, /--tw-fade-dither-a:\s*repeating-linear-gradient/)
    assert.match(gated, /--tw-fade-dither-b:\s*repeating-linear-gradient/)
    assert.doesNotMatch(gated, /data:/)
    const chromiumBlock = block('@supports (-webkit-app-region: drag) or (app-region: drag)', gated)
    assert.ok(chromiumBlock, `expected Chromium gate in ${selector}`)
    assert.match(chromiumBlock, /:where\([^)]*:not\(\.fade-blur-frame\):not\(\.fade-blur-scroll\)\)/)
    assert.match(chromiumBlock, /:where\(&\.fade-blur-frame > :where\(:first-child:not\(\.fade-blur-surface\), \.fade-blur-surface:first-child \+ \*\):nth-child\(n\):not\(\.fade-blur-scroll\)\)/)
    assert.equal(declValue(chromiumBlock, 'backdrop-filter'), 'opacity(1)')
  }

  for (const name of ['fade-size-lg', 'fade-always', 'fade-travel-sm', 'fade-clear-top-sm']) {
    const setter = block(escaped(name), sourceCss)
    assert.doesNotMatch(setter, /backdrop-filter:/)
    assert.doesNotMatch(setter, /repeating-linear-gradient/)
  }
})
