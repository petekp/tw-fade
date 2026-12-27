import fs from "node:fs/promises";

const demo = new URL("../demo/", import.meta.url);
const animationSections = [
  "spring",
  "hero",
  "copy-and-wave",
  "scroll-and-composable",
  "eased-tuner",
  "eased-curve",
  "anybg-fluid",
  "anybg-shader-effects",
  "anybg-shader-glsl",
  "anybg-shader-gl",
  "anybg-shader",
  "swell",
];
const controlSections = [
  "state",
  "palette-tooltip",
  "palette-caption",
  "favicon-install",
  "color-slider",
  "surface-motion",
  "rail",
  "lexicon",
  "fade-edge-morph",
  "advanced",
  "pointer-events",
  "example-events",
  "palette-drag",
  "configuration-events",
];
const styleSections = [
  "theme",
  "hero",
  "surface-picker",
  "rail-lexicon",
  "chat-patterns",
  "any-background",
  "floating-palette",
  "palette-dock",
  "advanced",
  "feature-graphics",
  "feature-motion",
];

export async function readDemoTemplate(
  file = "index.template.html",
  ancestors = [],
) {
  if (ancestors.includes(file))
    throw new Error(`Circular demo include: ${file}`);
  const source = await fs.readFile(new URL(file, demo), "utf8");
  const includes = [
    ...source.matchAll(/\{\{> (sections\/[a-zA-Z0-9-]+\.html)\}\}/g),
  ];
  let output = source;
  for (const include of includes.reverse()) {
    const content = await readDemoTemplate(include[1], [...ancestors, file]);
    output =
      output.slice(0, include.index) +
      content +
      output.slice(include.index + include[0].length);
  }
  return output;
}

export const demoSourceGroups = [
  ["animations", animationSections, "js", "demo-animations.js"],
  ["controls", controlSections, "js", "demo-controls.js"],
  ["styles", styleSections, "css", "demo.css"],
];

export async function compileDemoSources() {
  const outputs = new Map();
  for (const [directory, names, extension, output] of demoSourceGroups) {
    const entries = await fs.readdir(new URL(`${directory}/`, demo), {
      withFileTypes: true,
    });
    const suffix = `.${extension}`;
    const onDisk = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
      .map((entry) => entry.name.slice(0, -suffix.length));
    const registered = new Set(names);
    const unregistered = onDisk.filter((name) => !registered.has(name)).sort();
    if (unregistered.length > 0) {
      throw new Error(
        `Unregistered demo/${directory} partial(s): ${unregistered.map((name) => `${name}${suffix}`).join(", ")}. Add them to scripts/demo-sources.mjs.`,
      );
    }
    const parts = await Promise.all(
      names.map((name) =>
        fs.readFile(new URL(`${directory}/${name}${suffix}`, demo), "utf8"),
      ),
    );
    outputs.set(output, parts.join(""));
  }
  return outputs;
}

export async function buildDemoSources() {
  const outputs = await compileDemoSources();
  for (const [output, content] of outputs) {
    await fs.writeFile(new URL(output, demo), content);
  }
}
