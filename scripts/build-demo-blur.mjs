import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { parse, serializeOuter } from "parse5";
import { renderFadeBlur } from "tw-fade/blur";
import { buildDemoSources, readDemoTemplate } from "./demo-sources.mjs";

const demo = new URL("../demo/", import.meta.url);
const advancedStrengths = [3, 6, 12];
const advancedSizes = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4];
const exampleStrength = 6;
const exampleSize = 0.2;
const initialAdvancedConfiguration = "standard-6-20";
const initialExampleConfiguration = "standard";

function findFrames(node, frames = []) {
  const classes =
    node.attrs
      ?.find((attribute) => attribute.name === "class")
      ?.value.split(/\s+/) ?? [];
  if (classes.includes("fade-blur-frame")) frames.push(node);
  for (const child of node.childNodes ?? []) findFrames(child, frames);
  return frames;
}

function profileName(progressive) {
  return progressive ? "progressive" : "standard";
}

function advancedConfigurations() {
  return [false, true].flatMap((progressive) =>
    advancedStrengths.flatMap((strength) =>
      advancedSizes.map((size) => ({
        name: `${profileName(progressive)}-${strength}-${Math.round(size * 100)}`,
        progressive,
        strength,
        size,
      })),
    ),
  );
}

function exampleConfigurations() {
  return [false, true].map((progressive) => ({
    name: profileName(progressive),
    progressive,
    strength: exampleStrength,
    size: exampleSize,
  }));
}

function instanceClass(html) {
  const match = html.match(/\bblur-[0-9a-f]{16}\b/);
  if (!match) throw new Error("renderFadeBlur output has no instance class");
  return match[0];
}

export async function compileDemoBlur() {
  const template = await readDemoTemplate();
  const document = parse(template, { sourceCodeLocationInfo: true });
  const frames = findFrames(document);
  const replacements = [];
  const styles = [];
  for (const [frameIndex, frame] of frames.entries()) {
    const classes = frame.attrs
      .find((attribute) => attribute.name === "class")
      .value.split(/\s+/);
    const scroller = frame.childNodes.find(
      (node) => node.tagName && node.tagName !== "svg",
    );
    const isAdvanced = classes.includes("option-demo-panel");
    const isRingGraphic = classes.includes("blur-ring-frame");
    const attributes = Object.fromEntries(
      frame.attrs
        .filter((attribute) => attribute.name !== "class")
        .map((attribute) => [attribute.name, attribute.value]),
    );
    if (!isRingGraphic) {
      attributes["data-blur-config"] = isAdvanced
        ? initialAdvancedConfiguration
        : initialExampleConfiguration;
    }
    const render = ({ progressive, strength, size }) =>
      renderFadeBlur({
        key: `demo-frame-${frameIndex}`,
        scrollerHtml: serializeOuter(scroller),
        className: classes
          .filter(
            (name) => name !== "fade-blur-frame" && !/^fade-size-/.test(name),
          )
          .join(" "),
        strength,
        progressive,
        size,
        cornerRadius: isAdvanced || isRingGraphic ? 0 : 8,
        attributes,
      });
    const markup = render({
      progressive: true,
      strength: exampleStrength,
      size: isRingGraphic ? 0.44 : exampleSize,
    });
    replacements.push({ ...frame.sourceCodeLocation, html: markup.html });
    if (isRingGraphic) {
      styles.push(markup.css.trimEnd());
      continue;
    }
    const frameInstance = instanceClass(markup.html);
    const configurations = isAdvanced
      ? advancedConfigurations()
      : exampleConfigurations();
    for (const configuration of configurations) {
      const output = render(configuration);
      styles.push(
        output.css.replaceAll(
          `.${instanceClass(output.html)}`,
          `.${frameInstance}[data-blur-config="${configuration.name}"]`,
        ),
      );
    }
  }

  let html = template;
  for (const replacement of replacements.reverse()) {
    html =
      html.slice(0, replacement.startOffset) +
      replacement.html +
      html.slice(replacement.endOffset);
  }
  html = html.replace(
    "</head>",
    '<link rel="stylesheet" href="./generated-blur.css">\n</head>',
  );
  return { html, css: styles.join("\n"), frameCount: frames.length };
}

export async function buildDemoBlur() {
  await buildDemoSources();
  const { html, css, frameCount } = await compileDemoBlur();
  await fs.writeFile(new URL("index.html", demo), html);
  await fs.writeFile(new URL("generated-blur.css", demo), css);
  console.log(`Built the demo with ${frameCount} generated blur frames`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildDemoBlur();
}
