#!/usr/bin/env node
import { parseArgs } from "node:util";
import { encodePreset, decodePreset } from "./config.mjs";
import { json, projectConfiguration, readOwnPackageJson } from "./fs-utils.mjs";
import { runCheck } from "./check.mjs";
import { runInit } from "./setup.mjs";

async function main() {
  const command = process.argv[2];
  if (command === "--version" || command === "-v") {
    const own = await readOwnPackageJson();
    console.log(own.version);
    return;
  }
  if (!command || command === "--help" || command === "-h") {
    console.log(`tw-fade init [--yes] [--dry-run] [--preset tf1.…] [--undo]
tw-fade preset [--decode tf1.…]
tw-fade check [--dist <dir>] [--json]
tw-fade generate [--config <path>] [options]

Opacity only needs CSS. Import tw-fade in Tailwind v4 or load tw-fade/css.
For precompiled blur, choose one integration.
  npm + Vite HTML app     tw-fade init --dry-run
  Other Vite HTML apps    Add twFade() from 'tw-fade/vite' to plugins.
  Static HTML or SSR      tw-fade generate --help

See AGENTS.md in the installed tw-fade package for markup and verification.`);
    return;
  }
  if (command === "generate") {
    process.argv.splice(2, 1);
    await import("../blur/prepare.mjs");
    return;
  }
  if (!["init", "preset", "check"].includes(command)) {
    throw new Error(`Unknown command: ${command}`);
  }
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: {
      yes: { type: "boolean" },
      "dry-run": { type: "boolean" },
      undo: { type: "boolean" },
      preset: { type: "string" },
      decode: { type: "string" },
      "package-source": { type: "string" },
      dist: { type: "string" },
      json: { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.version) {
    const own = await readOwnPackageJson();
    console.log(own.version);
    return;
  }
  if (values.help) {
    const usage = {
      init: `Usage: tw-fade init [--yes] [--dry-run] [--preset tf1.…] [--undo]

Configure precompiled blur for a Vite HTML app with standard dev and build scripts.
Preview with --dry-run. Use --yes to apply without a prompt.
Use --undo to restore scripts and remove the helper. The package and settings stay installed.`,
      preset:
        "Usage: tw-fade preset [--decode tf1.…]\n\nExport the current tw-fade configuration as a preset code, or decode one to JSON.",
      check: `Usage: tw-fade check [--dist <dir>] [--json]

Check precompiled blur settings. Inline Vite profiles require a build.
Pass --dist the built site root with the manifest and original generated CSS.
For server-rendered pages, pass the generate output directory to check assets.
When checkedHtml is 0, no pages were checked. Verify rendered frames in a browser.`,
    };
    console.log(usage[command]);
    return;
  }
  if (command === "preset") {
    console.log(
      values.decode
        ? json(decodePreset(values.decode)).trim()
        : encodePreset(await projectConfiguration()),
    );
    return;
  }
  if (command === "check") {
    await runCheck(values);
    return;
  }
  await runInit(values);
}

main().catch((error) => {
  console.error("tw-fade: " + error.message);
  process.exitCode = 1;
});
