import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { normalizeConfig } from "tw-fade/presets";
import { renderFadeBlur } from "tw-fade/blur";
import { reservedProfileNames } from "../src/init/blur-classes.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));

function acceptsConfigBySchema(schema, value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const topProps = Object.keys(schema.properties ?? {});
  if (schema.additionalProperties === false) {
    if (Object.keys(value).some((key) => !topProps.includes(key))) return false;
  }
  for (const req of schema.required ?? []) {
    if (!Object.hasOwn(value, req)) return false;
  }
  if (value.$schema !== undefined && typeof value.$schema !== "string") return false;
  if (value.version !== schema.properties.version.const) return false;

  const profilesSchema = schema.properties.profiles;
  const profiles = value.profiles;
  if (profiles === null || typeof profiles !== "object" || Array.isArray(profiles)) return false;
  const entries = Object.entries(profiles);
  if (entries.length < profilesSchema.minProperties || entries.length > profilesSchema.maxProperties) {
    return false;
  }
  const patterns = Object.keys(profilesSchema.patternProperties ?? {}).map((p) => new RegExp(p));
  const profileSchema = schema.$defs.profile;
  const allowedProfileKeys = Object.keys(profileSchema.properties ?? {});

  for (const [name, profile] of entries) {
    if (!patterns.some((re) => re.test(name))) return false;
    if (profile === null || typeof profile !== "object" || Array.isArray(profile)) return false;
    if (profileSchema.additionalProperties === false) {
      if (Object.keys(profile).some((key) => !allowedProfileKeys.includes(key))) return false;
    }
    if (profile.axis !== undefined && !profileSchema.properties.axis.enum.includes(profile.axis)) {
      return false;
    }
    if (
      profile.strength !== undefined &&
      (typeof profile.strength !== "number" ||
        !Number.isFinite(profile.strength) ||
        profile.strength < profileSchema.properties.strength.minimum)
    ) {
      return false;
    }
    if (profile.progressive !== undefined) {
      const progSchema = profileSchema.properties.progressive;
      const matchesBool = progSchema.type === "boolean" && typeof profile.progressive === "boolean";
      const matchesOneOf = Array.isArray(progSchema.oneOf) &&
        progSchema.oneOf.some((branch) => {
          if (branch.type === "boolean") return typeof profile.progressive === "boolean";
          if (branch.type === "object" && profile.progressive && typeof profile.progressive === "object" && !Array.isArray(profile.progressive)) {
            const allowed = Object.keys(branch.properties ?? {});
            return Object.keys(profile.progressive).every((k) => allowed.includes(k));
          }
          return false;
        });
      if (!matchesBool && !matchesOneOf) return false;
    }
  }
  return true;
}

function acceptsConfigByRuntime(value) {
  try {
    normalizeConfig(value);
    return true;
  } catch {
    return false;
  }
}

test("tw-fade.config.schema.json agrees with normalizeConfig", () => {
  const schema = readJson("tw-fade.config.schema.json");
  const patterns = Object.keys(schema.properties.profiles.patternProperties ?? {});
  assert.equal(patterns.length, 1, "profiles should define one patternProperties regex");
  const namePattern = new RegExp(patterns[0]);

  const singleLookahead = /^\^\(\?!\^\(\?:([a-z|]+)\)\$\)/.exec(patterns[0]);
  assert.ok(
    singleLookahead,
    "schema patternProperties regex should begin with the single-word reserved-name lookahead",
  );
  const schemaReserved = singleLookahead[1].split("|").sort();
  const runtimeReserved = [...reservedProfileNames].sort();
  assert.deepEqual(
    schemaReserved,
    runtimeReserved,
    "tw-fade.config.schema.json and src/init/blur-classes.mjs must reserve the exact same single-word profile names",
  );

  const reservedPairs = ["auto", "always", "none"].flatMap((mode) =>
    ["x", "y", "top", "bottom", "start", "end"].map((scope) => `${mode}-${scope}`),
  );
  const sampleNames = [
    ...new Set([...schemaReserved, ...runtimeReserved]),
    ...reservedPairs,
    "default", "rail", "reading", "auto-rail", "always-rail", "none-rail",
    "a", "a1", "a-1", "a".repeat(32), "a".repeat(33),
    "1abc", "Rail", "-rail", "rail_1", "__proto__",
  ];

  for (const name of sampleNames) {
    const config = { version: 1, profiles: Object.fromEntries([[name, {}]]) };
    const runtimeOk = acceptsConfigByRuntime(config);
    const schemaOk = namePattern.test(name);
    assert.equal(
      schemaOk,
      runtimeOk,
      `schema and normalizeConfig disagree on profile name "${name}" (schema=${schemaOk}, runtime=${runtimeOk})`,
    );
  }

  const configCases = [
    { version: 1, profiles: { default: {} } },
    { version: 1, $schema: "https://unpkg.com/tw-fade/tw-fade.config.schema.json", profiles: { default: { axis: "x", strength: 0, progressive: true } } },
    { version: 1, $schema: 123, profiles: { default: {} } },
    { version: 2, profiles: { default: {} } },
    { version: 1, extra: true, profiles: { default: {} } },
    { version: 1, profiles: {} },
    { version: 1, profiles: { a: {}, b: {}, c: {}, d: {} } },
    { version: 1, profiles: { a: {}, b: {}, c: {}, d: {}, e: {} } },
    { version: 1, profiles: { default: { axis: "z" } } },
    { version: 1, profiles: { default: { strength: -1 } } },
    { version: 1, profiles: { default: { progressive: { stops: 8 } } } },
    { version: 1, profiles: { default: { progressive: "true" } } },
    { version: 1, profiles: { default: { unknown: 1 } } },
  ];

  for (const sample of configCases) {
    const runtimeOk = acceptsConfigByRuntime(sample);
    const schemaOk = acceptsConfigBySchema(schema, sample);
    assert.equal(
      schemaOk,
      runtimeOk,
      `schema and normalizeConfig disagree on ${JSON.stringify(sample)} (schema=${schemaOk}, runtime=${runtimeOk})`,
    );
  }
});

test("package.json files, bin, and exports exist and .d.mts exports match runtime modules", async () => {
  const pkg = readJson("package.json");

  for (const entry of pkg.files) {
    assert.ok(fs.existsSync(path.join(root, entry)), `package.json files entry missing: ${entry}`);
  }
  for (const [cmd, target] of Object.entries(pkg.bin ?? {})) {
    assert.ok(fs.existsSync(path.join(root, target)), `package.json bin.${cmd} missing: ${target}`);
  }

  for (const [specifier, entry] of Object.entries(pkg.exports ?? {})) {
    const targets = typeof entry === "string" ? [entry] : Object.values(entry);
    for (const target of targets) {
      assert.ok(fs.existsSync(path.join(root, target)), `package.json exports["${specifier}"] missing: ${target}`);
    }
    if (typeof entry === "object" && entry.types && entry.import) {
      const runtime = await import(pathToFileURL(path.join(root, entry.import)).href);
      const runtimeExports = Object.keys(runtime).sort();
      const dts = fs.readFileSync(path.join(root, entry.types), "utf8");
      const dtsExports = [];
      if (/^export\s+default\b/m.test(dts)) dtsExports.push("default");
      for (const match of dts.matchAll(/^export\s+(?:declare\s+)?(?:function|const|let|var|class)\s+(\w+)/gm)) {
        dtsExports.push(match[1]);
      }
      dtsExports.sort();
      assert.deepEqual(
        dtsExports,
        runtimeExports,
        `${entry.types} value exports must match ${entry.import}`,
      );
    }
  }

  const blurDts = fs.readFileSync(path.join(root, "src/blur/index.d.mts"), "utf8");
  const outputBlock = blurDts.match(/export\s+interface\s+FadeBlurOutput\s*\{([^}]+)\}/);
  assert.ok(outputBlock, "src/blur/index.d.mts must declare FadeBlurOutput");
  const dtsOutputKeys = [...outputBlock[1].matchAll(/^\s*(\w+)\??\s*:/gm)].map((m) => m[1]).sort();
  const runtimeOutputKeys = Object.keys(renderFadeBlur({ scrollerHtml: "<div></div>" })).sort();
  assert.deepEqual(
    dtsOutputKeys,
    runtimeOutputKeys,
    "FadeBlurOutput interface keys in src/blur/index.d.mts must match renderFadeBlur() return value",
  );
});

test("all source, script, build, test, and demo JS/MJS files parse with node --check", () => {
  const dirs = ["src", "scripts", "build", "test"];
  const files = [
    path.join(root, "demo", "demo-animations.js"),
    path.join(root, "demo", "demo-controls.js"),
    path.join(root, "demo", "blur-lab.js"),
  ];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && /\.(?:m?js)$/.test(entry.name)) files.push(full);
    }
  };
  for (const dir of dirs) visit(path.join(root, dir));

  for (const file of files.sort()) {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  }
});
