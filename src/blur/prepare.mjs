#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { compileBlur } from './precompile.mjs';
import { extractMaskImages, isValidAssetBase } from './compact.mjs';

const manifestName = 'tw-fade-manifest.json';
const manifestFormat = 'tw-fade-precompiled-v1';
const fixedFiles = new Set(['blur.css', 'filters.svg', 'filters.json']);
const isOwnedName = name =>
  fixedFiles.has(name) ||
  /^native-[a-f0-9]{16}\.svg$/.test(name) ||
  /^mask-[a-f0-9]{16}\.png$/.test(name);
const hash = content => createHash('sha256').update(content).digest('hex');

async function readOptional(file) {
  try {
    const metadata = await fs.lstat(file);
    if (metadata.isSymbolicLink()) {
      throw new Error(`Refusing to follow a symlink at ${file}. No files changed.`);
    }
    return await fs.readFile(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: 'public/tw-fade' },
      axis: { type: 'string', default: 'y' },
      strength: { type: 'string', default: '3' },
      progressive: { type: 'boolean', default: false },
      stops: { type: 'string' },
      'asset-base': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean', default: false },
    },
  });
  if (values.help) {
    console.log(`Usage: tw-fade generate [options]

Generate CSS and SVG for a plain HTML blur wrapper.

  --out <directory>   Output directory (default: public/tw-fade)
  --axis <x|y>        Scroll axis (default: y)
  --strength <px>     Maximum blur radius (default: 3)
  --progressive       Use multiple blur radii toward the edges
  --stops <2..12>     Progressive blur levels (default: 8)
  --asset-base <url>  Extract PNG masks to external files under this URL base
  --json              Also write filters.json for server templates
  --help              Show this help

Serve the output over HTTP(S). Load blur.css and inline filters.svg once
per document. Use fade-blur-frame on the outer div and fade-blur-scroll plus the axis
class on its scrolling child.`);
    return;
  }

  const directory = path.resolve(values.out);
  const strength = Number(values.strength);
  const stops = values.stops === undefined ? 8 : Number(values.stops);
  const assetBase = values['asset-base'];
  if (!values.out.trim()) throw new Error('--out must name a directory');
  if (assetBase !== undefined && !isValidAssetBase(assetBase)) {
    throw new Error('--asset-base must be a relative path, root path, or HTTPS URL ending in /');
  }
  if (!values.strength.trim() || !Number.isFinite(strength) || strength < 0) {
    throw new Error('--strength must be a finite nonnegative number');
  }
  if (!['x', 'y'].includes(values.axis)) throw new Error('--axis must be x or y');
  if (values.stops !== undefined && !values.progressive) {
    throw new Error('--stops requires --progressive');
  }
  if (!Number.isInteger(stops) || stops < 2 || stops > 12) {
    throw new Error('--stops must be an integer from 2 through 12');
  }

  const selector = `.fade-blur-frame > .fade-blur-scroll.fade-blur-${values.axis}`;
  const frameSelector = '.fade-blur-frame:has(> .fade-blur-scroll)';
  const viewportSelector = '.fade-blur-frame > .fade-blur-scroll';
  const profile = compileBlur({
    strength,
    stops,
    axis: values.axis,
    selector,
    viewportSelector,
    progressive: values.progressive,
  });
  const baseCss = await fs.readFile(new URL('../../dist/tw-fade.css', import.meta.url), 'utf8');
  const wrapperCss = `
${frameSelector} {
  contain: layout;
  overflow: visible;
  border-radius: var(--fade-blur-corner-radius, 0px);
}
:where(${viewportSelector}) {
  position: relative;
  overflow: auto;
  border-radius: 0;
  clip-path: inset(0 round var(--fade-blur-corner-radius, 0px));
}
.fade-blur-frame:has(> :where(.fade-blur-scroll):focus-visible) { outline: auto; }
:where(${viewportSelector}):focus-visible { outline: none; }
@media(forced-colors:active){.fade-blur-frame > .fade-blur-scroll{filter:none!important;box-shadow:none!important}}
`;
  const rawDefinitions = `<defs>${profile.definitions}</defs><metadata id="${profile.readyId}"></metadata>`;
  const extracted =
    assetBase === undefined
      ? { definitions: rawDefinitions, images: new Map() }
      : extractMaskImages(rawDefinitions, assetBase);
  const { definitions } = extracted;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="tw-fade-filter-bank" aria-hidden="true" focusable="false" width="0" height="0">${definitions}</svg>`;
  const files = new Map([
    ['blur.css', baseCss + '\n' + profile.css + wrapperCss],
    ['filters.svg', svg],
    ...(values.json ? [['filters.json', JSON.stringify({ definitions, configuration: profile.configuration }) + '\n']] : []),
    ...profile.assets.map(asset => [asset.fileName, asset.data]),
    ...extracted.images,
  ]);

  const manifestFile = path.join(directory, manifestName);
  const manifestBuffer = await readOptional(manifestFile);
  const previous = manifestBuffer === null ? null : JSON.parse(manifestBuffer.toString('utf8'));
  const hasFileMap = previous?.files !== null && typeof previous?.files === 'object' && !Array.isArray(previous?.files);
  const hasValidOwnership = previous?.format === manifestFormat && hasFileMap &&
    Object.entries(previous.files).every(([name, digest]) => isOwnedName(name) && typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest));
  if (manifestBuffer !== null && !hasValidOwnership) {
    throw new Error(`Unrecognized ${manifestName}. No files changed.`);
  }

  for (const name of new Set([...files.keys(), ...Object.keys(previous?.files ?? {})])) {
    const current = await readOptional(path.join(directory, name));
    const existsWithoutOwnership = current !== null && !previous?.files?.[name];
    const hasLocalChanges = current !== null && previous?.files?.[name] && hash(current) !== previous.files[name];
    if (existsWithoutOwnership || hasLocalChanges) {
      throw new Error(`Refusing to overwrite local work in ${name}. No files changed.`);
    }
  }

  await fs.mkdir(directory, { recursive: true });
  for (const [name, content] of files) await fs.writeFile(path.join(directory, name), content);
  for (const name of Object.keys(previous?.files ?? {})) {
    if (!files.has(name)) await fs.rm(path.join(directory, name), { force: true });
  }
  await fs.writeFile(manifestFile, JSON.stringify({
    format: manifestFormat,
    configuration: profile.configuration,
    files: Object.fromEntries([...files].map(([name, content]) => [name, hash(content)])),
  }, null, 2) + '\n');
  console.log(`Generated ${selector} in ${directory}.`);
  console.log('Load blur.css and inline filters.svg once per document.');
  console.log('Set --fade-blur-corner-radius, backgrounds and shadows on the outer frame. Set the scrolling height on its child.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
