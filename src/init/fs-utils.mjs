import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { normalizeConfig, defaultConfig } from "./config.mjs";

export const root = process.cwd();
export const wrapperName = "tw-fade.vite.mjs";
export const configName = "tw-fade.config.json";
export const viteConfigFiles = [
  "vite.config.mjs",
  "vite.config.js",
  "vite.config.ts",
  "vite.config.mts",
  "vite.config.cjs",
  "vite.config.cts",
];
export const directPluginFallback =
  "Add `twFade()` from 'tw-fade/vite' directly in your Vite config (see docs/blur.md#use-your-existing-vite-config-directly).";
export const nonViteFallback =
  "For SSR frameworks (Next, Astro, SvelteKit, Nuxt), run `npx tw-fade generate --help` (docs/blur-without-vite.md) or use `renderFadeBlur` from 'tw-fade/blur' (docs/blur-html-strings.md).";

export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const json = (value) => JSON.stringify(value, null, 2) + "\n";
export const walkHtml = (node) => [
  node,
  ...(node.childNodes ?? []).flatMap(walkHtml),
];

export async function read(file) {
  const target = path.join(root, file);
  const stat = await fs.lstat(target).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!stat) return null;
  if (stat.isSymbolicLink() || !stat.isFile())
    throw new Error(`Refusing to replace or follow ${file}`);
  return fs.readFile(target, "utf8");
}

export async function readOptionalFile(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function readOwnPackageJson() {
  return JSON.parse(
    await fs.readFile(new URL("../../package.json", import.meta.url), "utf8"),
  );
}

export async function projectConfiguration() {
  const input = await read(configName);
  if (input !== null) return normalizeConfig(JSON.parse(input));
  const packageText = await read("package.json");
  const receipt =
    packageText === null ? null : JSON.parse(packageText).twFade?.integration;
  const wrapper = await read(wrapperName);
  if (
    receipt?.format !== "tw-fade-vite-v1" ||
    wrapper === null ||
    hash(wrapper) !== receipt.files?.[wrapperName]
  )
    throw new Error(
      "No settings file or verified default setup. Create tw-fade.config.json, run `tw-fade init --dry-run`, or check inline plugin options in your Vite config.",
    );
  return defaultConfig();
}
