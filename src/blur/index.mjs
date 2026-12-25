import { parseFragment, serialize } from "parse5";
import { createHash, randomUUID } from "node:crypto";
import { horizontalBands, layerTierRules } from "./precompile.mjs";
import { bandPad, deadZone } from "./schedule.mjs";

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

// The opacity classes sit on the frame here, so the frame computes the fade and
// needs the transparent edge, not the scroller. An edge gets one while it is
// selected for blur (0 or 1) and its mode is auto (-1) or always (1), not none (0).
function deadzoneRules(frame, size) {
  const edges = ["t", "b", "l", "r"];
  const active = edges.map((edge) => {
    const mode = `var(--tw-fade-blur-mode-${edge},0)`;
    return `--tw-fade-deadzone-${edge}:calc(${size}*var(--tw-fade-blur-selected-${edge},0)*${mode}*${mode})`;
  });
  const cleared = edges.map((edge) => `--tw-fade-deadzone-${edge}:0px!important`);
  return `${frame}:not(.fade-blur-mask){${active.join(";")}}
  @media (forced-colors:active),(prefers-reduced-transparency:reduce){${frame}{${cleared.join(";")}}}`;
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
  if (typeof progressive !== "boolean")
    throw new TypeError("progressive must be a boolean");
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
  const config = JSON.stringify([key, strength, size, cornerRadius, progressive]);
  const instance =
    "blur-" +
    (key === undefined
      ? randomUUID()
      : createHash("sha256").update(config).digest("hex").slice(0, 16));
  const generated = parseFragment("<div></div>");
  const frame = generated.childNodes[0];
  setAttribute(
    scroller,
    "class",
    mergeClassNames(getAttribute(scroller, "class"), "tw-fade-scroll"),
  );
  setAttribute(
    frame,
    "class",
    mergeClassNames("tw-fade-generated", "fade-blur-frame", instance, className),
  );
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
  const layers =
    progressive && strength > 0
      ? parseFragment(
          '<span class="fade-blur-layer" aria-hidden="true"></span>'.repeat(4),
        ).childNodes
      : [];
  frame.childNodes = [scroller, ...layers];
  for (const child of frame.childNodes) child.parentNode = frame;
  const deadzoneCss =
    strength > 0 ? deadzoneRules(`.${instance}`, deadZone(strength)) : "";
  const progressiveTierCss = layers.length
    ? `.${instance}:is(.fade-blur-y,.fade-blur-top,.fade-blur-bottom,.fade-blur-x,.fade-blur-start,.fade-blur-end){${layerTierRules(strength)}}`
    : "";
  const css = `.${instance}{
    --tw-fade-size:${size * 100}%;--tw-fade-blur-strength:${strength}px;
    --tw-band-size:${size * 100}%;--tw-band-strength:${strength}px;
    --tw-band-pad:${bandPad(strength)};
    --tw-band-content:${strength ? '""' : "none"};--tw-fade-blur-corner-radius:${cornerRadius}px;
    ${layers.length ? "--tw-band-layer-display:contents;" : ""}
  }
  ${deadzoneCss}
  .${instance}:is(.fade-blur-x,.fade-blur-start,.fade-blur-end){${horizontalBands}}
  ${progressiveTierCss}
  ${strength === 0 ? `.${instance}::before,.${instance}::after,.${instance} > .fade-blur-layer{display:none!important;content:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}` : ""}`;
  return { html: serialize(generated), css };
}
