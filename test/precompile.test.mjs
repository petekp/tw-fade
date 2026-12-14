import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { compileArtifacts } from "../src/init/artifacts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = path.join(root, "src/init/cli.mjs");
const prepare = path.join(root, "src/blur/prepare.mjs");
const execute = promisify(execFile);

test("compileArtifacts emits unified compositor band rules, scopes animation to bands, and validates profile limits", async () => {
  const result = await compileArtifacts({
    version: 1,
    profiles: {
      default: { axis: "y", strength: 4 },
      duplicate: { axis: "y", strength: 4 },
      reading: { axis: "y", strength: 6, progressive: true },
      rail: { axis: "x", strength: 3 },
      inert: { axis: "y", strength: 0, progressive: true },
    },
  }).catch(() => null);
  assert.equal(result, null, "more than 4 profiles must be rejected");

  const valid = await compileArtifacts({
    version: 1,
    profiles: {
      default: { axis: "y", strength: 4 },
      reading: { axis: "y", strength: 6, progressive: true },
      rail: { axis: "x", strength: 3 },
      inert: { axis: "y", strength: 0, progressive: true },
    },
  });

  assert.match(valid.cssFileName, /^blur-[a-f0-9]{16}\.css$/);
  assert.equal(valid.profiles.length, 4);
  assert.deepEqual([...valid.files.keys()].sort(), [valid.cssFileName, "manifest.json"].sort());

  const manifest = JSON.parse(valid.files.get("manifest.json"));
  assert.equal(manifest.stylesheet, valid.cssFileName);
  assert.equal(manifest.configHash, valid.configHash);

  const blurCss = await fs.readFile(new URL("../src/blur.css", import.meta.url), "utf8");
  assert.equal(blurCss.includes("anchor-name:"), false);
  const stylesheet = valid.files.get(valid.cssFileName);
  assert.equal(/\.svg|data:image\/png/i.test(stylesheet), false);
  assert.match(stylesheet, /backdrop-filter:\s*blur\(calc\(var\(--tw-band-strength\) \* var\(--tw-band-factor, 1\)\)\)/);
  assert.match(stylesheet, /var\(--tw-fade-onset, 8\)/);
  assert.match(stylesheet, /--tw-band-strength:4px/);
  assert.match(stylesheet, /--tw-band-inner:""/);
  assert.match(stylesheet, /&::before,&::after,& > \.fade-blur-layer::before,& > \.fade-blur-layer::after,& > \.fade-blur-scroll::before,& > \.fade-blur-scroll::after\{\s*--tw-band-leading:var\(--tw-fade-t\)/);
  assert.match(stylesheet, /:where\(\.fade-blur-frame > :nth-child\(1 of :where\(:not\(\.fade-blur-surface\)\)\)\) \{[\s\S]*--tw-fade-travel:\s*inherit;/);
  assert.match(stylesheet, /:where\(&\.fade-blur-frame > :nth-child\(1 of :where\(:not\(\.fade-blur-surface\)\)\):not\(\.fade-blur-scroll\)\)\s*\{\s*backdrop-filter:\s*opacity\(1\);\s*\}/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-layer:nth-child\(4 of \.fade-blur-layer\)/);
  assert.match(stylesheet, /:dir\(rtl\)/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-always/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-none/);
  assert.match(stylesheet, /\.fade-blur-frame:has\(> \.fade-blur-scroll\.fade-blur-inert\)\{--tw-band-content:none;--tw-band-inner:none;--tw-band-layer-display:none\}/);
});

test("tw-fade generate writes owned assets, protects local edits, refuses symlinks, and prunes legacy assets", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-gen-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const outDir = path.join(tmp, "out");

  await execute(process.execPath, [
    cli,
    "generate",
    "--out",
    outDir,
    "--strength",
    "4",
  ]);
  const initialFiles = (await fs.readdir(outDir)).sort();
  assert.deepEqual(
    initialFiles,
    ["blur.css", "tw-fade-manifest.json"].sort(),
  );

  const legacyFiles = [
    ["native-0123456789abcdef.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"],
    ["filters.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"],
    ["filters.json", "{}\n"],
  ];
  const manifestPath = path.join(outDir, "tw-fade-manifest.json");
  const manifestData = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  for (const [name, content] of legacyFiles) {
    manifestData.files[name] = createHash("sha256").update(content).digest("hex");
    await fs.writeFile(path.join(outDir, name), content);
  }
  manifestData.files["native-0123456789abcdef.svg"] = createHash("sha256").update(legacyFiles[0][1]).digest("hex");
  await fs.writeFile(manifestPath, JSON.stringify(manifestData, null, 2) + "\n");
  await fs.writeFile(path.join(outDir, "native-0123456789abcdef.svg"), legacyFiles[0][1] + " ");
  await assert.rejects(
    execute(process.execPath, [prepare, "--out", outDir, "--strength", "4"]),
    /Refusing to overwrite local work in native-0123456789abcdef\.svg/,
  );
  await fs.writeFile(path.join(outDir, "native-0123456789abcdef.svg"), legacyFiles[0][1]);

  await execute(process.execPath, [
    prepare,
    "--out",
    outDir,
    "--strength",
    "8",
    "--progressive",
  ]);
  const updatedFiles = (await fs.readdir(outDir)).sort();
  assert.deepEqual(updatedFiles, ["blur.css", "tw-fade-manifest.json"]);

  await fs.appendFile(path.join(outDir, "blur.css"), "\n/* local edit */\n");
  await assert.rejects(
    execute(process.execPath, [prepare, "--out", outDir, "--strength", "8", "--progressive"]),
    /Refusing to overwrite local work in blur\.css/,
  );

  const symOut = path.join(tmp, "sym-out");
  await fs.mkdir(symOut, { recursive: true });
  const outside = path.join(tmp, "outside.css");
  await fs.writeFile(outside, "");
  await fs.symlink(outside, path.join(symOut, "blur.css"));
  await assert.rejects(
    execute(process.execPath, [prepare, "--out", symOut]),
    /Refusing to follow a symlink/,
  );
});

test("tw-fade check validates configuration and rejects directories without config or receipt", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-check-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));

  await assert.rejects(
    execute(process.execPath, [cli, "check"], { cwd: tmp }),
    /No settings file or verified default setup/,
  );

  await fs.writeFile(
    path.join(tmp, "tw-fade.config.json"),
    JSON.stringify({
      version: 1,
      profiles: { reading: { axis: "y", strength: 5, progressive: true } },
    }),
  );
  const { stdout } = await execute(process.execPath, [cli, "check"], { cwd: tmp });
  assert.match(stdout, /fade-blur-reading/);
});

test("tw-fade generate writes stylesheet-only blur.css idempotently", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-gen-css-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const outDir = path.join(tmp, "out");

  const args = [cli, "generate", "--out", outDir, "--strength", "5"];
  await execute(process.execPath, args);
  await execute(process.execPath, args);

  const files = (await fs.readdir(outDir)).sort();
  assert.deepEqual(files, ["blur.css", "tw-fade-manifest.json"]);

  const css = await fs.readFile(path.join(outDir, "blur.css"), "utf8");
  assert.equal(/\.svg|data:image\/png/i.test(css), false);
  assert.ok(css.includes("--tw-band-strength:5px"));
  assert.ok(css.includes(":where(.fade-blur-frame:has(> .fade-blur-scroll))"));
  assert.match(css, /min-inline-size:\s*0/);
});

test("tw-fade generate supports --config, refuses mixed config+flags, and tw-fade check --dist --json verifies HTML without SVG banks", async (t) => {
  const { normalizeConfig, encodePreset } = await import("tw-fade/presets");
  assert.throws(
    () => normalizeConfig({ version: 1, badKey: true, profiles: { default: {} } }),
    /Invalid configuration fields: badKey/,
  );
  const withSchema = normalizeConfig({
    $schema: "https://unpkg.com/tw-fade/tw-fade.config.schema.json",
    version: 1,
    profiles: { default: { axis: "y", strength: 4 }, rail: { axis: "x", strength: 3 } },
  });
  assert.equal("$schema" in withSchema, false);
  assert.equal(encodePreset({ $schema: "x", version: 1, profiles: { default: {} } }).startsWith("tf1."), true);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-check-dist-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const configPath = path.join(tmp, "tw-fade.config.json");
  await fs.writeFile(
    configPath,
    JSON.stringify({
      $schema: "https://unpkg.com/tw-fade/tw-fade.config.schema.json",
      version: 1,
      profiles: {
        default: { axis: "y", strength: 5 },
        rail: { axis: "x", strength: 4 },
      },
    }),
  );

  await assert.rejects(
    execute(process.execPath, [cli, "generate", "--out", path.join(tmp, "out"), "--strength", "6"], { cwd: tmp }),
    /Found tw-fade\.config\.json/,
  );

  const outDir = path.join(tmp, "public", "tw-fade");
  await execute(
    process.execPath,
    [cli, "generate", "--config", configPath, "--out", outDir],
    { cwd: tmp },
  );
  const manifest = JSON.parse(await fs.readFile(path.join(outDir, "tw-fade-manifest.json"), "utf8"));
  assert.deepEqual(
    manifest.profiles.map((p) => p.className).sort(),
    ["fade-blur-rail", "fade-blur-y"],
  );
  await fs.writeFile(
    path.join(outDir, "index.html"),
    '<!doctype html><html><head><link rel="stylesheet" href="./blur.css"></head><body><div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div></div></body></html>',
  );

  const okRun = await execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp });
  const okJson = JSON.parse(okRun.stdout);
  assert.equal(okJson.ok, true);
  assert.equal(okJson.checkedHtml, 1);
  assert.deepEqual(okJson.missingAssets, []);
  assert.deepEqual(okJson.errors, []);

  // Missing blur stylesheet link must fail check --dist --json
  await fs.writeFile(
    path.join(outDir, "index.html"),
    '<!doctype html><html><head></head><body><div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div></div></body></html>',
  );
  await assert.rejects(
    execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp }),
    (err) => {
      const res = JSON.parse(err.stdout);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
      return true;
    },
  );

  // Direct tw-fade/vite setup without config file passes check (including .cjs configs)
  const directDir = path.join(tmp, "direct");
  await fs.mkdir(directDir, { recursive: true });
  await fs.writeFile(path.join(directDir, "vite.config.cjs"), `const twFade = require("tw-fade/vite"); module.exports = { plugins: [twFade] };\n`);
  const directCheck = await execute(process.execPath, [cli, "check", "--json"], { cwd: directDir });
  assert.equal(JSON.parse(directCheck.stdout).mode, "direct-plugin");

  // Invalid tw-fade.config.json must fail check even if vite.config.* uses direct tw-fade/vite
  await fs.writeFile(path.join(directDir, "tw-fade.config.json"), "{ invalid json");
  await assert.rejects(
    execute(process.execPath, [cli, "check", "--json"], { cwd: directDir }),
    (err) => {
      const res = JSON.parse(err.stdout);
      assert.equal(res.ok, false);
      assert.ok(res.errors.length > 0);
      return true;
    },
  );

  // Missing --dist directory must return structured JSON error when --json is set
  await assert.rejects(
    execute(process.execPath, [cli, "check", "--dist", "does-not-exist", "--json"], { cwd: tmp }),
    (err) => {
      const res = JSON.parse(err.stdout);
      assert.equal(res.ok, false);
      assert.match(res.errors[0], /Build output directory not found/);
      return true;
    },
  );

  // Arbitrary unknown root prefix must NOT silently resolve dist assets
  await fs.writeFile(
    path.join(outDir, "index.html"),
    '<!doctype html><html><head><link rel="stylesheet" href="/wrong-prefix/blur.css"></head><body><div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div></div></body></html>',
  );
  await assert.rejects(
    execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp }),
    (err) => {
      const res = JSON.parse(err.stdout);
      assert.equal(res.ok, false);
      assert.ok(res.missingAssets.some((entry) => entry.includes("/wrong-prefix/blur.css")));
      return true;
    },
  );
});

test("tw-fade check --dist enforces explicit dir=\"ltr\"|\"rtl\" on horizontal blur frames", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-check-dir-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const configPath = path.join(tmp, "tw-fade.config.json");
  await fs.writeFile(
    configPath,
    JSON.stringify({
      version: 1,
      profiles: {
        default: { axis: "y", strength: 4 },
        rail: { axis: "x", strength: 4 },
      },
    }),
  );
  const outDir = path.join(tmp, "dist");
  await execute(
    process.execPath,
    [cli, "generate", "--config", configPath, "--out", outDir],
    { cwd: tmp },
  );

  for (const [label, frameAttr, profileClass] of [
    ["missing dir on named horizontal profile", "", "fade-blur-rail"],
    ["dir=\"auto\" on horizontal profile", ' dir="auto"', "fade-blur-rail"],
    ["missing dir on fade-blur-x", "", "fade-blur-x"],
  ]) {
    await fs.writeFile(
      path.join(outDir, "index.html"),
      `<!doctype html><html><head><link rel="stylesheet" href="./blur.css"></head><body><div${frameAttr} class="fade-blur-frame"><div class="fade-blur-scroll ${profileClass}"></div></div></body></html>`,
    );
    await assert.rejects(
      execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp }),
      (err) => {
        const res = JSON.parse(err.stdout);
        assert.equal(res.ok, false, label);
        assert.ok(
          res.errors.some((msg) => msg.includes('dir="ltr"') && msg.includes(`.${profileClass}`)),
          `${label}: expected actionable dir error, got ${JSON.stringify(res.errors)}`,
        );
        return true;
      },
      label,
    );
  }

  for (const dirValue of ["ltr", "rtl", "RTL"]) {
    await fs.writeFile(
      path.join(outDir, "index.html"),
      `<!doctype html><html><head><link rel="stylesheet" href="./blur.css"></head><body><div dir="${dirValue}" class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-rail"></div></div></body></html>`,
    );
    const okRun = await execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp });
    assert.equal(JSON.parse(okRun.stdout).ok, true, `dir="${dirValue}" should pass`);
  }
});

test("check reports the built Vite profiles and requires the injected stylesheet on each entry", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-entries-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const assets = path.join(cwd, "dist/tw-fade");
  await fs.mkdir(assets, { recursive: true });
  await fs.writeFile(path.join(cwd, "vite.config.mjs"), "import twFade from 'tw-fade/vite'; export default { plugins: [twFade({version:1,profiles:{rail:{axis:'x'}}})] };");
  const { files, cssFileName } = await compileArtifacts({ version: 1, profiles: { rail: { axis: "x" } } });
  for (const [name, data] of files) await fs.writeFile(path.join(assets, name), data);
  const check = (...args) => execute(process.execPath, [cli, "check", "--json", ...args], { cwd });
  const beforeBuild = JSON.parse((await check()).stdout);
  assert.equal(beforeBuild.mode, "direct-plugin");
  assert.deepEqual(beforeBuild.classes, []);
  const checkBuild = () => check("--dist", "dist");
  await assert.rejects(checkBuild, (error) => JSON.parse(error.stdout).errors.some((message) => /No HTML/.test(message)));

  const link = `<link rel="stylesheet" href="/app/tw-fade/${cssFileName}" data-tw-fade-css>`;
  const entry = path.join(cwd, "dist/rail.html");
  const rail = '<div class="fade-blur-frame" dir="rtl"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-rail fade-blur-none-x"></div></div>';
  await fs.writeFile(path.join(cwd, "dist/index.html"), link + '<div id="root"></div>');
  await fs.writeFile(entry, link + rail);
  const built = JSON.parse((await checkBuild()).stdout);
  assert.deepEqual(built.profiles, ["rail"]);
  assert.deepEqual(built.classes, ["fade-blur-rail"]);
  assert.equal(built.checkedHtml, 2);

  for (const html of [
    link + link,
    link.replace("data-tw-fade-css", ""),
    link.replace(/href="[^"]+"/, 'href=""'),
    link.replace(cssFileName, "manifest.json"),
    link + rail.replace("fade-blur-rail", "fade-blur-x"),
    link + rail.replace("fade-blur-frame", "card"),
    link + rail.replace("fade-blur-rail", "").replace("fade-blur-frame", "fade-blur-frame fade-blur-rail"),
    link + rail.replace("fade-blur-surface", "header"),
  ]) {
    await fs.writeFile(entry, html);
    await assert.rejects(checkBuild, (error) => {
      const failure = JSON.parse(error.stdout);
      assert.equal(failure.ok, false);
      assert.ok(failure.errors.some((message) => message.includes("rail.html")));
      return true;
    });
  }
});

test("check resolves standalone profiles relative to the stylesheets each page loads", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-site-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await run("generate", "--axis", "x");
  const check = (dir) => run("check", "--dist", dir, "--json");
  const assets = JSON.parse((await check("public/tw-fade")).stdout);
  assert.equal(assets.checkedHtml, 0);
  assert.deepEqual(assets.classes, ["fade-blur-x"]);
  const entry = path.join(cwd, "public/index.html");
  const link = '<link rel="stylesheet" href="/tw-fade/blur.css">';
  const rail = '<div class="fade-blur-frame" dir="ltr"><div class="fade-blur-scroll fade-blur-x"></div></div>';
  await fs.writeFile(entry, link + rail);
  const site = JSON.parse((await check("public")).stdout);
  assert.equal(site.checkedHtml, 1);
  assert.deepEqual(site.missingAssets, []);

  await fs.mkdir(path.join(cwd, "public/posts"));
  const nested = path.join(cwd, "public/posts/index.html");
  await fs.writeFile(nested, link.replace("/tw-fade/", "../tw-fade/") + rail);
  assert.equal(JSON.parse((await check("public")).stdout).checkedHtml, 2);

  await run("generate", "--out", "public/list");
  await fs.writeFile(entry, link.replace("tw-fade", "list") + rail);
  await assert.rejects(() => check("public"), (error) =>
    JSON.parse(error.stdout).errors.some((message) => message.includes("fade-blur-x") && message.includes("fade-blur-y")),
  );
  await fs.writeFile(entry, link + rail.replace("fade-blur-x", ""));
  assert.equal(JSON.parse((await check("public")).stdout).ok, true);
});

test("check enforces .fade-blur-surface, .fade-blur-layer, Backdrop Root, and precompiled frame structure", async (t) => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-structure-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const run = (...args) => execute(process.execPath, [cli, ...args], { cwd });
  await run("generate", "--progressive");
  const link = '<link rel="stylesheet" href="/tw-fade/blur.css">';
  const page = path.join(cwd, "public/index.html");
  const check = () => run("check", "--dist", "public", "--json");
  const layers = '<span class="fade-blur-layer" aria-hidden="true"></span>'.repeat(4);

  const validFrames = [
    '<div class="fade-blur-frame bg-zinc-900 [will-change:filter]"><div class="fade-blur-scroll fade-blur-y"></div></div>',
    '<div class="fade-blur-frame" style="will-change: filter"><div class="fade-blur-scroll fade-blur-y"></div></div>',
    '<div class="fade-blur-frame backdrop-blur-none"><div class="fade-blur-surface backdrop-blur-md"></div><div class="fade-blur-scroll fade-blur-y"></div></div>',
    `<div class="fade-blur-frame"><div class="fade-blur-surface backdrop-blur-md"></div><div class="fade-blur-scroll fade-blur-y"></div>${layers}</div>`,
    '<div class="tw-fade-generated fade-blur-frame fade-blur-y"><div class="tw-fade-scroll"></div></div>',
  ];
  for (const frame of validFrames) {
    await fs.writeFile(page, link + frame);
    const res = JSON.parse((await check()).stdout);
    assert.equal(res.ok, true, `expected valid frame to pass: ${frame}`);
  }

  const invalidCases = [
    [
      "surface after scroller",
      '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div><div class="fade-blur-surface"></div></div>',
      /Place \.fade-blur-surface as the first element child/,
    ],
    [
      "surface outside frame",
      '<div class="fade-blur-surface"></div><div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div></div>',
      /Place \.fade-blur-surface as the first element child/,
    ],
    [
      "duplicate surface",
      '<div class="fade-blur-frame"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-y"></div><div class="fade-blur-surface"></div></div>',
      /Place \.fade-blur-surface as the first element child/,
    ],
    [
      "surface class on frame",
      '<div class="fade-blur-frame fade-blur-surface"><div class="fade-blur-scroll fade-blur-y"></div></div>',
      /not on \.fade-blur-frame or \.fade-blur-scroll/,
    ],
    [
      "surface class on scroller",
      '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-surface fade-blur-y"></div></div>',
      /not on \.fade-blur-frame or \.fade-blur-scroll/,
    ],
    [
      "will-change:filter class on surface frame",
      '<div class="fade-blur-frame [will-change:filter]"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-y"></div></div>',
      /Remove will-change: filter and backdrop-filter from \.fade-blur-frame/,
    ],
    [
      "will-change:filter inline style on surface frame",
      '<div class="fade-blur-frame" style="will-change: filter"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-y"></div></div>',
      /Remove will-change: filter and backdrop-filter from \.fade-blur-frame/,
    ],
    [
      "backdrop-blur class on surface frame",
      '<div class="fade-blur-frame backdrop-blur-md"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-y"></div></div>',
      /Remove will-change: filter and backdrop-filter from \.fade-blur-frame/,
    ],
    [
      "backdrop-filter inline style on surface frame",
      '<div class="fade-blur-frame" style="backdrop-filter: blur(12px)"><div class="fade-blur-surface"></div><div class="fade-blur-scroll fade-blur-y"></div></div>',
      /Remove will-change: filter and backdrop-filter from \.fade-blur-frame/,
    ],
    [
      "wrong layer count",
      '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div><span class="fade-blur-layer"></span><span class="fade-blur-layer"></span></div>',
      /exactly 4 \.fade-blur-layer siblings/,
    ],
    [
      "layer before scroller",
      `<div class="fade-blur-frame">${layers}<div class="fade-blur-scroll fade-blur-y"></div></div>`,
      /Place \.fade-blur-layer siblings after \.fade-blur-scroll/,
    ],
    [
      "layer outside frame",
      '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div></div><span class="fade-blur-layer"></span>',
      /Place \.fade-blur-layer directly inside \.fade-blur-frame/,
    ],
    [
      "stylesheet strength class on precompiled scroller",
      '<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y fade-blur-md"></div></div>',
      /Strength class \.fade-blur-md is for stylesheet-only blur/,
    ],
    [
      "precompiled profile on frame without scroller",
      '<div class="fade-blur-frame fade-blur-y"><div></div></div>',
      /Put the blur profile on \.fade-blur-scroll inside \.fade-blur-frame/,
    ],
  ];

  for (const [label, frame, pattern] of invalidCases) {
    await fs.writeFile(page, link + frame);
    await assert.rejects(
      check,
      (error) => {
        const res = JSON.parse(error.stdout);
        assert.equal(res.ok, false, label);
        assert.ok(
          res.errors.some((message) => pattern.test(message)),
          `${label}: expected ${pattern}, got ${JSON.stringify(res.errors)}`,
        );
        return true;
      },
      label,
    );
  }
});
