#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { compileArtifacts } from '../init/artifacts.mjs';
import { hash } from '../init/fs-utils.mjs';

const manifestName = 'tw-fade-manifest.json';
const manifestFormat = 'tw-fade-precompiled-v1';
const fixedFiles = new Set(['blur.css', 'filters.svg', 'filters.json']);
const isOwnedName = name =>
  fixedFiles.has(name) ||
  /^native-[a-f0-9]{16}\.svg$/.test(name) ||
  /^mask-[a-f0-9]{16}\.png$/.test(name);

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
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log(`Usage: tw-fade generate [options]

Generate precompiled CSS for plain HTML blur wrappers.

  --out <directory>   Output directory (default: public/tw-fade)
  --config <path>     Read 1-4 named profiles from tw-fade.config.json (auto-detected if present)
  --axis <x|y>        Single-profile scroll axis (default: y)
  --strength <px>     Single-profile maximum blur radius (default: 3)
  --progressive       Single-profile progressive blur toward the edges
  --help              Show this help

Use --config or single-profile flags. With neither, generate reads tw-fade.config.json if present.
Load blur.css once per document. Use fade-blur-frame on the outer div and
fade-blur-scroll plus one profile class on its scrolling child.
Set dir="ltr" or dir="rtl" on horizontal frames.
Docs: docs/blur-without-vite.md`);
    return;
  }

  const directory = path.resolve(values.out);
  if (!values.out.trim()) throw new Error('--out must name a directory');

  const singleProfileFlags = new Set(['axis', 'strength', 'progressive']);
  const usedSingleProfileFlags = tokens.some(
    token => token.kind === 'option' && singleProfileFlags.has(token.name),
  );
  const defaultConfigPath = path.resolve('tw-fade.config.json');
  const defaultConfigBytes = values.config === undefined ? await readOptional(defaultConfigPath) : null;

  if (values.config !== undefined && usedSingleProfileFlags) {
    throw new Error(
      'Cannot combine --config with single-profile flags (--axis, --strength, --progressive). Edit the config file or omit --config.',
    );
  }
  if (values.config === undefined && defaultConfigBytes !== null && usedSingleProfileFlags) {
    throw new Error(
      'Found tw-fade.config.json in the current directory. Pass --config ./tw-fade.config.json to use it, or remove --axis/--strength/--progressive so tw-fade.config.json is not silently ignored.',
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
    if (!values.strength.trim() || !Number.isFinite(strength) || strength < 0) {
      throw new Error('--strength must be a finite nonnegative number');
    }
    if (!['x', 'y'].includes(values.axis)) throw new Error('--axis must be x or y');
    configInput = {
      version: 1,
      profiles: {
        default: {
          axis: values.axis,
          strength,
          progressive: values.progressive,
        },
      },
    };
  }

  const artifacts = await compileArtifacts(configInput, {
    stylesheetName: 'blur.css',
  });

  const primaryConfiguration = artifacts.configurations[0];
  const files = new Map([['blur.css', artifacts.stylesheet]]);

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
    configuration: primaryConfiguration,
    profiles: artifacts.profiles,
    files: Object.fromEntries([...files].map(([name, content]) => [name, hash(content)])),
  }, null, 2) + '\n');
  console.log(`Generated ${path.join(directory, 'blur.css')}. Load it once per document.`);
  console.log('Size the scrolling child and choose one profile per frame.');
  for (const profile of artifacts.profiles) {
    console.log(`  .fade-blur-frame > .fade-blur-scroll.${profile.className} (${profile.axis})`);
  }
  if (artifacts.profiles.some(profile => profile.axis === 'x')) {
    console.log('Set dir="ltr" or dir="rtl" on each horizontal .fade-blur-frame.');
  }
  console.log('Set --fade-blur-corner-radius on the frame. Put borders and shadows on a wrapper around it.');
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
