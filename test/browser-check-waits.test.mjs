import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { scripts } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

const ALLOWED_FIXED_WAITS = {
  "build/verify.mjs": 1,
  "build/verify-dist.mjs": 2,
  "build/verify-scrollbar.mjs": 4,
  "build/verify-demo-runtime.mjs": 3,
  "build/verify-favicon.mjs": 2,
};

function localModules(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = fs.readFileSync(path.join(root, file), "utf8");
  for (const [, specifier] of source.matchAll(/\bfrom\s+["'](\.[^"']+\.mjs)["']/g)) {
    const imported = path.posix.join(path.posix.dirname(file), specifier);
    if (imported.startsWith("build/")) localModules(imported, seen);
  }
  return seen;
}

test("browser checks in CI wait for a state instead of adding fixed delays", () => {
  const entryPoints = [...scripts.verify.matchAll(/\bnode (build\/[\w-]+\.mjs)/g)].map((match) => match[1]);
  assert.ok(entryPoints.length > 0, "npm run verify no longer names its build/ scripts");
  const files = new Set(entryPoints.flatMap((file) => [...localModules(file)]));
  const problems = [];
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), "utf8").replace(/^\s*(?:\/\/|\/?\*).*$/gm, "");
    const count = [...source.matchAll(/\bwaitForTimeout\(|\bsetTimeout\(|["'](?:node:)?timers\/promises["']/g)].length;
    const allowed = ALLOWED_FIXED_WAITS[file] ?? 0;
    if (count > allowed) {
      problems.push(
        `${file} has ${count} fixed waits, up from ${allowed}; slow CI browsers outlast them, so use reachesState() from build/wait-for-state.mjs`,
      );
    }
    if (count < allowed) {
      problems.push(`${file} is down to ${count} fixed waits; lower its number in ALLOWED_FIXED_WAITS`);
    }
  }
  assert.deepEqual(problems, []);
});
