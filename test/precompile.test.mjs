import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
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

  const ids = nodes.map((node) => attr(node, "id")).filter(Boolean);
  assert.equal(ids.length, new Set(ids).size, "all emitted SVG IDs must be unique");
  const inlineIdSet = new Set(ids);

  const stylesheet = result.files.get(result.cssFileName);
  assert.equal(stylesheet.includes("__TW_NATIVE_ASSET__"), false);
  const inlineRefs = [...stylesheet.matchAll(/url\(["']?#([^"')]+)["']?\)/g)].map(
    (match) => match[1],
  );
  assert.ok(inlineRefs.length > 0);
  for (const refId of inlineRefs) {
    assert.ok(inlineIdSet.has(refId), `missing inline SVG target #${refId}`);
  }

  const nativeIdCache = new Map();
  const nativeRefs = [
    ...stylesheet.matchAll(/url\(["']?\.\/(native-[a-f0-9]{16}\.svg)#([^"')]+)["']?\)/g),
  ];
  assert.ok(nativeRefs.length > 0);
  for (const [, svgName, targetId] of nativeRefs) {
    if (!nativeIdCache.has(svgName)) {
      const svgText = result.files.get(svgName);
      assert.equal(typeof svgText, "string", `missing external SVG ${svgName}`);
      assert.equal(svgText.includes("data:image/png;base64,"), true);
      const parsedNative = parseFragment(svgText).childNodes[0];
      nativeIdCache.set(
        svgName,
        new Set(walk(parsedNative).map((node) => attr(node, "id")).filter(Boolean)),
      );
    }
    assert.ok(
      nativeIdCache.get(svgName).has(targetId),
      `missing #${targetId} inside ${svgName}`,
    );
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
      for (const inputAttr of ["in", "in2"]) {
        const ref = attr(primitive, inputAttr);
        if (ref !== undefined) {
          assert.ok(
            defined.has(ref),
            `filter ${attr(filter, "id")} references undefined input "${ref}"`,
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
  const initialNative = initialFiles.find((name) => /^native-[a-f0-9]{16}\.svg$/.test(name));
  assert.ok(initialNative, "expected native Chromium SVG asset");
  assert.deepEqual(
    initialFiles,
    ["blur.css", "filters.json", "filters.svg", initialNative, "tw-fade-manifest.json"].sort(),
  );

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
  const updatedNative = updatedFiles.find((name) => /^native-[a-f0-9]{16}\.svg$/.test(name));
  assert.notEqual(updatedNative, initialNative);
  assert.equal(updatedFiles.includes("filters.json"), false);
  assert.equal(updatedFiles.includes(initialNative), false);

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

test("tw-fade generate --asset-base extracts binary PNG masks idempotently and leaves native SVG relative", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-asset-base-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const outDir = path.join(tmp, "out");

  for (const badBase of ["assets/no-leading/", "/missing-slash"]) {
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
  const nativeFile = files.find((name) => /^native-[a-f0-9]{16}\.svg$/.test(name));
  assert.ok(masks.length > 0);
  assert.ok(nativeFile);

  const svg = await fs.readFile(path.join(outDir, "filters.svg"), "utf8");
  const json = JSON.parse(await fs.readFile(path.join(outDir, "filters.json"), "utf8"));
  const css = await fs.readFile(path.join(outDir, "blur.css"), "utf8");
  assert.equal(svg.includes("data:image/png;base64,"), false);
  assert.equal(json.definitions.includes("data:image/png;base64,"), false);
  assert.ok(svg.includes("/tw-fade/" + masks[0]));
  assert.ok(css.includes(`./${nativeFile}#`));
  assert.equal(css.includes(`/tw-fade/${nativeFile}`), false);

  await execute(process.execPath, [cli, "generate", "--out", outDir, "--strength", "5"]);
  const afterDrop = await fs.readdir(outDir);
  assert.equal(afterDrop.some((name) => name.startsWith("mask-")), false);
  const inlineSvg = await fs.readFile(path.join(outDir, "filters.svg"), "utf8");
  assert.equal(inlineSvg.includes("data:image/png;base64,"), true);
});
