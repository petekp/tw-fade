import { parseFragment, serialize } from "parse5";
import { createHash } from "node:crypto";
import { isValidAssetBase } from "./compact.mjs";
import { renderBlurFrame, renderSourceFilter, renderSamplingStyles } from "./renderer.mjs";

const nativeScrollElements = new Set([
  "div",
  "section",
  "article",
  "aside",
  "main",
  "nav",
  "ul",
  "ol",
]);
const getAttribute = (node, name) =>
  node.attrs.find((attribute) => attribute.name === name)?.value;
function setAttribute(node, name, value) {
  const existing = node.attrs.find((attribute) => attribute.name === name);
  if (existing) existing.value = value;
  else node.attrs.push({ name, value });
}
function isOwnedGeometryUtility(name) {
  return /(?:^|:)[!]?(fade-size|fade-clear|rounded)(-|!|$)/.test(name);
}
function isUnsupportedFrameUtility(name) {
  const hasOwnedGeometry = isOwnedGeometryUtility(name);
  const hasEffectVariant = /:!?fade($|-|!)/.test(name);
  const hasStrengthUtility = /^!?fade-blur-(sm|md|lg|\[)/.test(name);
  const isEffectUtility = /^!?fade($|-|!)/.test(name);
  const hasImportantMarker = name.startsWith("!") || name.endsWith("!");
  const hasImportantEffect = isEffectUtility && hasImportantMarker;
  return (
    hasOwnedGeometry ||
    hasEffectVariant ||
    hasStrengthUtility ||
    hasImportantEffect
  );
}
function mergeClassNames(...values) {
  return [
    ...new Set(
      values.flatMap((value) => value?.split(/\s+/).filter(Boolean) ?? []),
    ),
  ].join(" ");
}

export function renderFadeBlur({
  scrollerHtml,
  key,
  strength = 3,
  progressive = false,
  className = "fade-blur-y",
  size = 0.2,
  cornerRadius = 0,
  attributes = {},
  assetBase = "./tw-fade-assets/",
} = {}) {
  const validKey =
    key === undefined || (typeof key === "string" && key.trim().length > 0);
  if (!validKey)
    throw new TypeError("key must be a non-empty string when provided");
  const validAttributes =
    attributes !== null &&
    typeof attributes === "object" &&
    !Array.isArray(attributes);
  if (!validAttributes)
    throw new TypeError("attributes must be an object of string values");
  for (const [name, value] of Object.entries(attributes)) {
    const isSupportedAttribute =
      /^(id|dir|lang|role|title|aria-[a-z-]+|data-[a-z-]+)$/.test(name);
    if (!isSupportedAttribute || typeof value !== "string")
      throw new TypeError(`Unsupported frame attribute: ${name}`);
  }
  if (!isValidAssetBase(assetBase))
    throw new TypeError(
      "assetBase must be a relative path, root path, or HTTPS URL ending in /",
    );
  const progressiveEnabled = progressive !== false;
  const hasProgressiveOptions =
    typeof progressive === "object" &&
    progressive !== null &&
    !Array.isArray(progressive);
  const hasValidProgressiveMode =
    typeof progressive === "boolean" || hasProgressiveOptions;
  if (!hasValidProgressiveMode)
    throw new TypeError("progressive must be a boolean or an options object");
  const progressiveOptions = hasProgressiveOptions ? progressive : {};
  const unknownOption = Object.keys(progressiveOptions).find(
    (name) => !["stops", "easing"].includes(name),
  );
  if (unknownOption)
    throw new TypeError(`Unknown progressive option: ${unknownOption}`);
  const stops =
    progressiveOptions.stops === undefined ? 8 : progressiveOptions.stops;
  const easing =
    progressiveOptions.easing === undefined
      ? "smoothstep"
      : progressiveOptions.easing;
  const hasValidStops = Number.isInteger(stops) && stops >= 2 && stops <= 12;
  if (!hasValidStops)
    throw new TypeError("progressive stops must be an integer from 2 to 12");
  const hasValidEasing = ["smoothstep", "linear"].includes(easing);
  if (!hasValidEasing)
    throw new TypeError("progressive easing must be smoothstep or linear");
  const hasValidStrength = Number.isFinite(strength) && strength >= 0;
  const hasValidSize = Number.isFinite(size) && size > 0 && size < 0.5;
  const hasValidRadius = Number.isFinite(cornerRadius) && cornerRadius >= 0;
  if (!hasValidStrength)
    throw new TypeError(
      "strength must be a finite, nonnegative number of CSS pixels",
    );
  if (!hasValidSize)
    throw new TypeError(
      "size must be a viewport fraction greater than 0 and less than 0.5",
    );
  if (!hasValidRadius)
    throw new TypeError(
      "cornerRadius must be a finite, nonnegative number of CSS pixels",
    );
  if (typeof scrollerHtml !== "string" || typeof className !== "string")
    throw new TypeError("scrollerHtml and className must be strings");
  const classes = className.split(/\s+/).filter(Boolean);
  const unsupportedClass = classes.find(isUnsupportedFrameUtility);
  if (unsupportedClass)
    throw new TypeError(
      `${unsupportedClass} is not supported by the generator; use its generation options`,
    );
  const fragment = parseFragment(scrollerHtml);
  const roots = fragment.childNodes.filter(
    (node) => node.tagName || (node.nodeName === "#text" && node.value.trim()),
  );
  const scroller = roots[0];
  const hasOneNativeScroller =
    roots.length === 1 && nativeScrollElements.has(scroller?.tagName);
  if (!hasOneNativeScroller)
    throw new TypeError(
      "scrollerHtml must contain exactly one native HTML scroll container",
    );
  const scrollerClasses = (getAttribute(scroller, "class") ?? "").split(/\s+/);
  const hasEffectOnScroller = scrollerClasses.some((name) =>
    /(?:^|:)!?fade($|-|!)/.test(name),
  );
  if (hasEffectOnScroller)
    throw new TypeError(
      "Put fade and blur classes in className, not on the scrolling element",
    );
  const unsupportedScrollerGeometry = scrollerClasses.find(
    isOwnedGeometryUtility,
  );
  if (unsupportedScrollerGeometry)
    throw new TypeError(
      `${unsupportedScrollerGeometry} is not supported on the scroller; use the generation options`,
    );
  const placeholder = "blur-__tw_fade_placeholder__";
  if (key !== undefined) {
    const inputs = [
      key,
      scrollerHtml,
      className,
      assetBase,
      ...Object.entries(attributes).flat(),
    ];
    if (inputs.some((value) => value.includes(placeholder)))
      throw new TypeError("Input must not contain internal placeholder");
  }
  const scrollerDirection = getAttribute(scroller, "dir");
  const normalizedScrollerDirection = scrollerDirection?.toLowerCase();
  if (
    normalizedScrollerDirection !== undefined &&
    !["ltr", "rtl", "auto"].includes(normalizedScrollerDirection)
  )
    throw new TypeError("scroller dir must be ltr, rtl, or auto");
  const normalizedAttributeDirection = attributes.dir?.toLowerCase();
  const hasUnsupportedAutomaticDirection =
    normalizedAttributeDirection === "auto" ||
    (normalizedScrollerDirection === "auto" &&
      normalizedAttributeDirection === undefined);
  if (hasUnsupportedAutomaticDirection)
    throw new TypeError(
      "Automatic direction is not supported reliably in Safari; provide attributes.dir as ltr or rtl",
    );
  if (
    normalizedAttributeDirection !== undefined &&
    !["ltr", "rtl"].includes(normalizedAttributeDirection)
  )
    throw new TypeError("attributes.dir must be ltr or rtl");
  const normalizedFrameDirection =
    normalizedAttributeDirection ?? normalizedScrollerDirection;
  const sourceData = Buffer.from(renderSourceFilter(strength));
  const sourceDigest = createHash("sha256").update(sourceData).digest("hex");
  const sourceFileName = `${sourceDigest}.svg`;
  const generated = parseFragment(
    renderBlurFrame({
      radius: strength,
      progressive: progressiveEnabled,
      stops,
      easing,
      band: size,
      id: key !== undefined ? placeholder : undefined,
    }),
  );
  const frame = generated.childNodes.find((node) => node.tagName === "div");
  const definitions = frame.childNodes.find((node) => node.tagName === "svg");
  const clipStyle = `clip-path:inset(0 round ${cornerRadius}px)`;
  setAttribute(
    scroller,
    "class",
    mergeClassNames(getAttribute(scroller, "class"), "tw-fade-scroll"),
  );
  setAttribute(
    frame,
    "class",
    mergeClassNames("tw-fade-generated", "fade-blur-frame", className),
  );
  const generatedStyle = getAttribute(frame, "style");
  setAttribute(
    frame,
    "style",
    `${generatedStyle};--tw-blur-generated-source:url("${assetBase}${sourceFileName}#source");--tw-fade-blur-strength:${strength}px;border-radius:${cornerRadius}px`,
  );
  setAttribute(definitions, "class", "tw-fade-definitions");
  if (normalizedFrameDirection !== undefined)
    setAttribute(frame, "dir", normalizedFrameDirection);
  const shouldInheritFrameDirection =
    scrollerDirection !== undefined &&
    normalizedFrameDirection !== normalizedScrollerDirection;
  if (shouldInheritFrameDirection)
    scroller.attrs = scroller.attrs.filter(
      (attribute) => attribute.name !== "dir",
    );
  else if (scrollerDirection !== undefined)
    setAttribute(scroller, "dir", normalizedScrollerDirection);
  for (const [name, value] of Object.entries(attributes)) {
    setAttribute(frame, name, name === "dir" ? normalizedFrameDirection : value);
  }
  const rules = [];
  const assets = new Map([
    [
      sourceFileName,
      { fileName: sourceFileName, contentType: "image/svg+xml", data: sourceData },
    ],
  ]);
  const instance = definitions.childNodes[0].childNodes
    .find((node) => node.tagName === "filter")
    .attrs.find((attribute) => attribute.name === "id").value;
  const clipClass = `${instance}-clip`;
  const readyId = `${instance}-ready`;
  const readyMarker = parseFragment(`<svg><metadata id="${readyId}"></metadata></svg>`).childNodes[0].childNodes[0];
  readyMarker.parentNode = definitions;
  definitions.childNodes.push(readyMarker);
  setAttribute(
    scroller,
    "class",
    mergeClassNames(getAttribute(scroller, "class"), clipClass),
  );
  rules.push(`.${clipClass}{${clipStyle}}`);
  const scrollerSelector = `.tw-fade-generated > .${clipClass}`;
  const activeSelector = `.tw-fade-generated:has(> .tw-fade-definitions > #${readyId}):is(.fade-blur,.fade-blur-x,.fade-blur-y,.fade-blur-top,.fade-blur-bottom,.fade-blur-start,.fade-blur-end) > .${clipClass}`;
  rules.push(renderSamplingStyles(scrollerSelector, activeSelector));
  if (strength === 0) rules.push(`.${clipClass}{filter:none!important;box-shadow:none!important}`);
  let styleIndex = 0;
  function extractGeneratedResources(node) {
    if (node === scroller) return;
    if (node.attrs) {
      const style = getAttribute(node, "style");
      if (style !== undefined) {
        const styleClass = `${instance}-${styleIndex++}`;
        setAttribute(
          node,
          "class",
          mergeClassNames(getAttribute(node, "class"), styleClass),
        );
        rules.push(`.${styleClass}{${style}}`);
        node.attrs = node.attrs.filter(
          (attribute) => attribute.name !== "style",
        );
      }
      const image = getAttribute(node, "href");
      if (
        node.tagName === "feImage" &&
        image?.startsWith("data:image/png;base64,")
      ) {
        const data = Buffer.from(
          image.slice("data:image/png;base64,".length),
          "base64",
        );
        const digest = createHash("sha256").update(data).digest("hex");
        const fileName = `${digest}.png`;
        assets.set(fileName, { fileName, contentType: "image/png", data });
        setAttribute(node, "href", assetBase + fileName);
      }
    }
    for (const child of node.childNodes ?? []) extractGeneratedResources(child);
  }
  extractGeneratedResources(frame);
  if (key !== undefined) {
    const finalId =
      "blur-" +
      createHash("sha256")
        .update(JSON.stringify([key, serialize(definitions), rules.join("\n")]))
        .digest("hex")
        .slice(0, 16);
    for (const attributeName of ["class", "id", "style"]) {
      const current = getAttribute(frame, attributeName);
      if (current !== undefined) {
        setAttribute(
          frame,
          attributeName,
          current.replaceAll(placeholder, finalId),
        );
      }
    }
    const scrollerClass = getAttribute(scroller, "class");
    if (scrollerClass !== undefined) {
      setAttribute(
        scroller,
        "class",
        scrollerClass.replaceAll(placeholder, finalId),
      );
    }
    function replaceInDefinitions(node) {
      for (const attribute of node.attrs ?? []) {
        if (attribute.value.includes(placeholder)) {
          attribute.value = attribute.value.replaceAll(placeholder, finalId);
        }
      }
      for (const child of node.childNodes ?? []) replaceInDefinitions(child);
    }
    replaceInDefinitions(definitions);
    for (let index = 0; index < rules.length; index++) {
      rules[index] = rules[index].replaceAll(placeholder, finalId);
    }
  }
  frame.childNodes = [scroller, definitions];
  scroller.parentNode = frame;
  definitions.parentNode = frame;
  return {
    html: serialize(generated),
    css: rules.join("\n"),
    assets: [...assets.values()],
  };
}
