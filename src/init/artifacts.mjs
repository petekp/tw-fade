import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { compileBlur } from "../blur/precompile.mjs";
import { normalizeConfig, profileClass } from "./config.mjs";

export async function compileArtifacts(input, { stylesheetName = null } = {}) {
  const config = normalizeConfig(input);
  const base = await fs.readFile(
    new URL("../../dist/tw-fade.css", import.meta.url),
    "utf8",
  );
  const version = JSON.parse(
    await fs.readFile(new URL("../../package.json", import.meta.url)),
  ).version;
  const files = new Map(),
    css = [base, await fs.readFile(new URL("../blur.css", import.meta.url), "utf8")],
    profiles = [],
    configurations = [];
  const viewport = ".fade-blur-frame > .fade-blur-scroll";
  for (const [name, profile] of Object.entries(config.profiles)) {
    const className = profileClass(name, profile);
    const selector = `${viewport}.${className}`;
    const generated = compileBlur({
      axis: profile.axis,
      strength: profile.strength,
      progressive: profile.progressive,
      selector,
    });
    css.push(generated.css);
    profiles.push({ name, className, ...profile });
    configurations.push(generated.configuration);
  }
  css.push(
    `.fade-blur-frame:has(> .fade-blur-scroll){contain:layout;overflow:clip;border-radius:var(--fade-blur-corner-radius,0px)}:where(.fade-blur-frame:has(> .fade-blur-scroll)){min-inline-size:0}:where(${viewport}){position:relative;overflow:auto;border-radius:0}.fade-blur-frame:has(> :where(.fade-blur-scroll):focus-visible){outline:auto}:where(${viewport}):focus-visible{outline:none}@media(forced-colors:active){.fade-blur-frame > .fade-blur-scroll{filter:none!important;box-shadow:none!important}}`,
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
  return {
    config,
    files,
    cssFileName,
    stylesheet,
    configHash,
    profiles,
    configurations,
  };
}
