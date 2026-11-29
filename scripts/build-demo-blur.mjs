import fs from "node:fs/promises";
import { parse, serializeOuter } from "parse5";
import { renderFadeBlur } from "tw-fade/blur";
import { buildDemoSources, readDemoTemplate } from "./demo-sources.mjs";

const demo = new URL("../demo/", import.meta.url);
await buildDemoSources();
const template = await readDemoTemplate();
const document = parse(template, { sourceCodeLocationInfo: true });
const frames = [];
function findFrames(node) {
  const classes =
    node.attrs
      ?.find((attribute) => attribute.name === "class")
      ?.value.split(/\s+/) ?? [];
  if (classes.includes("fade-blur-frame")) frames.push(node);
  for (const child of node.childNodes ?? []) findFrames(child);
}
findFrames(document);
const generatedDirectory = new URL("generated/", demo);
await fs.mkdir(generatedDirectory, { recursive: true });
const assets = new Map();
for (const progressive of [false, true]) {
  for (const strength of [3, 6, 12]) {
    for (const size of [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4]) {
      const name = `${progressive ? "progressive" : "standard"}-${strength}-${Math.round(size * 100)}`;
      const isDefault = !progressive && strength === 6 && size === 0.2;
      const cssFile = isDefault ? "generated-blur.css" : `generated/${name}.css`;
      const prefix = isDefault ? "./" : "../";
      const replacements = [];
      const styles = [];
      for (const [frameIndex, frame] of frames.entries()) {
        const classes = frame.attrs
          .find((attribute) => attribute.name === "class")
          .value.split(/\s+/);
        const scroller = frame.childNodes.find(
          (node) => node.tagName && node.tagName !== "svg",
        );
        const attributes = Object.fromEntries(
          frame.attrs
            .filter((attribute) => attribute.name !== "class")
            .map((attribute) => [attribute.name, attribute.value]),
        );
        const isAdvanced = classes.includes("option-demo-panel");
        const output = renderFadeBlur({
          key: `demo-frame-${frameIndex}`,
          scrollerHtml: serializeOuter(scroller),
          className: classes
            .filter(
              (name) => name !== "fade-blur-frame" && !/^fade-size-/.test(name),
            )
            .join(" "),
          strength: isAdvanced ? strength : 6,
          progressive: isAdvanced && progressive,
          size: isAdvanced ? size : .2,
          cornerRadius: 8,
          attributes,
          assetBase: `${prefix}generated/`,
        });
        replacements.push({ ...frame.sourceCodeLocation, html: output.html });
        styles.push(output.css);
        for (const asset of output.assets)
          assets.set(asset.fileName, asset.data);
      }
      let html = template;
      for (const replacement of replacements.reverse()) {
        html =
          html.slice(0, replacement.startOffset) +
          replacement.html +
          html.slice(replacement.endOffset);
      }
      html = html.replace(
        "<body",
        `<body data-blur-page-base="${prefix}" data-blur-strength="${strength}" data-blur-size="${size}" data-blur-progressive="${progressive}"`,
      );
      if (!isDefault) html = html.replace(/\b(href|src)="\.\//g, '$1="../');
      html = html.replace(
        "</head>",
        `<link rel="stylesheet" data-generated-blur-styles href="${isDefault ? "./generated-blur.css" : `./${name}.css`}">\n</head>`,
      );
      await fs.writeFile(
        new URL(isDefault ? "index.html" : `generated/${name}.html`, demo),
        html,
      );
      await fs.writeFile(
        new URL(cssFile, demo),
        styles.join("\n"),
      );
    }
  }
}
for (const [fileName, data] of assets)
  await fs.writeFile(new URL(fileName, generatedDirectory), data);
for (const entry of await fs.readdir(generatedDirectory, { withFileTypes: true })) {
  if (
    entry.isFile() &&
    /^[a-f0-9]{64}\.(png|svg)$/.test(entry.name) &&
    !assets.has(entry.name)
  ) {
    await fs.rm(new URL(entry.name, generatedDirectory), { force: true });
  }
}
console.log(
  `Built 42 demo configurations with ${frames.length} generated frames and ${assets.size} shared assets`,
);
