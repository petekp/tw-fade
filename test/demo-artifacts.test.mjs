import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compileDemoSources } from "../scripts/demo-sources.mjs";
import { compileDemoBlur } from "../scripts/build-demo-blur.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const demoDir = path.join(root, "demo");
const tailwindCli = path.join(
  root,
  "node_modules",
  "@tailwindcss",
  "cli",
  "dist",
  "index.mjs",
);

test("committed demo source bundles match demo/{animations,controls,styles} partials", async () => {
  const expected = await compileDemoSources();
  for (const [output, content] of expected) {
    const actual = await fs.readFile(path.join(demoDir, output), "utf8");
    assert.ok(
      actual === content,
      `demo/${output} is stale; run \`npm run build:demo\``,
    );
  }
});

test("committed demo/index.html and demo/generated-blur.css match the demo blur build", async () => {
  const expected = await compileDemoBlur();
  const actualHtml = await fs.readFile(path.join(demoDir, "index.html"), "utf8");
  const actualCss = await fs.readFile(
    path.join(demoDir, "generated-blur.css"),
    "utf8",
  );
  assert.ok(
    actualHtml === expected.html,
    "demo/index.html is stale; run `npm run build:demo`",
  );
  assert.ok(
    actualCss === expected.css,
    "demo/generated-blur.css is stale; run `npm run build:demo`",
  );
});

test("committed demo/styles.css matches a fresh Tailwind compile of demo/input.css", async (t) => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "tw-fade-demo-css-"));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const compiledPath = path.join(tmp, "styles.css");
  execFileSync(
    process.execPath,
    [tailwindCli, "-i", path.join(demoDir, "input.css"), "-o", compiledPath],
    { cwd: root, stdio: ["ignore", "ignore", "pipe"] },
  );
  const expected = await fs.readFile(compiledPath, "utf8");
  const actual = await fs.readFile(path.join(demoDir, "styles.css"), "utf8");
  assert.ok(
    actual === expected,
    "demo/styles.css is stale; run `npm run build:demo`",
  );
});
