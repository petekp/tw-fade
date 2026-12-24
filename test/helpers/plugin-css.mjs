import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from '@tailwindcss/node'
import { compileCss } from '../../scripts/build-css.mjs'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const css = compileCss()
export const customCss = compileCss({
  classes: 'fade-size-[15%] fade-size-top-[56px] fade-travel-[80px] fade-clear-14 fade-clear-y-14 fade-clear-x-14 fade-clear-top-14 fade-clear-bottom-14 fade-clear-start-14 fade-clear-end-14',
})
export const SCALE = [['xs', 6], ['sm', 8], ['md', 12], ['lg', 16], ['xl', 20], ['2xl', 24], ['3xl', 32], ['4xl', 40]]
export const SCOPES = ['', 'x', 'y', 'top', 'bottom', 'start', 'end']
export const suffix = (scope) => scope ? `-${scope}` : ''
export const directions = ['fade', ...SCOPES.slice(1).map((scope) => `fade-${scope}`)]
export const blurDirections = directions.map((name) => name.replace('fade', 'fade-blur'))
export const modeNames = ['fade', 'fade-blur'].flatMap((effect) => SCOPES.flatMap((scope) => ['always', 'auto', 'none'].map((mode) => `${effect}-${mode}${suffix(scope)}`)))
export const PUBLIC_CLASSES = [
  ...directions, ...blurDirections, ...modeNames, 'fade-blur-layer', 'fade-blur-frame', 'fade-blur-mask', 'fade-blur-scroll', 'fade-blur-surface',
  ...['sm', 'md', 'lg'].map((strength) => `fade-blur-${strength}`),
  ...SCOPES.flatMap((scope) => SCALE.map(([step]) => `fade-size${suffix(scope)}-${step}`)),
  ...SCOPES.flatMap((scope) => [...SCALE.map(([step]) => step), 'var'].map((step) => `fade-clear${suffix(scope)}-${step}`)),
  ...SCALE.map(([step]) => `fade-travel-${step}`),
  ...['x', 'y', 'xy'].map((scope) => `fade-scrollbar-safe-${scope}`),
  ...['sm', 'md', 'lg'].map((step) => `fade-scrollbar-width-${step}`),
]
export const REJECTED_CLASSES = [
  'fade-t', 'fade-b', 'fade-l', 'fade-r', 'fade-xy', 'fade-left', 'fade-right',
  'fade-block', 'fade-block-start', 'fade-block-end', 'fade-inline', 'fade-inline-start', 'fade-inline-end',
  'fade-range-sm', 'fade-ramp-sm', 'fade-static', 'fade-opaque', 'fade-blur-[4px]',
]
const variantFamilies = [
  'fade-y', 'fade-blur-x', 'fade-blur-lg', 'fade-auto', 'fade-blur-none-y',
  'fade-size-lg', 'fade-clear-top-sm', 'fade-travel-xl', 'fade-scrollbar-safe-y', 'fade-scrollbar-width-sm',
]
const prefixes = ['md:', 'hover:', 'focus-visible:', 'group-hover:', 'data-[open]:', 'md:group-hover:']
export const variantClasses = [
  ...prefixes.flatMap((prefix) => variantFamilies.map((name) => prefix + name)),
  ...modeNames.map((name) => 'md:' + name),
]
const sourceCompiler = await compile('@import "tailwindcss"; @import "./src/tw-fade.css";', { base: root, onDependency() {} })
export const sourceCss = sourceCompiler.build([...PUBLIC_CLASSES, ...variantClasses, ...REJECTED_CLASSES, 'md:fade-blur-layer', 'md:fade-blur-frame', 'md:fade-blur-mask', 'md:fade-blur-scroll'])

export function block(selector, source = css) {
  const match = source.match(new RegExp('(?:^|\\n)[ \t]*' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{'))
  if (!match) return null
  const open = source.indexOf('{', match.index)
  let depth = 0
  for (let index = open; index < source.length; index++) {
    if (source[index] === '{') depth++
    else if (source[index] === '}' && --depth === 0) return source.slice(open + 1, index)
  }
  return null
}

export function property(name) {
  const body = block('@property ' + name)
  if (body == null) return null
  const field = (key) => body.match(new RegExp(`${key}:\\s*([^;]+);`))?.[1].trim()
  return { syntax: field('syntax'), inherits: field('inherits'), 'initial-value': field('initial-value') }
}

export function declValue(body, prop) {
  return body?.match(new RegExp(`${prop}:\\s*([^;]+);`))?.[1].trim()
}

export const compact = (value) => value?.replace(/\s+/g, ' ')
export const escaped = (name) => '.' + name.replace(/([^\w-])/g, '\\$1')
export const classSelectors = (source = css) => new Set([...source.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]).filter((name) => name === 'fade' || name.startsWith('fade-')))

export function ruleDeclarations(name, source = css) {
  const body = block(escaped(name), source)
  assert.ok(body, `missing .${name}`)
  return [...body.matchAll(/(^|[;\n])\s*([\w-]+):\s*([^;]+);/g)].map((match) => [match[2], match[3].trim()])
}
