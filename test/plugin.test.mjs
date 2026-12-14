/** Core compiler contracts. Rendering and composition are verified by build/verify*.mjs. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { compile } from '@tailwindcss/node'
import {
  root,
  css,
  sourceCss,
  SCOPES,
  suffix,
  directions,
  blurDirections,
  modeNames,
  PUBLIC_CLASSES,
  REJECTED_CLASSES,
  variantClasses,
  block,
  property,
  declValue,
  compact,
  escaped,
  classSelectors,
  ruleDeclarations,
} from './helpers/plugin-css.mjs'

test('standalone inventory contains the complete named API and stays within budget', () => {
  assert.equal(new Set(PUBLIC_CLASSES).size, 196)
  assert.deepEqual([...classSelectors()].sort(), [...PUBLIC_CLASSES].sort())
  for (const name of REJECTED_CLASSES) {
    assert.equal(block(escaped(name)), null, `standalone must not emit ${name}`)
    assert.equal(block(escaped(name), sourceCss), null, `source must not emit retired or unsupported ${name}`)
  }
  assert.ok(Buffer.byteLength(css) <= 90_000, `raw CSS budget exceeded: ${Buffer.byteLength(css)}`)
  const compressedBytes = gzipSync(css).length
  assert.ok(compressedBytes <= 8_000, `gzip CSS budget exceeded: ${compressedBytes}`)
})

test('named configuration and structural utilities agree across distribution paths', () => {
  const effectSelectors = new Set([...directions, ...blurDirections])
  for (const name of PUBLIC_CLASSES.filter((name) => !effectSelectors.has(name))) {
    assert.equal(compact(block(escaped(name), sourceCss)), compact(block(escaped(name))), `named distribution parity: ${name}`)
  }
})

test('source compiles breakpoint, state, and compound variants for every control family', async () => {
  for (const name of variantClasses) assert.ok(block(escaped(name), sourceCss), `missing variant ${name}`)
  assert.equal(block('.md\\:fade-blur-layer', sourceCss), null, 'the layer marker stays structural')
  assert.equal(block('.md\\:fade-blur-frame', sourceCss), null, 'the frame marker stays structural')
  assert.equal(block('.md\\:fade-blur-scroll', sourceCss), null, 'the scroll marker stays structural')
  assert.equal(block('.md\\:fade-blur-surface', sourceCss), null, 'the surface marker stays structural')
  await assert.rejects(
    compile('@import "tailwindcss"; @import "./src/tw-fade.css"; .alias { @apply fade-blur-frame; }', { base: root, onDependency() {} }),
    /Cannot apply unknown utility class `fade-blur-frame`/,
  )
  await assert.rejects(
    compile('@import "tailwindcss"; @import "./src/tw-fade.css"; .alias { @apply fade-blur-surface; }', { base: root, onDependency() {} }),
    /Cannot apply unknown utility class `fade-blur-surface`/,
  )
  const blur = block('.md\\:fade-blur-x', sourceCss)
  assert.match(blur, /@media/)
  assert.match(blur, /backdrop-filter/)
  assert.match(blur, /::after/)
  assert.match(blur, /nth-(?:last-)?child/)
  assert.match(block('.md\\:group-hover\\:fade-blur-x', sourceCss), /:hover/)
})

test('activation is one scoped declaration with always, auto, none emission priority', () => {
  for (const source of [css, sourceCss]) {
    for (const prefix of source === css ? [''] : ['', 'md:']) {
      for (const effect of ['fade', 'fade-blur']) {
        for (const scope of SCOPES) {
          const names = ['always', 'auto', 'none'].map((mode) => `${prefix}${effect}-${mode}${suffix(scope)}`)
          const offsets = names.map((name) => source.indexOf(escaped(name) + ' {'))
          assert.ok(offsets.every((offset) => offset >= 0) && offsets[0] < offsets[1] && offsets[1] < offsets[2], `mode priority: ${names.join(', ')}`)
          const declarations = names.map((name) => ruleDeclarations(name, source))
          assert.ok(declarations.every((values) => values.length === 1), `modes must remain pure setters: ${names}`)
          assert.ok(declarations.every((values) => values[0][0] === declarations[0][0][0]), `same scope must replace one property: ${names}`)
          assert.equal(new Set(declarations.map((values) => values[0][1])).size, 3, `auto, always, and none must remain distinct: ${names}`)
          assert.doesNotMatch(declarations.flat().join(' '), /!important|animation|mask|anchor|--tw-fade-[tblr]\b/)
        }
      }
    }
  }
})

test('configuration utilities do not initialize either renderer', () => {
  const setters = [...modeNames, 'fade-blur-sm', 'fade-blur-md', 'fade-blur-lg', 'fade-size-lg', 'fade-clear-top-sm', 'fade-travel-sm']
  for (const name of setters) {
    const declarations = ruleDeclarations(name)
    assert.equal(declarations.length, 1, `${name} only sets its configuration`)
    assert.ok(declarations[0][0].startsWith('--tw-fade-'))
    assert.doesNotMatch(block(escaped(name)), /::after|mask-image|animation:|anchor-name|display:/, `${name} must not create an effect`)
  }
  assert.equal(declValue(block('.fade-blur-layer'), 'display'), 'none')
})

test('local configuration can be absent and raw progress stays non-inheriting', () => {
  for (const edge of ['t', 'b', 'l', 'r']) {
    const raw = property(`--tw-fade-${edge}`)
    assert.equal(raw.syntax, '"<number>"')
    assert.equal(raw.inherits, 'false')
    assert.equal(raw['initial-value'], '0')
  }
  for (const name of [...modeNames, ...SCOPES.map((scope) => `fade-size${suffix(scope)}-sm`), ...SCOPES.map((scope) => `fade-clear${suffix(scope)}-sm`), 'fade-travel-sm']) {
    const [prop] = ruleDeclarations(name)[0]
    const registration = property(prop)
    assert.equal(registration?.syntax, '"*"', `${name} must distinguish unset configuration`)
    assert.equal(registration?.inherits, 'false', `${name} must stay local to its host`)
    assert.equal(registration?.['initial-value'], undefined)
  }
})

test('every typed @property has a computationally-independent initial-value', () => {
  const ABSOLUTE = /^-?(?:\d+\.?\d*|\.\d+)(px|cm|mm|in|pt|pc|q)?$/i
  const names = [...css.matchAll(/@property\s+(--[\w-]+)\s*\{/g)].map((m) => m[1])
  assert.ok(names.length >= 20, 'expected registered properties')
  for (const name of names) {
    const decl = property(name)
    if (decl.syntax === '"*"') {
      assert.equal(decl['initial-value'], undefined, `${name} (universal) should omit initial-value`)
      continue
    }
    const initial = decl['initial-value']
    assert.ok(initial !== undefined, `typed ${name} must declare an initial-value`)
    for (const token of String(initial).split(/[\s,()]+/).filter(Boolean)) {
      if (!/\d/.test(token)) continue
      assert.match(token, ABSOLUTE, `typed ${name} initial token "${token}" must be unitless or absolute`)
    }
  }
})

test('prebuilt dist is generated from the current default compile output', () => {
  const dist = fs.readFileSync(path.join(root, 'dist', 'tw-fade.css'), 'utf8')
  assert.equal(dist, css)
})

test('shipped CSS carries no retired reveal/range/ramp token names', () => {
  const retired = [
    /fade-reveal/,
    /fade-range/,
    /fade-ramp/,
    /--fade-reveal/,
    /--fade-range/,
    /--fade-ramp/,
    /--tw-fade-reveal/,
    /--tw-fade-range/,
    /--tw-fade-ramp/,
    /tw-fade-reveal/,
    /tw-fade-range/,
    /tw-fade-ramp/,
  ]
  const fadePartials = fs.readdirSync(path.join(root, 'src', 'fade')).map((name) => path.join('src', 'fade', name))
  for (const file of ['src/tw-fade.css', ...fadePartials, 'dist/tw-fade.css']) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
    for (const pattern of retired) {
      assert.equal(pattern.test(source), false, `${file} still contains retired token ${pattern}`)
    }
  }
})

test('the framework-free build is real CSS, self-contained, with no Tailwind noise', () => {
  for (const token of ['@utility', '@theme', '@apply', '--value(']) {
    assert.ok(!css.includes(token), `compiled output must not contain ${token}`)
  }
  assert.ok(!/--tw-(?!fade-)/.test(css), 'no Tailwind core --tw-* variables should leak in')
  assert.ok(!/\.flex\s*\{|\.grid\s*\{|\.border\s*\{/.test(css), 'no built-in utilities should leak in')
})
