#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import {
  defaultConfig,
  normalizeConfig,
  encodePreset,
  decodePreset,
} from "./config.mjs";
import { compileArtifacts } from "./artifacts.mjs";
const root = process.cwd();
const wrapperName = "tw-fade.vite.mjs";
const configName = "tw-fade.config.json";
const hash = (value) => createHash("sha256").update(value).digest("hex");
async function read(file) {
  const target = path.join(root, file),
    stat = await fs.lstat(target).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
  if (!stat) return null;
  if (stat.isSymbolicLink() || !stat.isFile())
    throw new Error(`Refusing to replace or follow ${file}`);
  return fs.readFile(target, "utf8");
}
const json = (value) => JSON.stringify(value, null, 2) + "\n";
async function projectConfiguration() {
  const input = await read(configName);
  if (input !== null) return normalizeConfig(JSON.parse(input));
  const packageText = await read("package.json");
  const receipt =
    packageText === null ? null : JSON.parse(packageText).twFade?.integration;
  const wrapper = await read(wrapperName);
  if (
    receipt?.format !== "tw-fade-vite-v1" ||
    wrapper === null ||
    hash(wrapper) !== receipt.files?.[wrapperName]
  )
    throw new Error(
      "No settings file or verified default setup. Inline plugin options must be read from your Vite config.",
    );
  return defaultConfig();
}
async function main() {
  const command = process.argv[2];
  if (!command || command === "--help" || command === "-h") {
    console.log(
      "tw-fade init [--yes] [--dry-run] [--preset tf1.…]\ntw-fade preset [--decode tf1.…]\ntw-fade check\n\nVite setup supports npm client-side HTML apps.\nFor other build systems: tw-fade generate --help",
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
      preset: { type: "string" },
      decode: { type: "string" },
      "package-source": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    const usage = {
      init: "Usage: tw-fade init [--yes] [--dry-run] [--preset tf1.…]\n\nConfigure an npm + Vite client-side HTML app to generate blur CSS and SVG banks.",
      preset:
        "Usage: tw-fade preset [--decode tf1.…]\n\nExport the current tw-fade configuration as a preset code, or decode one to JSON.",
      check:
        "Usage: tw-fade check\n\nValidate tw-fade.config.json or verified installer defaults and compile their assets.",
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
    const config = await projectConfiguration();
    const result = await compileArtifacts(config);
    console.log(
      `Valid file or installer-default configuration: ${result.profiles.map((p) => p.className).join(", ")}. Run your normal dev or build command to generate assets.`,
    );
    return;
  }
  const packageText = await read("package.json");
  if (!packageText) throw new Error("Run init from the Vite app directory");
  const pkg = JSON.parse(packageText);
  const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };
  if (
    !dependencies.vite ||
    ["next", "nuxt", "@sveltejs/kit", "astro"].some(
      (name) => dependencies[name],
    )
  )
    throw new Error(
      "Automatic setup supports Vite client-side HTML apps only. No project files changed.",
    );
  if (pkg.packageManager && !pkg.packageManager.startsWith("npm@"))
    throw new Error("Automatic setup supports npm projects only");
  for (const file of ["pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"])
    if ((await read(file)) !== null)
      throw new Error(
        "Found another package-manager lockfile; no files changed",
      );
  if (!(await read("index.html")))
    throw new Error(
      "Expected a root index.html; custom roots are not supported by automatic setup",
    );
  if (
    pkg.twFade !== undefined &&
    (pkg.twFade === null ||
      typeof pkg.twFade !== "object" ||
      Array.isArray(pkg.twFade))
  )
    throw new Error("Unrecognized twFade package metadata; no files changed");
  const receipt = pkg.twFade?.integration;
  if (receipt && receipt.format !== "tw-fade-vite-v1")
    throw new Error("Unrecognized init ownership receipt");
  const choices = [];
  for (const file of [
    "vite.config.mjs",
    "vite.config.js",
    "vite.config.ts",
    "vite.config.mts",
    "vite.config.cjs",
    "vite.config.cts",
  ])
    if ((await read(file)) !== null) choices.push(file);
  if (choices.length > 1 || choices.some((file) => /\.c[jt]s$/.test(file)))
    throw new Error("Ambiguous or unsupported Vite config; no files changed");
  const originalConfig = choices[0];
  const wrapper = `import { mergeConfig } from 'vite';\nimport twFade from 'tw-fade/vite';\n${originalConfig ? `import original from './${originalConfig}';` : "const original = {};"}\n\nexport default async function (environment) {\n  const supplied = await original;\n  const resolved = typeof supplied === 'function' ? await supplied(environment) : supplied;\n  return mergeConfig(resolved, { plugins: [twFade()] });\n}\n`;
  const previousWrapper = await read(wrapperName);
  if (
    previousWrapper !== null &&
    (!receipt || hash(previousWrapper) !== receipt.files?.[wrapperName])
  )
    throw new Error(
      "The integration file is not owned or has local edits. No files changed.",
    );
  const configText = await read(configName);
  const config =
    configText !== null
      ? normalizeConfig(JSON.parse(configText))
      : values.preset
        ? decodePreset(values.preset)
        : defaultConfig();
  if (
    configText !== null &&
    values.preset &&
    JSON.stringify(config) !== JSON.stringify(decodePreset(values.preset))
  )
    throw new Error(
      "Existing configuration is user-owned. Edit it explicitly; init will not overwrite it.",
    );
  const artifacts = await compileArtifacts(config);
  const originalScripts = {},
    installedScripts = {};
  for (const [name, expected] of [
    [
      "dev",
      /^vite(?:\s+dev)?(?:\s+(?:--[A-Za-z-]+(?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?|-[A-Za-z](?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?))*$/,
    ],
    [
      "build",
      /^(?:(?:vue-)?tsc(?:\s+-b(?:\s+--[A-Za-z-]+)*)?\s*&&\s*)?vite\s+build(?:\s+(?:--[A-Za-z-]+(?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?|-[A-Za-z](?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?))*$/,
    ],
  ]) {
    const current = pkg.scripts?.[name];
    if (receipt && current !== receipt.installedScripts?.[name])
      throw new Error(`${name} was edited after init; no files changed`);
    const original = receipt ? receipt.originalScripts[name] : current;
    if (
      !original ||
      !expected.test(original) ||
      /(?:^|\s)(?:--config|-c)(?:$|[=\s])/.test(original)
    )
      throw new Error(
        `Unsupported ${name} script. Automatic setup will not rewrite custom shell commands.`,
      );
    originalScripts[name] = original;
    installedScripts[name] = original + " --config ./" + wrapperName;
  }
  const own = JSON.parse(
    await fs.readFile(new URL("../../package.json", import.meta.url)),
  );
  let installed = null;
  try {
    const installedPath = createRequire(
      path.join(root, "package.json"),
    ).resolve("tw-fade/package.json");
    installed = JSON.parse(await fs.readFile(installedPath, "utf8"));
  } catch (error) {
    if (
      !["MODULE_NOT_FOUND", "ERR_PACKAGE_PATH_NOT_EXPORTED"].includes(
        error.code,
      )
    )
      throw error;
  }
  const declaredDependency = dependencies["tw-fade"];
  const hasCompatibleDeclaration = [
    own.version,
    `^${own.version}`,
    `~${own.version}`,
  ].includes(declaredDependency);
  const hasOwnedDeclaration =
    receipt?.version === own.version &&
    receipt.dependency === declaredDependency;
  const needsDependency =
    !dependencies["tw-fade"] ||
    !(hasCompatibleDeclaration || hasOwnedDeclaration) ||
    installed?.version !== own.version ||
    !installed?.exports?.["./vite"];
  const dependencyScope = Object.hasOwn(pkg.dependencies ?? {}, "tw-fade")
    ? "--save-prod"
    : "--save-dev";
  const nextReceipt = {
    format: "tw-fade-vite-v1",
    version: own.version,
    originalScripts,
    installedScripts,
    dependency: declaredDependency,
    files: { [wrapperName]: hash(wrapper) },
  };
  const writes = new Map([[wrapperName, wrapper]]);
  if (configText === null && values.preset)
    writes.set(configName, json(config));
  const changed = [];
  if (JSON.stringify(pkg.twFade?.integration) !== JSON.stringify(nextReceipt))
    changed.push("package.json twFade integration metadata");
  for (const [file, content] of writes)
    if ((await read(file)) !== content) changed.push(file);
  if (
    Object.entries(installedScripts).some(
      ([name, value]) => pkg.scripts[name] !== value,
    )
  )
    changed.push("package.json scripts");
  if (needsDependency)
    changed.push(
      `tw-fade dependency: ${installed?.version ?? "not installed"} → ${own.version}`,
    );
  console.log("Detected npm + Vite HTML app.");
  console.log("Plan:\n" + changed.map((file) => "  " + file).join("\n"));
  console.log("Profiles:");
  for (const profile of artifacts.profiles)
    console.log(
      `  ${profile.className}: ${profile.axis === "x" ? "horizontal" : "vertical"}, ${profile.strength}px, ${profile.progressive ? `progressive / ${profile.progressive.stops} stops` : "standard"}`,
    );
  console.log(
    "Preserve original Vite config, HTML entry and application components.",
  );
  console.log(
    "Generate CSS/assets and inject one SVG bank during normal dev and build commands.",
  );
  if (!changed.length) {
    console.log("Already configured. No files changed.");
    return;
  }
  if (values["dry-run"]) return;
  if (!values.yes) {
    if (!process.stdin.isTTY) {
      console.log("Review the plan, then run again with --yes.");
      return;
    }
    const terminal = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const answer = await terminal.question("Apply this setup? [y/N] ");
    terminal.close();
    if (!/^y(es)?$/i.test(answer.trim())) return;
  }
  if (needsDependency) {
    const spec = values["package-source"] ?? `tw-fade@${own.version}`;
    console.log("Installing the build dependency…");
    execFileSync(
      process.platform === "win32" ? "npm.cmd" : "npm",
      [
        "install",
        dependencyScope,
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--",
        spec,
      ],
      { cwd: root, stdio: "inherit" },
    );
  }
  const latest = JSON.parse(await read("package.json"));
  const changedMetadata =
    JSON.stringify(latest.twFade) !== JSON.stringify(pkg.twFade);
  const changedWrapper = (await read(wrapperName)) !== previousWrapper;
  const changedSettings = (await read(configName)) !== configText;
  if (changedMetadata || changedWrapper || changedSettings) {
    throw new Error(
      "Project files changed during initialization. Integration was not written; npm may already have installed the dependency.",
    );
  }
  if (
    Object.keys(installedScripts).some(
      (name) => latest.scripts?.[name] !== pkg.scripts?.[name],
    )
  )
    throw new Error(
      "Scripts changed during initialization; project integration was not written",
    );
  latest.scripts = { ...latest.scripts, ...installedScripts };
  nextReceipt.dependency =
    latest.dependencies?.["tw-fade"] ?? latest.devDependencies?.["tw-fade"];
  latest.twFade = { ...latest.twFade, integration: nextReceipt };
  for (const [file, content] of writes)
    if ((await read(file)) !== content)
      await fs.writeFile(path.join(root, file), content);
  if (JSON.stringify(latest) !== JSON.stringify(pkg) || needsDependency)
    await fs.writeFile(path.join(root, "package.json"), json(latest));
  console.log(
    "Ready. Run npm run dev or npm run build. No SVG paste step is needed.",
  );
  console.log(
    "Add an outer fade-blur-frame and an inner fade-blur-scroll with one profile class:",
  );
  console.log(
    "  " + artifacts.profiles.map((profile) => profile.className).join(", "),
  );
  console.log(
    "Use --fade-blur-corner-radius on the frame; size the inner scroller with your CSS.",
  );
}
main().catch((error) => {
  console.error("tw-fade: " + error.message);
  process.exitCode = 1;
});
