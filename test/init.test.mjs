import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { encodePreset, decodePreset } from "tw-fade/presets";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = path.join(root, "src/init/cli.mjs");
const version = JSON.parse(
  await fs.readFile(path.join(root, "package.json")),
).version;
const execute = promisify(execFile);

async function project(t, scripts = { dev: "vite", build: "vite build" }) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-init-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  await fs.mkdir(path.join(directory, "node_modules"));
  await fs.symlink(root, path.join(directory, "node_modules/tw-fade"), "dir");
  await fs.writeFile(
    path.join(directory, "package.json"),
    JSON.stringify({
      name: "consumer",
      private: true,
      type: "module",
      scripts,
      devDependencies: { vite: "^8.0.0", "tw-fade": version },
    }),
  );
  await fs.writeFile(
    path.join(directory, "index.html"),
    '<!doctype html><html><body><input aria-label="Search"></body></html>',
  );
  await fs.writeFile(
    path.join(directory, "vite.config.mjs"),
    'export default { base: "/app/" };\n',
  );
  return directory;
}
const run = (directory, ...args) =>
  execute(process.execPath, [cli, ...args], { cwd: directory });
async function snapshot(directory) {
  const files = (await fs.readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [
        file,
        await fs.readFile(path.join(directory, file), "utf8"),
      ]),
    ),
  );
}

test("init previews without writing, preserves app files, and is repeatable with defaults", async (t) => {
  const directory = await project(t);
  const before = await snapshot(directory);
  await run(directory, "init", "--dry-run");
  assert.deepEqual(await snapshot(directory), before);
  await run(directory, "init", "--yes");
  const installed = await snapshot(directory);
  assert.equal(installed["index.html"], before["index.html"]);
  assert.equal(installed["vite.config.mjs"], before["vite.config.mjs"]);
  assert.equal(installed["tw-fade.config.json"], undefined);
  assert.ok(installed["tw-fade.vite.mjs"]);
  const pkg = JSON.parse(installed["package.json"]);
  assert.match(pkg.scripts.dev, /--config/);
  assert.equal(pkg.twFade.integration.dependency, version);
  await run(directory, "init", "--yes");
  assert.deepEqual(await snapshot(directory), installed);
  const exported = await run(directory, "preset");
  assert.deepEqual(decodePreset(exported.stdout.trim()).profiles.default, {
    axis: "y",
    strength: 3,
    progressive: false,
  });
});

test("init preserves edited helper files and refuses custom shell scripts", async (t) => {
  const directory = await project(t);
  await run(directory, "init", "--yes");
  await fs.appendFile(
    path.join(directory, "tw-fade.vite.mjs"),
    '\nvoid "local edit";\n',
  );
  const edited = await snapshot(directory);
  await assert.rejects(run(directory, "init", "--yes"), /local edits/);
  assert.deepEqual(await snapshot(directory), edited);
  const custom = await project(t, {
    dev: "vite",
    build: "echo custom && vite build",
  });
  const before = await snapshot(custom);
  await assert.rejects(
    run(custom, "init", "--yes"),
    /Unsupported build script/,
  );
  assert.deepEqual(await snapshot(custom), before);
});

test("preset import retains progressive stops and does not overwrite existing settings", async (t) => {
  const directory = await project(t);
  const config = {
    version: 1,
    profiles: {
      reading: { axis: "y", strength: 6, progressive: { stops: 12 } },
    },
  };
  await run(directory, "init", "--yes", "--preset", encodePreset(config));
  assert.deepEqual(
    JSON.parse(await fs.readFile(path.join(directory, "tw-fade.config.json"))),
    config,
  );
  const before = await snapshot(directory);
  await assert.rejects(
    run(
      directory,
      "init",
      "--yes",
      "--preset",
      encodePreset({ version: 1, profiles: { default: {} } }),
    ),
    /user-owned/,
  );
  assert.deepEqual(await snapshot(directory), before);
});

test("preset decoding rejects executable or unsupported configuration", () => {
  for (const profiles of [
    { default: { progressive: { stops: 13 } } },
    { "none-y": {} },
    { default: { strength: null } },
    { default: { url: "https://example.invalid/script.js" } },
  ])
    assert.throws(() => encodePreset({ version: 1, profiles }));
  assert.throws(() => decodePreset("tf1." + "a".repeat(4096)));
  assert.throws(() => decodePreset("tf1.!!!"));
});

test("cli prints usage on bare invocation and help flags and rejects unknown commands", async (t) => {
  const directory = await project(t);
  const before = await snapshot(directory);
  for (const args of [
    [],
    ["--help"],
    ["-h"],
    ["init", "--help"],
    ["preset", "-h"],
    ["check", "--help"],
  ]) {
    const { stdout } = await run(directory, ...args);
    assert.match(stdout, /tw-fade/);
  }
  await assert.rejects(run(directory, "unknown"), /Unknown command: unknown/);
  assert.deepEqual(await snapshot(directory), before);
});

test("init accepts common Vite dev and TypeScript build scripts and rejects config flags", async (t) => {
  for (const scripts of [
    {
      dev: "vite dev --port=5173 -l info",
      build: "tsc -b && vite build --sourcemap",
    },
    {
      dev: "vite --host 127.0.0.1",
      build: "vue-tsc -b --force && vite build -m production",
    },
  ]) {
    const directory = await project(t, scripts);
    await run(directory, "init", "--yes");
    const pkg = JSON.parse(
      await fs.readFile(path.join(directory, "package.json"), "utf8"),
    );
    assert.equal(pkg.scripts.dev, `${scripts.dev} --config ./tw-fade.vite.mjs`);
    assert.equal(
      pkg.scripts.build,
      `${scripts.build} --config ./tw-fade.vite.mjs`,
    );
  }

  for (const scripts of [
    { dev: "vite -c custom.config.mjs", build: "vite build" },
    { dev: "vite", build: "vite build --config=custom.config.mjs" },
    { dev: "vite --port=-p", build: "vite build" },
  ]) {
    const directory = await project(t, scripts);
    await assert.rejects(
      run(directory, "init", "--yes"),
      /Unsupported (?:dev|build) script/,
    );
  }
});

test("init preserves tarball, file:, and workspace dependency declarations when installed version matches, and omits empty Plan on repeat", async (t) => {
  for (const spec of ["file:../tw-fade-0.11.0.tgz", "workspace:*", `>=${version}`]) {
    const directory = await project(t);
    const pkgPath = path.join(directory, "package.json");
    const pkg = JSON.parse(await fs.readFile(pkgPath, "utf8"));
    pkg.devDependencies["tw-fade"] = spec;
    await fs.writeFile(pkgPath, JSON.stringify(pkg));

    const first = await run(directory, "init", "--yes");
    assert.match(first.stdout, /Plan:\n/);
    assert.equal(first.stdout.includes("tw-fade dependency:"), false);
    const updated = JSON.parse(await fs.readFile(pkgPath, "utf8"));
    assert.equal(updated.devDependencies["tw-fade"], spec);
    assert.equal(updated.twFade.integration.dependency, spec);

    const repeat = await run(directory, "init", "--yes");
    assert.equal(repeat.stdout.includes("Plan:"), false);
    assert.match(repeat.stdout, /Already configured\. No files changed\./);
  }

  const stale = await project(t);
  const stalePkgPath = path.join(stale, "package.json");
  const stalePkg = JSON.parse(await fs.readFile(stalePkgPath, "utf8"));
  stalePkg.devDependencies["tw-fade"] = "^0.10.0";
  await fs.writeFile(stalePkgPath, JSON.stringify(stalePkg));
  const dry = await run(stale, "init", "--dry-run");
  assert.match(dry.stdout, /tw-fade dependency:/);
});

test("init detects parent workspace lockfiles, exits 2 without --yes, supports vite serve / tsc --noEmit / --undo / --version", async (t) => {
  const ver = await run(root, "--version");
  assert.equal(ver.stdout.trim(), version);

  // Non-TTY without --yes exits 2 with explicit no-change output
  const nonTty = await project(t);
  await assert.rejects(run(nonTty, "init"), (err) => {
    assert.equal(err.code, 2);
    assert.match(err.stdout, /No files changed\. Re-run with --yes/);
    return true;
  });

  // Workspace lockfile in parent dir blocks when install needed, succeeds when pre-installed
  const wsRoot = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-ws-"));
  t.after(() => fs.rm(wsRoot, { recursive: true, force: true }));
  await fs.writeFile(path.join(wsRoot, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
  const appDir = path.join(wsRoot, "apps", "web");
  await fs.mkdir(path.join(appDir, "node_modules"), { recursive: true });
  await fs.symlink(root, path.join(appDir, "node_modules/tw-fade"), "dir");
  await fs.writeFile(path.join(appDir, "index.html"), "<!doctype html><html><body></body></html>");
  await fs.writeFile(path.join(appDir, "vite.config.mjs"), "export default {};\n");
  await fs.writeFile(
    path.join(appDir, "package.json"),
    JSON.stringify({
      name: "ws-web",
      private: true,
      type: "module",
      scripts: { dev: "vite serve", build: "tsc --noEmit && vite build" },
      devDependencies: { vite: "^8.0.0" },
    }),
  );
  await assert.rejects(
    run(appDir, "init", "--yes"),
    /Detected pnpm workspace.*pnpm add -D tw-fade.*twFade\(\)/,
  );

  // Install workspace:* spec -> init succeeds and --undo cleanly reverts while preserving config
  await fs.writeFile(
    path.join(appDir, "package.json"),
    JSON.stringify({
      name: "ws-web",
      private: true,
      type: "module",
      scripts: { dev: "vite serve", build: "tsc --noEmit && vite build" },
      devDependencies: { vite: "^8.0.0", "tw-fade": "workspace:*" },
    }),
  );
  await fs.writeFile(
    path.join(appDir, "tw-fade.config.json"),
    JSON.stringify({ version: 1, profiles: { default: { axis: "y", strength: 4 } } }),
  );
  await run(appDir, "init", "--yes");
  const applied = JSON.parse(await fs.readFile(path.join(appDir, "package.json"), "utf8"));
  assert.equal(applied.scripts.dev, "vite serve --config ./tw-fade.vite.mjs");
  assert.equal(applied.scripts.build, "tsc --noEmit && vite build --config ./tw-fade.vite.mjs");

  await run(appDir, "init", "--undo", "--yes");
  const reverted = JSON.parse(await fs.readFile(path.join(appDir, "package.json"), "utf8"));
  assert.equal(reverted.scripts.dev, "vite serve");
  assert.equal(reverted.scripts.build, "tsc --noEmit && vite build");
  assert.equal(reverted.twFade, undefined);
  assert.equal(
    await fs.stat(path.join(appDir, "tw-fade.vite.mjs")).catch(() => null),
    null,
  );
  assert.ok(await fs.stat(path.join(appDir, "tw-fade.config.json")));

  // Refusals guide SSR & custom-script users to exact fallback paths
  const nextApp = await project(t);
  const nextPkg = JSON.parse(await fs.readFile(path.join(nextApp, "package.json"), "utf8"));
  nextPkg.devDependencies.next = "15.0.0";
  await fs.writeFile(path.join(nextApp, "package.json"), JSON.stringify(nextPkg));
  await assert.rejects(run(nextApp, "init", "--yes"), /tw-fade generate --help/);
});
