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
import {
  SMOOTHSTEP_EASING,
  solveProgressiveSchedule,
} from "../src/blur/schedule.mjs";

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
  assert.match(stylesheet, /backdrop-filter:\s*blur\(var\(--tw-band-tier-sigma,\s*var\(--tw-band-strength\)\)\)/);
  assert.match(stylesheet, /var\(--tw-fade-onset, 1\)/);
  assert.match(stylesheet, /--tw-band-strength:4px/);
  assert.match(stylesheet, /min\(50%,/);
  assert.equal(stylesheet.includes("--tw-band-inner"), false);
  assert.equal(stylesheet.includes(".fade-blur-scroll::before"), false);
  assert.equal(stylesheet.includes(".fade-blur-scroll::after"), false);
  assert.match(stylesheet, /&::before,&::after,& > \.fade-blur-layer::before,& > \.fade-blur-layer::after\{\s*--tw-band-leading:var\(--tw-fade-t\)/);
  assert.match(stylesheet, /linear\(0, 0\.028, 0\.104/);
  assert.match(stylesheet, /--tw-fade-deadzone-t:4\.8px;--tw-fade-deadzone-b:4\.8px/);
  assert.match(stylesheet, /:where\(\.fade-blur-frame > :nth-child\(1 of :where\(:not\(\.fade-blur-surface\)\)\)\) \{[\s\S]*--tw-fade-travel:\s*inherit;/);
  assert.match(stylesheet, /:where\(&\.fade-blur-frame:not\(\.fade-blur-mask\) > :nth-child\(1 of :where\(:not\(\.fade-blur-surface\)\)\):not\(\.fade-blur-scroll\)\)\s*\{\s*backdrop-filter:\s*opacity\(1\);\s*\}/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-layer:nth-child\(4 of \.fade-blur-layer\)/);
  assert.match(stylesheet, /:dir\(rtl\)/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-always/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-none/);
  assert.match(stylesheet, /\.fade-blur-frame:has\(> \.fade-blur-scroll\.fade-blur-inert\)\{--tw-band-content:none;--tw-band-layer-display:none\}/);
});

test("progressive schedule maintains exact 1.000x cumulative quadrature peak and monotonic stops", () => {
  for (const strength of [2, 3, 6, 10]) {
    for (const count of [2, 5]) {
      const tiers = solveProgressiveSchedule(strength, count);
      assert.equal(tiers.length, count);
      const quadPeak = Math.sqrt(tiers.reduce((sum, tier) => sum + tier.sigma * tier.sigma, 0));
      assert.ok(Math.abs(quadPeak - strength) < 1e-3, `strength=${strength} count=${count} peak=${quadPeak}`);
      let prevCum = 0;
      for (const tier of tiers) {
        assert.ok(Number.isFinite(tier.sigma) && tier.sigma > 0);
        assert.ok(tier.cum > prevCum, `cumulative sigma must strictly increase (${tier.cum} > ${prevCum})`);
        prevCum = tier.cum;
        assert.ok(tier.solid >= 0 && tier.extent <= 1 && tier.solid <= tier.extent);
        for (let i = 1; i < tier.stops.length; i++) {
          assert.ok(tier.stops[i].pos >= tier.stops[i - 1].pos, "stop positions must be non-decreasing");
          assert.ok(Number.isFinite(tier.stops[i].alpha) && tier.stops[i].alpha >= 0 && tier.stops[i].alpha <= 1);
        }
      }
      assert.ok(Math.abs(prevCum - strength) < 1e-6);
    }
  }
});

test("stylesheet-only progressive blur uses the solved 3px schedule", async () => {
  const overlay = await fs.readFile(new URL("../src/fade/overlay.css", import.meta.url), "utf8");
  const progressive = overlay.slice(overlay.indexOf("solveProgressiveSchedule(3, 5)"));
  const values = (name) =>
    [...progressive.matchAll(new RegExp(`--tw-fade-blur-${name}: ([\\d.]+);`, "g"))].map((match) => Number(match[1]));
  const tiers = solveProgressiveSchedule(3, 5);
  const rounded = (value) => Number(value.toFixed(5));
  assert.deepEqual(values("radius-factor"), tiers.map((tier) => rounded(tier.sigma / 3)));
  assert.deepEqual(values("solid"), tiers.map((tier) => rounded(tier.solid)));
  assert.deepEqual([1, ...values("end")], tiers.map((tier) => rounded(tier.extent)));
});

test("src/fade/base.css scroll-timeline easing matches SMOOTHSTEP_EASING", async () => {
  const baseCss = await fs.readFile(
    new URL("../src/fade/base.css", import.meta.url),
    "utf8",
  );
  const match = /animation-timing-function:\s*([^;]+);/.exec(baseCss);
  assert.ok(match, "expected animation-timing-function in src/fade/base.css");
  assert.equal(
    match[1].replace(/\s+/g, " ").trim(),
    SMOOTHSTEP_EASING,
    "src/fade/base.css easing drifted from SMOOTHSTEP_EASING in src/blur/schedule.mjs",
  );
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
