import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { demoSourceGroups } from "../scripts/demo-sources.mjs";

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

test("source, scripts, demo files and .gitattributes name only files that exist", () => {
  const sources = execFileSync(
    "git",
    ["ls-files", "--", ".gitattributes", "src", "scripts", "build", "demo", "test"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\n")
    .filter((rel) => /\.(?:mjs|js|css|html|md)$|^\.gitattributes$/.test(rel))
    .filter((rel) => fs.existsSync(path.join(root, rel)));
  const repoPath =
    /(?<![\w./@-])(?:\.{1,2}\/)*(?:src|build|scripts|test|demo|docs|memory|animations|controls|styles|sections)\/[\w./-]*\.(?:mjs|js|css|html|md|json|mts)(?![\w-])/g;
  const violations = [];
  for (const rel of sources) {
    const bases = [".", path.dirname(rel), "demo"];
    const namesConsumerFiles = /^(?:src\/init|test)\//.test(rel);
    const lines = fs.readFileSync(path.join(root, rel), "utf8").split("\n");
    for (const [index, line] of lines.entries()) {
      const isComment = /^\s*(?:\/\/|\/?\*)/.test(line);
      if (namesConsumerFiles && !isComment) continue;
      for (const [reference] of line.matchAll(repoPath)) {
        if (!bases.some((base) => fs.existsSync(path.join(root, base, reference)))) {
          violations.push(`${rel}:${index + 1}: ${reference} does not exist; remove or update this reference`);
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test("src/fade stylesheets have no orphaned trailing comments", () => {
  const violations = [];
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

function extractJsHelpers(source) {
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const helpers = [];
  const pattern =
    /\b(?:function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{|const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>\s*)/g;
  for (const match of stripped.matchAll(pattern)) {
    const name = match[1] ?? match[3];
    const params = (match[2] ?? match[4]).replace(/\s+/g, " ").trim();
    const bodyStart = match.index + match[0].length;
    let body = "";
    if (match[1] || stripped[bodyStart] === "{") {
      let depth = match[1] ? 1 : 0;
      let i = bodyStart;
      for (; i < stripped.length; i += 1) {
        if (stripped[i] === "{") depth += 1;
        else if (stripped[i] === "}") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      body = stripped.slice(bodyStart, i + 1);
    } else {
      let depth = 0;
      let i = bodyStart;
      for (; i < stripped.length; i += 1) {
        const ch = stripped[i];
        if (ch === "(" || ch === "[" || ch === "{") depth += 1;
        else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
        else if (depth === 0 && (ch === ";" || ch === "\n")) break;
      }
      body = stripped.slice(bodyStart, i);
    }
    const normalized = `(${params})=>${body.replace(/\s+/g, " ").trim()}`;
    helpers.push({ name, normalized });
  }
  return helpers;
}

test("demo JS partials in the same bundle do not duplicate helpers", () => {
  const violations = [];
  for (const [directory, names, extension, output] of demoSourceGroups) {
    if (extension !== "js") continue;
    const seen = new Map();
    for (const part of names) {
      const rel = `demo/${directory}/${part}.js`;
      const source = fs.readFileSync(path.join(root, rel), "utf8");
      const seenInFile = new Set();
      for (const { name, normalized } of extractJsHelpers(source)) {
        const key = `${name}:${normalized}`;
        if (seenInFile.has(key)) continue;
        seenInFile.add(key);
        const first = seen.get(key);
        if (first) {
          violations.push(
            `demo/${output}: duplicate helper "${name}" in ${first} and ${rel}; define it once in an earlier shared partial`,
          );
        } else {
          seen.set(key, rel);
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

function extractGlslFunctions(glsl) {
  const stripped = glsl
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const functions = [];
  const pattern =
    /\b(void|bool|int|float|vec[234]|mat[234])\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/g;
  for (const match of stripped.matchAll(pattern)) {
    const [, returnType, name, rawParams] = match;
    if (name === "main") continue;
    const bodyStart = match.index + match[0].length;
    let depth = 1;
    let i = bodyStart;
    for (; i < stripped.length; i += 1) {
      if (stripped[i] === "{") depth += 1;
      else if (stripped[i] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    const body = stripped.slice(bodyStart, i);
    const params = rawParams.replace(/\s+/g, " ").trim();
    const normalized = `${returnType} ${name}(${params}){${body.replace(/\s+/g, " ").trim()}}`;
    functions.push({ name, normalized, start: match.index, end: i + 1 });
  }
  return { stripped, functions };
}

test("demo GLSL shaders have no duplicated or unused helper functions", () => {
  const shaderFiles = fs
    .readdirSync(path.join(root, "demo/animations"))
    .filter((entry) => entry.endsWith(".js"))
    .sort()
    .map((entry) => `demo/animations/${entry}`);
  const seen = new Map();
  const violations = [];
  const templatePattern =
    /const\s+([A-Z0-9_]+_(?:GLSL|SOURCE))\s*=\s*`([\s\S]*?)`;/g;

  for (const rel of shaderFiles) {
    const source = fs.readFileSync(path.join(root, rel), "utf8");
    for (const [, templateName, body] of source.matchAll(templatePattern)) {
      const { stripped, functions } = extractGlslFunctions(body);
      for (const fn of functions) {
        const first = seen.get(fn.normalized);
        if (first) {
          violations.push(
            `${rel} (${templateName}): duplicate GLSL helper "${fn.name}" also defined in ${first}; share it via an interpolated *_GLSL snippet`,
          );
        } else {
          seen.set(fn.normalized, `${rel} (${templateName})`);
        }
        if (templateName.endsWith("_SOURCE")) {
          const rest = stripped.slice(0, fn.start) + stripped.slice(fn.end);
          if (!new RegExp(`\\b${fn.name}\\s*\\(`).test(rest)) {
            violations.push(
              `${rel} (${templateName}): unused GLSL helper "${fn.name}"; remove it`,
            );
          }
        }
      }
    }
  }

  assert.deepEqual(violations, []);
});
