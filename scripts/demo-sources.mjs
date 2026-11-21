import fs from "node:fs/promises";

const demo = new URL("../demo/", import.meta.url);
const animationSections = [
  "spring",
  "hero",
  "copy-and-wave",
  "scroll-and-composable",
  "eased-tuner",
  "eased-curve",
];
const controlSections = [
  "state",
  "favicon-install",
  "surface-motion",
  "rail",
  "lexicon",
  "advanced",
  "pointer-events",
  "example-events",
  "configuration-events",
];
const styleSections = [
  "theme",
  "hero",
  "surface-picker",
  "rail-lexicon",
  "chat-patterns",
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

export async function buildDemoSources() {
  for (const [directory, names, extension, output] of [
    ["animations", animationSections, "js", "demo-animations.js"],
    ["controls", controlSections, "js", "demo-controls.js"],
    ["styles", styleSections, "css", "demo.css"],
  ]) {
    const parts = await Promise.all(
      names.map((name) =>
        fs.readFile(new URL(`${directory}/${name}.${extension}`, demo), "utf8"),
      ),
    );
    await fs.writeFile(new URL(output, demo), parts.join(""));
  }
}
