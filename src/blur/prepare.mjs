#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import { isValidAssetBase } from './compact.mjs';
import { compileArtifacts } from '../init/artifacts.mjs';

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
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      out: { type: 'string', default: 'public/tw-fade' },
      config: { type: 'string' },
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

Generate CSS and bank metadata for a plain HTML blur wrapper.

  --out <directory>   Output directory (default: public/tw-fade)
  --config <path>     Read 1-4 named profiles from tw-fade.config.json (auto-detected if present)
  --axis <x|y>        Single-profile scroll axis (default: y)
  --strength <px>     Single-profile maximum blur radius (default: 3)
  --progressive       Single-profile progressive blur toward the edges
  --stops <2..12>     Validated progressive stop setting (default: 8)
  --asset-base <url>  Validated legacy option retained for compatibility
  --json              Also write filters.json for server templates
  --help              Show this help

Load blur.css once per document (optionally inline filters.svg when running
tw-fade check --dist). Use fade-blur-frame on the outer div and
fade-blur-scroll plus each profile class (for example fade-blur-y) on its scrolling child.
Docs: docs/blur-manual.md`);
    return;
  }

  const directory = path.resolve(values.out);
  const assetBase = values['asset-base'];
  if (!values.out.trim()) throw new Error('--out must name a directory');
  if (assetBase !== undefined && !isValidAssetBase(assetBase)) {
    throw new Error('--asset-base must be a relative path, root path, or HTTPS URL ending in /');
  }

  const singleProfileFlags = new Set(['axis', 'strength', 'progressive', 'stops']);
  const usedSingleProfileFlags = tokens.some(
    token => token.kind === 'option' && singleProfileFlags.has(token.name),
  );
  const defaultConfigPath = path.resolve('tw-fade.config.json');
  const defaultConfigBytes = values.config === undefined ? await readOptional(defaultConfigPath) : null;

  if (values.config !== undefined && usedSingleProfileFlags) {
    throw new Error(
      'Cannot combine --config with single-profile flags (--axis, --strength, --progressive, --stops). Edit the config file or omit --config.',
    );
  }
  if (values.config === undefined && defaultConfigBytes !== null && usedSingleProfileFlags) {
    throw new Error(
      'Found tw-fade.config.json in the current directory. Pass --config ./tw-fade.config.json to use it, or remove --axis/--strength/--progressive/--stops so tw-fade.config.json is not silently ignored.',
    );
  }

  let configInput;
  if (values.config !== undefined) {
    const raw = await readOptional(path.resolve(values.config));
    if (raw === null) {
      throw new Error(`Configuration file not found: ${values.config}`);
    }
    configInput = JSON.parse(raw.toString('utf8'));
  } else if (defaultConfigBytes !== null && !usedSingleProfileFlags) {
    configInput = JSON.parse(defaultConfigBytes.toString('utf8'));
  } else {
    const strength = Number(values.strength);
    const stops = values.stops === undefined ? 8 : Number(values.stops);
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
    configInput = {
      version: 1,
      profiles: {
        default: {
          axis: values.axis,
          strength,
          progressive: values.progressive ? { stops } : false,
        },
      },
    };
  }

  const artifacts = await compileArtifacts(configInput, {
    assetBase,
    extractMasks: assetBase !== undefined,
    stylesheetName: 'blur.css',
  });

  const { definitions } = artifacts;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="tw-fade-filter-bank" aria-hidden="true" focusable="false" width="0" height="0">${definitions}</svg>`;
  const primaryConfiguration = artifacts.configurations[0];
  const files = new Map([
    ['blur.css', artifacts.stylesheet],
    ['filters.svg', svg],
    ...(values.json
      ? [
          [
            'filters.json',
            JSON.stringify({
              definitions,
              configuration: primaryConfiguration,
              profiles: artifacts.profiles,
            }) + '\n',
          ],
        ]
      : []),
    ...artifacts.images,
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
    assetBase: assetBase ?? null,
    configuration: primaryConfiguration,
    profiles: artifacts.profiles,
    files: Object.fromEntries([...files].map(([name, content]) => [name, hash(content)])),
  }, null, 2) + '\n');
  const classList = artifacts.profiles.map(profile => `.fade-blur-scroll.${profile.className}`).join(', ');
  console.log(`Generated .fade-blur-frame > ${classList} in ${directory}.`);
  console.log('Load blur.css once per document (or also inline filters.svg if validating with tw-fade check --dist).');
  console.log('Set --fade-blur-corner-radius, backgrounds and shadows on the outer frame. Set scrolling size on its child.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
