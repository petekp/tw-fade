import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { compileBlur } from "../blur/precompile.mjs";
import { normalizeConfig, profileClass } from "./config.mjs";
import { extractMaskImages } from "../blur/compact.mjs";
export async function compileArtifacts(
  input,
  {
    assetBase = "./tw-fade/",
    extractMasks = assetBase !== undefined,
    stylesheetName = null,
  } = {},
) {
  const config = normalizeConfig(input);
  const base = await fs.readFile(
    new URL("../../dist/tw-fade.css", import.meta.url),
    "utf8",
  );
  const version = JSON.parse(
    await fs.readFile(new URL("../../package.json", import.meta.url)),
  ).version;
  const files = new Map(),
    banks = new Map(),
    css = [base],
    profiles = [],
    configurations = [];
  const viewport = ".fade-blur-frame > .fade-blur-scroll";
  for (const [name, profile] of Object.entries(config.profiles)) {
    const className = profileClass(name, profile);
    const selector = `${viewport}.${className}`;
    const generated = compileBlur({
      axis: profile.axis,
      strength: profile.strength,
      progressive: profile.progressive !== false,
      stops: profile.progressive ? profile.progressive.stops : 8,
      selector,
      viewportSelector: viewport,
    });
    css.push(generated.css);
    banks.set(
      generated.prefix,
      `<defs>${generated.definitions}</defs><metadata id="${generated.readyId}"></metadata>`,
    );
    for (const asset of generated.assets) files.set(asset.fileName, asset.data);
    profiles.push({ name, className, ...profile });
    configurations.push(generated.configuration);
  }
  css.push(
    `.fade-blur-frame:has(> .fade-blur-scroll){contain:layout;overflow:visible;border-radius:var(--fade-blur-corner-radius,0px)}:where(.fade-blur-frame:has(> .fade-blur-scroll)){min-inline-size:0}:where(${viewport}){position:relative;overflow:auto;border-radius:0;clip-path:inset(0 round var(--fade-blur-corner-radius,0px))}.fade-blur-frame:has(> :where(.fade-blur-scroll):focus-visible){outline:auto}:where(${viewport}):focus-visible{outline:none}@media(forced-colors:active){.fade-blur-frame > .fade-blur-scroll{filter:none!important;box-shadow:none!important}}`,
  );
  const configHash = createHash("sha256")
    .update(JSON.stringify(config))
    .digest("hex");
  const stylesheet = css.join("\n");
  const cssFileName =
    stylesheetName ??
    "blur-" +
      createHash("sha256").update(stylesheet).digest("hex").slice(0, 16) +
      ".css";
  files.set(cssFileName, stylesheet);
  files.set(
    "manifest.json",
    JSON.stringify(
      { version, configHash, profiles, stylesheet: cssFileName },
      null,
      2,
    ) + "\n",
  );
  const rawDefinitions = [...banks.values()].join("");
  const extracted =
    extractMasks && assetBase !== undefined
      ? extractMaskImages(rawDefinitions, assetBase)
      : { definitions: rawDefinitions, images: new Map() };
  for (const [name, data] of extracted.images) files.set(name, data);
  return {
    config,
    files,
    cssFileName,
    stylesheet,
    definitions: extracted.definitions,
    images: extracted.images,
    configHash,
    profiles,
    configurations,
  };
}
