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
    console.log(
      "tw-fade init [--yes] [--dry-run] [--preset tf1.…] [--undo]\ntw-fade preset [--decode tf1.…]\ntw-fade check [--dist <dir>] [--json]\ntw-fade generate [--config <path>] [options]\n\nAutomatic Vite setup works for npm client-side HTML apps (and pre-installed workspaces).\nFor pnpm/yarn/bun or custom Vite setups, add `twFade()` from 'tw-fade/vite'.\nFor plain HTML or SSR frameworks: tw-fade generate --help",
    );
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
      init: "Usage: tw-fade init [--yes] [--dry-run] [--preset tf1.…] [--undo]\n\nConfigure an npm + Vite client-side HTML app to generate blur CSS and SVG banks.\nPass --undo to remove init-managed wrapper files and restore original scripts.",
      preset:
        "Usage: tw-fade preset [--decode tf1.…]\n\nExport the current tw-fade configuration as a preset code, or decode one to JSON.",
      check:
        "Usage: tw-fade check [--dist <dir>] [--json]\n\nValidate tw-fade.config.json, installer defaults, direct tw-fade/vite setup, or built HTML/asset output.",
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
