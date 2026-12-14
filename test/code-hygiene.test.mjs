import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walkMjsFiles(relDir) {
  const results = [];
  const start = path.join(root, relDir);
  if (!fs.existsSync(start)) return results;
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.name.endsWith(".mjs")) results.push(full);
    }
  }
  visit(start);
  return results.sort();
}

const MJS_FILES = [
  ...walkMjsFiles("src"),
  ...walkMjsFiles("scripts"),
  ...walkMjsFiles("build"),
  ...walkMjsFiles("test"),
];

test("MJS modules have no unused named imports", () => {
  const unused = [];
  for (const file of MJS_FILES) {
    const source = fs.readFileSync(file, "utf8");
    const rel = path.relative(root, file);
    const importRegex = /^import\s*(?:[A-Za-z_$][\w$]*\s*,\s*)?\{([\s\S]*?)\}\s*from\s*["'][^"']+["'];?/gm;
    const body = source.replace(importRegex, "");
    for (const match of source.matchAll(importRegex)) {
      const specifiers = match[1]
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      for (const spec of specifiers) {
        const localName = spec.includes(" as ")
          ? spec.split(/\s+as\s+/)[1].trim()
          : spec;
        const usagePattern = new RegExp(`\\b${localName}\\b`);
        if (!usagePattern.test(body)) {
          unused.push(`${rel}: unused import "${localName}"`);
        }
      }
    }
  }
  assert.deepEqual(unused, []);
});

test("src/ shares walkHtml, hash, and viteConfigFiles from src/init/fs-utils.mjs", () => {
  const violations = [];
  for (const file of walkMjsFiles("src")) {
    const rel = path.relative(root, file);
    if (rel === "src/init/fs-utils.mjs") continue;
    const source = fs.readFileSync(file, "utf8");
    if (/\b(?:const|function)\s+walk(?:Html)?\b[\s\S]{0,60}childNodes/.test(source)) {
      violations.push(
        `${rel}: duplicate DOM walker; import walkHtml from src/init/fs-utils.mjs`,
      );
    }
    if (/\bconst\s+hash\s*=.*createHash\(\s*["']sha256["']\s*\)/.test(source)) {
      violations.push(
        `${rel}: duplicate SHA-256 hash helper; import hash from src/init/fs-utils.mjs`,
      );
    }
    if (source.includes('"vite.config.mjs"') && source.includes('"vite.config.cts"')) {
      violations.push(
        `${rel}: duplicate Vite config filename list; import viteConfigFiles from src/init/fs-utils.mjs`,
      );
    }
  }
  assert.deepEqual(violations, []);
});

test("source and script files have no dangling memory/ references or orphaned trailing CSS comments", () => {
  const violations = [];
  for (const file of MJS_FILES) {
    const rel = path.relative(root, file);
    if (rel === "test/code-hygiene.test.mjs") continue;
    const source = fs.readFileSync(file, "utf8");
    const match = source.match(/\bmemory\/[\w.-]+\.md\b/);
    if (match && !fs.existsSync(path.join(root, match[0]))) {
      violations.push(`${rel}: dangling reference to missing ${match[0]}`);
    }
  }

  const fadeDir = path.join(root, "src/fade");
  for (const entry of fs.readdirSync(fadeDir).sort()) {
    if (!entry.endsWith(".css")) continue;
    const content = fs.readFileSync(path.join(fadeDir, entry), "utf8");
    const lastBrace = content.lastIndexOf("}");
    if (lastBrace !== -1 && /\/\*[\s\S]*?\*\//.test(content.slice(lastBrace + 1))) {
      violations.push(
        `src/fade/${entry}: orphaned comment after final closing brace`,
      );
    }
  }

  assert.deepEqual(violations, []);
});

test("blur frame scroller selectors skip a leading .fade-blur-surface instead of using bare :first-child", () => {
  const cssFiles = [
    "src/tw-fade.css",
    "src/blur.css",
    "dist/tw-fade.css",
    ...fs
      .readdirSync(path.join(root, "src/fade"))
      .filter((entry) => entry.endsWith(".css"))
      .sort()
      .map((entry) => `src/fade/${entry}`),
  ];
  const bareFirstChild =
    /(?:\.fade-blur-frame\s*\)?|&)\s*>\s*:first-child\b/;
  const violations = [];

  for (const rel of cssFiles) {
    const lines = fs
      .readFileSync(path.join(root, rel), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, (comment) =>
        comment.replace(/[^\n]/g, " "),
      )
      .split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (bareFirstChild.test(lines[i])) {
        violations.push(
          `${rel}:${i + 1}: bare "> :first-child" breaks .fade-blur-surface; use "> :nth-child(1 of :where(:not(.fade-blur-surface)))"`,
        );
      }
    }
  }

  assert.deepEqual(violations, []);
});
