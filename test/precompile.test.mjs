import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseFragment } from "parse5";
import { compileArtifacts } from "../src/init/artifacts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const cli = path.join(root, "src/init/cli.mjs");
const prepare = path.join(root, "src/blur/prepare.mjs");
const execute = promisify(execFile);

const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)];
const attr = (node, name) =>
  node.attrs?.find((entry) => entry.name === name)?.value;

test("compileArtifacts deduplicates identical filter banks, extracts PNG masks, and preserves filter graph links", async () => {
  const result = await compileArtifacts(
    {
      version: 1,
      profiles: {
        default: { axis: "y", strength: 4 },
        duplicate: { axis: "y", strength: 4 },
        reading: { axis: "y", strength: 6, progressive: { stops: 4 } },
        rail: { axis: "x", strength: 3 },
      },
    },
    { assetBase: "/app/tw-fade/" },
  );

  assert.match(result.cssFileName, /^blur-[a-f0-9]{16}\.css$/);
  assert.equal(result.profiles.length, 4);
  assert.equal(
    result.definitions.includes("data:image/png;base64,"),
    false,
    "inline PNG masks must be extracted to external assets",
  );

  const manifest = JSON.parse(result.files.get("manifest.json"));
  assert.equal(manifest.stylesheet, result.cssFileName);
  assert.equal(manifest.configHash, result.configHash);

  const svgRoot = parseFragment(
    `<svg xmlns="http://www.w3.org/2000/svg">${result.definitions}</svg>`,
  ).childNodes[0];
  const nodes = walk(svgRoot);
  const filters = nodes.filter((node) => node.tagName === "filter");
  const distinctBankCount = 3;
  const stepsPerBank = 17;
  const engineModesPerStep = 2;
  assert.equal(filters.length, distinctBankCount * stepsPerBank * engineModesPerStep);
  assert.equal(
    filters.some((node) => !/-(?:geometry|native)$/.test(attr(node, "id"))),
    false,
    "portable filters must not be emitted",
  );

  const ids = nodes.map((node) => attr(node, "id")).filter(Boolean);
  assert.equal(ids.length, new Set(ids).size, "all emitted SVG IDs must be unique");
  const inlineIdSet = new Set(ids);

  const stylesheet = result.files.get(result.cssFileName);
  assert.equal(stylesheet.includes("__TW_NATIVE_ASSET__"), false);
  assert.equal(
    [...result.files.keys()].some((name) => name.endsWith(".svg")),
    false,
  );
  assert.equal(/\.svg/i.test(stylesheet), false);
  assert.match(stylesheet, /\(app-region:\s*drag\)/);
  assert.match(stylesheet, /anchor-scope:\s*--tw-fade-blur/);
  assert.match(stylesheet, /backdrop-filter:\s*blur\(4px\)/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-always[^;]*\)::after/);
  assert.match(stylesheet, /:has\([^;]*\.fade-blur-none[^;]*\)::after/);
  const inlineRefs = [...stylesheet.matchAll(/url\(["']?#([^"')]+)["']?\)/g)].map(
    (match) => match[1],
  );
  assert.ok(inlineRefs.length > 0);
  assert.equal(inlineRefs.some((refId) => refId.endsWith("-source")), false);
  assert.ok(inlineRefs.some((refId) => refId.endsWith("-native")));
  assert.ok(inlineRefs.some((refId) => refId.endsWith("-geometry")));
  for (const refId of inlineRefs) {
    assert.ok(inlineIdSet.has(refId), `missing inline SVG target #${refId}`);
  }

  const tableSizes = new Set(
    nodes
      .filter((node) => node.tagName === "feFuncA" && attr(node, "type") === "table")
      .map((node) => attr(node, "tableValues").trim().split(/\s+/).length),
  );
  assert.deepEqual([...tableSizes].sort((a, b) => a - b), [17, 65]);

  const eightStop = await compileArtifacts({
    version: 1,
    profiles: { default: { axis: "y", strength: 6, progressive: true } },
  });
  const eightStopNodes = walk(
    parseFragment(`<svg xmlns="http://www.w3.org/2000/svg">${eightStop.definitions}</svg>`).childNodes[0],
  );
  const eightStopTable = eightStopNodes.find(
    (node) => node.tagName === "feFuncA" && attr(node, "type") === "table",
  );
  assert.equal(attr(eightStopTable, "tableValues").trim().split(/\s+/).length, 129);

  await assert.rejects(
    compileArtifacts({
      version: 1,
      profiles: {
        one: {},
        two: {},
        three: {},
        four: {},
        five: {},
      },
    }),
    /1–4 profiles/,
  );

  for (const image of nodes.filter((node) => node.tagName === "feImage")) {
    const href = attr(image, "href");
    assert.ok(href.startsWith("/app/tw-fade/mask-"), `unexpected mask href: ${href}`);
    const fileName = href.slice("/app/tw-fade/".length);
    const png = result.files.get(fileName);
    assert.ok(Buffer.isBuffer(png), `missing extracted PNG ${fileName}`);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  }

  for (const filter of filters) {
    const defined = new Set(["SourceGraphic"]);
    for (const primitive of filter.childNodes.filter((node) => node.tagName)) {
      for (const entry of primitive.attrs ?? []) {
        assert.equal(
          entry.value.includes("calc("),
          false,
          `filter ${attr(filter, "id")} must not emit calc() attribute`,
        );
      }
      for (const inputAttr of ["in", "in2"]) {
        const ref = attr(primitive, inputAttr);
        if (ref !== undefined) {
          assert.ok(
            defined.has(ref),
            `filter ${attr(filter, "id")} references undefined input "${ref}"`,
          );
        }
      }
      if (primitive.tagName === "feMerge") {
        for (const mergeNode of primitive.childNodes.filter((node) => node.tagName === "feMergeNode")) {
          const ref = attr(mergeNode, "in");
          assert.ok(
            ref !== undefined && defined.has(ref),
            `filter ${attr(filter, "id")} feMergeNode references undefined input "${ref}"`,
          );
        }
      }
      const out = attr(primitive, "result");
      if (out !== undefined) defined.add(out);
    }
  }
});

test("tw-fade generate writes owned assets, protects local edits, refuses symlinks, and prunes retired assets", async (t) => {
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
    "--json",
  ]);
  const initialFiles = (await fs.readdir(outDir)).sort();
  assert.deepEqual(
    initialFiles,
    ["blur.css", "filters.json", "filters.svg", "tw-fade-manifest.json"].sort(),
  );

  const legacyNative = "native-0123456789abcdef.svg";
  const legacyContent = "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>";
  const legacyDigest = createHash("sha256").update(legacyContent).digest("hex");
  const manifestPath = path.join(outDir, "tw-fade-manifest.json");
  const manifestData = JSON.parse(await fs.readFile(manifestPath, "utf8"));
  manifestData.files[legacyNative] = legacyDigest;
  await fs.writeFile(manifestPath, JSON.stringify(manifestData, null, 2) + "\n");
  await fs.writeFile(path.join(outDir, legacyNative), legacyContent + " ");
  await assert.rejects(
    execute(process.execPath, [prepare, "--out", outDir, "--strength", "4", "--json"]),
    new RegExp(`Refusing to overwrite local work in ${legacyNative}`),
  );
  await fs.writeFile(path.join(outDir, legacyNative), legacyContent);

  await execute(process.execPath, [
    prepare,
    "--out",
    outDir,
    "--strength",
    "8",
    "--progressive",
    "--stops",
    "4",
  ]);
  const updatedFiles = (await fs.readdir(outDir)).sort();
  assert.equal(updatedFiles.includes("filters.json"), false);
  assert.equal(updatedFiles.includes(legacyNative), false);

  await fs.appendFile(path.join(outDir, "blur.css"), "\n/* local edit */\n");
  await assert.rejects(
    execute(process.execPath, [prepare, "--out", outDir, "--strength", "8", "--progressive", "--stops", "4"]),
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
      profiles: { reading: { axis: "y", strength: 5, progressive: { stops: 6 } } },
    }),
  );
  const { stdout } = await execute(process.execPath, [cli, "check"], { cwd: tmp });
  assert.match(stdout, /fade-blur-reading/);
});

test("tw-fade generate --asset-base extracts binary PNG masks idempotently with inline native SVG", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-asset-base-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const outDir = path.join(tmp, "out");

  for (const badBase of ["assets/no-leading/", "/missing-slash", "https://"]) {
    await assert.rejects(
      execute(process.execPath, [cli, "generate", "--out", outDir, "--asset-base", badBase]),
      /--asset-base/,
    );
  }

  const args = [
    cli,
    "generate",
    "--out",
    outDir,
    "--strength",
    "5",
    "--asset-base",
    "/tw-fade/",
    "--json",
  ];
  await execute(process.execPath, args);
  await execute(process.execPath, args);

  const files = (await fs.readdir(outDir)).sort();
  const masks = files.filter((name) => /^mask-[a-f0-9]{16}\.png$/.test(name));
  assert.ok(masks.length > 0);
  assert.equal(files.some((name) => /^native-[a-f0-9]{16}\.svg$/.test(name)), false);

  const svg = await fs.readFile(path.join(outDir, "filters.svg"), "utf8");
  const json = JSON.parse(await fs.readFile(path.join(outDir, "filters.json"), "utf8"));
  const css = await fs.readFile(path.join(outDir, "blur.css"), "utf8");
  assert.equal(svg.includes("data:image/png;base64,"), false);
  assert.equal(json.definitions.includes("data:image/png;base64,"), false);
  assert.ok(svg.includes("/tw-fade/" + masks[0]));
  assert.equal(/\.svg/i.test(css), false);
  assert.equal(css.includes("-source"), false);
  assert.ok(css.includes("-native"));
  assert.ok(css.includes(":where(.fade-blur-frame:has(> .fade-blur-scroll))"));
  assert.match(css, /min-inline-size:\s*0/);
  assert.equal(/<\/fe(?:Flood|Composite|Image|FuncA|GaussianBlur|Offset|Tile|Morphology|ConvolveMatrix|ColorMatrix)>/.test(svg), false);
  assert.ok(/<feFlood [^>]*\/>/.test(svg));

  await execute(process.execPath, [cli, "generate", "--out", outDir, "--strength", "5"]);
  const afterDrop = await fs.readdir(outDir);
  assert.equal(afterDrop.some((name) => name.startsWith("mask-")), false);
  const inlineSvg = await fs.readFile(path.join(outDir, "filters.svg"), "utf8");
  assert.equal(inlineSvg.includes("data:image/png;base64,"), true);
});

test("tw-fade generate supports --config, refuses mixed config+flags, and tw-fade check --dist --json verifies emitted assets", async (t) => {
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

  // Mixing cwd tw-fade.config.json with single-profile flags must fail loudly
  await assert.rejects(
    execute(process.execPath, [cli, "generate", "--out", path.join(tmp, "out"), "--strength", "6"], { cwd: tmp }),
    /Found tw-fade\.config\.json/,
  );

  const outDir = path.join(tmp, "public", "tw-fade");
  await execute(
    process.execPath,
    [cli, "generate", "--config", configPath, "--out", outDir, "--asset-base", "/tw-fade/", "--json"],
    { cwd: tmp },
  );
  const fJson = JSON.parse(await fs.readFile(path.join(outDir, "filters.json"), "utf8"));
  assert.deepEqual(
    fJson.profiles.map((p) => p.className).sort(),
    ["fade-blur-rail", "fade-blur-y"],
  );
  const svgMarkup = await fs.readFile(path.join(outDir, "filters.svg"), "utf8");
  await fs.writeFile(
    path.join(outDir, "index.html"),
    `<!doctype html><html><head><link rel="stylesheet" href="/tw-fade/blur.css"></head><body>${svgMarkup}<div class="fade-blur-frame"><div class="fade-blur-scroll fade-blur-y"></div></div></body></html>`,
  );

  const okRun = await execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp });
  const okJson = JSON.parse(okRun.stdout);
  assert.equal(okJson.ok, true);
  assert.equal(okJson.checkedHtml, 1);
  assert.deepEqual(okJson.missingAssets, []);
  assert.deepEqual(okJson.duplicateFilterIds, []);

  // Duplicate SVG bank IDs must fail check --dist --json
  await fs.writeFile(
    path.join(outDir, "index.html"),
    `<!doctype html><html><head><link rel="stylesheet" href="/tw-fade/blur.css"></head><body>${svgMarkup}${svgMarkup}</body></html>`,
  );
  await assert.rejects(
    execute(process.execPath, [cli, "check", "--dist", outDir, "--json"], { cwd: tmp }),
    (err) => {
      const res = JSON.parse(err.stdout);
      assert.equal(res.ok, false);
      assert.ok(res.duplicateFilterIds.length > 0);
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
    `<!doctype html><html><head><link rel="stylesheet" href="/wrong-prefix/blur.css"></head><body>${svgMarkup}</body></html>`,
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
