import { parseFragment, serializeOuter } from "parse5";
import { createHash } from "node:crypto";
const walk = (node) => [node, ...(node.childNodes ?? []).flatMap(walk)];
const numericAttributes = new Set([
  "tableValues",
  "kernelMatrix",
  "values",
  "stdDeviation",
  "x",
  "y",
  "width",
  "height",
  "dx",
  "dy",
  "flood-opacity",
  "exponent",
]);
export function compactDefinitions(markup) {
  const fragment = parseFragment(
    `<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`,
  ).childNodes[0];
  for (const filter of walk(fragment).filter(
    (node) => node.tagName === "filter",
  )) {
    const primitives = filter.childNodes.filter((node) => node.tagName);
    const names = new Map(
      primitives
        .filter((node) => node.attrs.some((attr) => attr.name === "result"))
        .map((node, index) => [
          node.attrs.find((attr) => attr.name === "result").value,
          "r" + index,
        ]),
    );
    for (const node of walk(filter))
      for (const attr of node.attrs ?? []) {
        if (
          ["in", "in2", "result"].includes(attr.name) &&
          names.has(attr.value)
        )
          attr.value = names.get(attr.value);
        if (numericAttributes.has(attr.name))
          attr.value = attr.value.replace(/(^|[\s,-])(-?)0\.(\d+)/g, "$1$2.$3");
      }
  }
  return fragment.childNodes
    .map(serializeOuter)
    .join("")
    .replace(/<([A-Za-z][A-Za-z0-9-]*)([^>]*)><\/\1>/g, "<$1$2/>");
}
export function isValidAssetBase(value) {
  return (
    typeof value === "string" &&
    /^(?:\.\.?\/|\/(?!\/)|https:\/\/[^/\s<>"'?#\\]+\/)/.test(value) &&
    value.endsWith("/") &&
    !/[\s<>"'?#\\]/.test(value)
  );
}
export function extractMaskImages(markup, assetBase) {
  const images = new Map();
  const definitions = markup.replace(
    /data:image\/png;base64,([A-Za-z0-9+/=]+)/g,
    (_, encoded) => {
      const data = Buffer.from(encoded, "base64");
      const fileName =
        "mask-" +
        createHash("sha256").update(data).digest("hex").slice(0, 16) +
        ".png";
      images.set(fileName, data);
      return assetBase + fileName;
    },
  );
  return { definitions, images };
}
