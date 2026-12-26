import fs from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { defaultConfig, normalizeConfig, decodePreset } from "./config.mjs";
import { compileArtifacts } from "./artifacts.mjs";
import {
  root,
  wrapperName,
  configName,
  viteConfigFiles,
  directPluginFallback,
  nonViteFallback,
  hash,
  json,
  read,
  readOptionalFile,
  readOwnPackageJson,
} from "./fs-utils.mjs";

const isCompatibleDependencySpec = (spec, targetVersion) => {
  if (typeof spec !== "string") return false;
  if (
    [
      targetVersion,
      `^${targetVersion}`,
      `~${targetVersion}`,
      `>=${targetVersion}`,
      "*",
      "latest",
    ].includes(spec)
  )
    return true;
  return /^(?:file:|workspace:|link:|portal:|patch:|git\+|github:|https?:\/\/)|\.tgz$/.test(
    spec,
  );
};

async function detectNonNpmWorkspace(startDir, localPkg) {
  if (localPkg?.packageManager && !localPkg.packageManager.startsWith("npm@")) {
    return {
      manager: localPkg.packageManager.split("@")[0] || "non-npm",
      source: `packageManager (${localPkg.packageManager})`,
    };
  }
  const lockfiles = [
    ["pnpm-lock.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["bun.lockb", "bun"],
  ];
  let dir = path.resolve(startDir);
  while (true) {
    for (const [lockfile, manager] of lockfiles) {
      const candidate = path.join(dir, lockfile);
      const stat =
        dir === startDir
          ? await fs.lstat(candidate).catch(() => null)
          : await fs.stat(candidate).catch(() => null);
      if (stat) {
        return {
          manager,
          source: path.relative(startDir, candidate) || lockfile,
        };
      }
    }
    if (dir !== startDir) {
      const ancestorPkgText = await readOptionalFile(
        path.join(dir, "package.json"),
      );
      if (ancestorPkgText !== null) {
        try {
          const ancestorPkg = JSON.parse(ancestorPkgText);
          if (
            ancestorPkg?.packageManager &&
            !ancestorPkg.packageManager.startsWith("npm@")
          ) {
            return {
              manager: ancestorPkg.packageManager.split("@")[0] || "non-npm",
              source: `${path.relative(startDir, dir) || "."}/package.json (${ancestorPkg.packageManager})`,
            };
          }
        } catch {
          // Ignore malformed ancestor manifests outside cwd.
        }
      }
    }
    const gitMarker = await fs.lstat(path.join(dir, ".git")).catch(() => null);
    const parent = path.dirname(dir);
    if (gitMarker || parent === dir) break;
    dir = parent;
  }
  return null;
}

const installHint = (manager, version) => {
  if (manager === "pnpm") return `pnpm add -D tw-fade@${version}`;
  if (manager === "yarn") return `yarn add -D tw-fade@${version}`;
  if (manager === "bun") return `bun add -d tw-fade@${version}`;
  return `npm install -D tw-fade@${version}`;
};

export async function runUndo(values) {
  const packageText = await read("package.json");
  if (!packageText) throw new Error("Run init --undo from the Vite app directory");
  const pkg = JSON.parse(packageText);
  const receipt = pkg.twFade?.integration;
  if (!receipt || receipt.format !== "tw-fade-vite-v1") {
    console.log("No tw-fade init setup found in package.json. No files changed.");
    return;
  }
  const wrapper = await read(wrapperName);
  if (wrapper !== null && hash(wrapper) !== receipt.files?.[wrapperName]) {
    throw new Error(
      `${wrapperName} has local edits. Preserve them and compare the helper with the installed version before undoing setup. No files changed.`,
    );
  }
  for (const [name, expectedScript] of Object.entries(
    receipt.installedScripts ?? {},
  )) {
    if (pkg.scripts?.[name] !== expectedScript) {
      throw new Error(
        `${name} script was edited after init (${pkg.scripts?.[name] ?? "missing"}). Restore scripts manually; no files changed.`,
      );
    }
  }

  const actions = [];
  if (Object.keys(receipt.originalScripts ?? {}).length) {
    actions.push("restore package.json scripts");
  }
  actions.push("remove package.json twFade integration metadata");
  if (wrapper !== null) actions.push(`remove ${wrapperName}`);
  const hasConfig = (await read(configName)) !== null;

  console.log("Detected tw-fade init setup.");
  console.log("Plan:\n" + actions.map((item) => "  " + item).join("\n"));
  if (hasConfig) console.log(`Preserve user-owned ${configName}.`);

  if (values["dry-run"]) return;
  if (!values.yes) {
    if (!process.stdin.isTTY) {
      console.log("No files changed. Re-run with --yes to apply.");
      process.exitCode = 2;
      return;
    }
    const terminal = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const answer = await terminal.question("Revert this setup? [y/N] ");
    terminal.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("No files changed.");
      process.exitCode = 2;
      return;
    }
  }

  const [currentPackage, currentWrapper] = await Promise.all([
    read("package.json"),
    read(wrapperName),
  ]);
  const setupChanged = currentPackage !== packageText || currentWrapper !== wrapper;
  if (setupChanged) {
    throw new Error(
      `package.json or ${wrapperName} changed during undo. Review the changes and try again. No files changed.`,
    );
  }

  const nextPkg = structuredClone(pkg);
  nextPkg.scripts = { ...nextPkg.scripts, ...receipt.originalScripts };
  if (nextPkg.twFade) {
    delete nextPkg.twFade.integration;
    if (Object.keys(nextPkg.twFade).length === 0) delete nextPkg.twFade;
  }
  await fs.writeFile(path.join(root, "package.json"), json(nextPkg));
  if (wrapper !== null) await fs.rm(path.join(root, wrapperName));
  console.log("Reverted tw-fade init setup.");
}

export async function runInit(values) {
  if (values.undo) {
    await runUndo(values);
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
      `Automatic setup supports Vite client-side HTML apps only. ${nonViteFallback} No project files changed.`,
    );

  const own = await readOwnPackageJson();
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
  const hasCompatibleDeclaration = isCompatibleDependencySpec(
    declaredDependency,
    own.version,
  );
  const receipt = pkg.twFade?.integration;
  if (receipt && receipt.format !== "tw-fade-vite-v1")
    throw new Error("Unrecognized init ownership receipt");
  const hasOwnedDeclaration =
    receipt?.version === own.version &&
    receipt.dependency === declaredDependency;
  const needsDependency =
    Boolean(values["package-source"]) ||
    !declaredDependency ||
    !(hasCompatibleDeclaration || hasOwnedDeclaration) ||
    installed?.version !== own.version ||
    !installed?.exports?.["./vite"];

  const nonNpm = await detectNonNpmWorkspace(root, pkg);
  if (nonNpm && needsDependency) {
    throw new Error(
      `Detected ${nonNpm.manager} workspace (${nonNpm.source}); automatic npm installation was skipped. Run \`${installHint(nonNpm.manager, own.version)}\` first (or ${directPluginFallback}) No files changed.`,
    );
  }

  if (!(await read("index.html")))
    throw new Error(
      `Expected a root index.html; custom roots are not supported by automatic setup. ${directPluginFallback} No files changed.`,
    );
  if (
    pkg.twFade !== undefined &&
    (pkg.twFade === null ||
      typeof pkg.twFade !== "object" ||
      Array.isArray(pkg.twFade))
  )
    throw new Error("Unrecognized twFade package metadata; no files changed");

  const choices = [];
  for (const file of viteConfigFiles)
    if ((await read(file)) !== null) choices.push(file);
  if (choices.length > 1 || choices.some((file) => /\.c[jt]s$/.test(file)))
    throw new Error(
      `Ambiguous or unsupported Vite config; no files changed. ${directPluginFallback}`,
    );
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
  const originalScripts = {};
  const installedScripts = {};
  for (const [name, expected] of [
    [
      "dev",
      /^vite(?:\s+(?:dev|serve))?(?:\s+(?:--[A-Za-z-]+(?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?|-[A-Za-z](?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?))*$/,
    ],
    [
      "build",
      /^(?:(?:vue-)?tsc(?:\s+(?:-b|--noEmit)(?:\s+--[A-Za-z-]+)*)?\s*&&\s*)?vite\s+build(?:\s+(?:--[A-Za-z-]+(?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?|-[A-Za-z](?:[= ][A-Za-z0-9.:/_][A-Za-z0-9.:/_-]*)?))*$/,
    ],
  ]) {
    const current = pkg.scripts?.[name];
    if (receipt && current !== receipt.installedScripts?.[name])
      throw new Error(
        `${name} was edited after init. Compare it with twFade.integration.installedScripts in package.json and preserve local changes. No files changed.`,
      );
    const original = receipt ? receipt.originalScripts[name] : current;
    if (
      !original ||
      !expected.test(original) ||
      /(?:^|\s)(?:--config|-c)(?:$|[=\s])/.test(original)
    )
      throw new Error(
        `Unsupported ${name} script. Automatic setup will not rewrite custom shell commands. ${directPluginFallback}`,
      );
    originalScripts[name] = original;
    installedScripts[name] = original + " --config ./" + wrapperName;
  }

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
  console.log(`Detected ${nonNpm?.manager ?? "npm"} + Vite HTML app.`);
  if (changed.length) {
    console.log("Plan:\n" + changed.map((file) => "  " + file).join("\n"));
  }
  console.log("Profiles:");
  for (const profile of artifacts.profiles)
    console.log(
      `  ${profile.className}: ${profile.axis === "x" ? "horizontal" : "vertical"}, ${profile.strength}px, ${profile.progressive ? "progressive" : "standard"}`,
    );
  console.log(
    "Preserve original Vite config, HTML entry and application components.",
  );
  console.log(
    "Generate precompiled blur CSS during normal dev and build commands.",
  );
  if (!changed.length) {
    console.log("Already configured. No files changed.");
    return;
  }
  if (values["dry-run"]) return;
  if (!values.yes) {
    if (!process.stdin.isTTY) {
      console.log("No files changed. Re-run with --yes to apply.");
      process.exitCode = 2;
      return;
    }
    const terminal = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const answer = await terminal.question("Apply this setup? [y/N] ");
    terminal.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("No files changed.");
      process.exitCode = 2;
      return;
    }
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
  console.log("Run your app's dev or build script to generate the stylesheet.");
  console.log(
    "Add an outer fade-blur-frame and an inner fade-blur-scroll with one profile class:",
  );
  console.log(
    "  " + artifacts.profiles.map((profile) => profile.className).join(", "),
  );
  if (artifacts.profiles.some((profile) => profile.axis === "x")) {
    console.log('Set dir="ltr" or dir="rtl" on each horizontal .fade-blur-frame.');
  }
  console.log(
    "Use --fade-blur-corner-radius on the frame; size the inner scroller with your CSS.",
  );
}
