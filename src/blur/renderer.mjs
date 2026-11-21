import { maskImage } from "./mask-image.mjs";
import { randomUUID } from "node:crypto";

const roundSvgNumber = (value) => Number(value.toFixed(6));

const maxRadiusPerPass = 128;
const kernelWeightTotal = 65536;
const maximumFilterPrimitives = 199;
const filterBudgetError =
  "This configuration exceeds the supported filter budget; use fewer stops or a lower strength";

const paddingForRadius = (radius) => Math.max(6, Math.ceil(radius * 4) + 2);
const viewportBounds = 'x="0" y="0" width="100%" height="100%"';
const nativeBounds = 'x="0" y="0" width="200%" height="200%"';

export const samplingShadow = '-5px 0 0 #fff,0 -5px 0 #fff';

export function renderSamplingStyles(selector, activeSelector = selector) {
  return `@supports (-moz-appearance:none) or (-webkit-app-region:drag){${activeSelector}{box-shadow:${samplingShadow}}
@layer utilities{:where(${selector}){mask-image:linear-gradient(#000,#000);mask-repeat:no-repeat}}}
@media(forced-colors:active){${selector}{filter:none!important;box-shadow:none!important}}`;
}

function samplingPrimitives(padding = null) {
  const native = padding !== null;
  const box = native
    ? 'x="0" y="0" width="calc(100% + 1px)" height="calc(100% + 1px)"'
    : viewportBounds;
  const verticalBounds = native
    ? `x="${-padding}" y="0" width="calc(100% + ${padding * 2}px)" height="calc(100% + 1px)"`
    : box;
  const horizontalBounds = native
    ? `x="0" y="${-padding}" width="calc(100% + 1px)" height="calc(100% + ${padding * 2}px)"`
    : box;
  const primitives = [
    '<feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k2="1" x="-4" y="0" width="1" height="200%" result="verticalStrip"/>',
    '<feOffset in="verticalStrip" dx="4" dy="0" x="0" y="0" width="1" height="200%" result="verticalMoved"/>',
    `<feTile in="verticalMoved" ${verticalBounds} result="${native ? "verticalDomainRaw" : "verticalDomain"}"/>`,
    '<feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k2="1" x="0" y="-4" width="200%" height="1" result="horizontalStrip"/>',
    '<feOffset in="horizontalStrip" dx="0" dy="4" x="0" y="0" width="200%" height="1" result="horizontalMoved"/>',
    `<feTile in="horizontalMoved" ${horizontalBounds} result="${native ? "horizontalDomainRaw" : "horizontalDomain"}"/>`,
  ];
  if (native) {
    for (const axis of ['vertical', 'horizontal']) {
      primitives.push(`<feComponentTransfer in="${axis}DomainRaw" result="${axis}Domain"><feFuncA type="gamma" amplitude="1" exponent=".000001"/></feComponentTransfer>`);
    }
  }
  primitives.push(
    `<feComposite in="horizontalDomain" in2="verticalDomain" operator="in" ${box} result="viewportCoverage"/>`,
    `<feComposite in="SourceGraphic" in2="SourceGraphic" operator="arithmetic" k2="1" ${box} result="content"/>`,
  );
  if (native) return primitives;
  primitives.push(
    `<feConvolveMatrix in="content" order="3 1" targetX="1" targetY="0" kernelMatrix="1 0 1" divisor="1" edgeMode="none" preserveAlpha="false" ${box} result="horizontalNeighbors"/>`,
    `<feComposite in="horizontalNeighbors" in2="horizontalDomain" operator="out" ${box} result="horizontalMissing"/>`,
    `<feComposite in="content" in2="horizontalMissing" operator="arithmetic" k2="1" k3="1" ${box} result="horizontalFilled"/>`,
    `<feConvolveMatrix in="horizontalFilled" order="1 3" targetX="0" targetY="1" kernelMatrix="1 0 1" divisor="1" edgeMode="none" preserveAlpha="false" ${box} result="verticalNeighbors"/>`,
    `<feComposite in="verticalNeighbors" in2="verticalDomain" operator="out" ${box} result="verticalMissing"/>`,
    `<feComposite in="horizontalFilled" in2="verticalMissing" operator="arithmetic" k2="1" k3="1" ${box} result="sampleContent"/>`,
  );
  return primitives;
}

function paddingPrimitives(padding) {
  const wide = `x="${-padding}" y="0" width="calc(100% + ${padding * 2}px)" height="calc(100% + 1px)"`;
  const full = `x="${-padding}" y="${-padding}" width="calc(100% + ${padding * 2}px)" height="calc(100% + ${padding * 2}px)"`;
  const primitives = [];
  for (const [side, kernel, targetX] of [
    ['Left', '0 0 1', String(-padding)],
    ['Right', '1 0 0', 'calc(100% - 1px)'],
  ]) {
    primitives.push(
      `<feConvolveMatrix in="horizontalDomain" order="3 1" targetX="1" targetY="0" kernelMatrix="${kernel}" divisor="1" edgeMode="none" preserveAlpha="false" ${wide} result="shifted${side}Domain"/>`,
      `<feComposite in="horizontalDomain" in2="shifted${side}Domain" operator="out" ${wide} result="${side}Edge"/>`,
      `<feComposite in="content" in2="${side}Edge" operator="in" ${wide} result="${side}Sample"/>`,
      `<feMorphology in="${side}Sample" operator="dilate" radius="${padding} 0" ${wide} result="${side}Extended"/>`,
      `<feComposite in="${side}Extended" in2="horizontalDomain" operator="out" x="${targetX}" y="0" width="${padding + 1}" height="calc(100% + 1px)" result="padding${side}"/>`,
    );
  }
  primitives.push(
    `<feComposite in="content" in2="horizontalDomain" operator="in" ${wide} result="paddingCenterX"/>`,
    `<feComposite in="paddingCenterX" in2="paddingLeft" operator="arithmetic" k2="1" k3="1" ${wide} result="paddingX1"/>`,
    `<feComposite in="paddingX1" in2="paddingRight" operator="arithmetic" k2="1" k3="1" ${wide} result="paddedX"/>`,
  );
  for (const [side, kernel, targetY] of [
    ['Top', '0 0 1', String(-padding)],
    ['Bottom', '1 0 0', 'calc(100% - 1px)'],
  ]) {
    primitives.push(
      `<feConvolveMatrix in="verticalDomain" order="1 3" targetX="0" targetY="1" kernelMatrix="${kernel}" divisor="1" edgeMode="none" preserveAlpha="false" ${full} result="shifted${side}Domain"/>`,
      `<feComposite in="verticalDomain" in2="shifted${side}Domain" operator="out" ${full} result="${side}Edge"/>`,
      `<feComposite in="paddedX" in2="${side}Edge" operator="in" ${full} result="${side}Sample"/>`,
      `<feMorphology in="${side}Sample" operator="dilate" radius="0 ${padding}" ${full} result="${side}Extended"/>`,
      `<feComposite in="${side}Extended" in2="verticalDomain" operator="out" x="${-padding}" y="${targetY}" width="calc(100% + ${padding * 2}px)" height="${padding + 1}" result="padding${side}"/>`,
    );
  }
  primitives.push(
    `<feComposite in="paddedX" in2="verticalDomain" operator="in" ${full} result="paddingCenterY"/>`,
    `<feComposite in="paddingCenterY" in2="paddingTop" operator="arithmetic" k2="1" k3="1" ${full} result="paddingY1"/>`,
    `<feComposite in="paddingY1" in2="paddingBottom" operator="arithmetic" k2="1" k3="1" ${full} result="paddedContent"/>`,
  );
  return primitives;
}

export function renderSourceFilter(radius) {
  const padding = paddingForRadius(radius);
  const offset = padding + 4;
  const extent = padding + 8;
  const primitives = [...samplingPrimitives(padding), ...paddingPrimitives(padding)];
  primitives.push(
    '<feMorphology in="viewportCoverage" operator="dilate" radius="1" x="0" y="0" width="1" height="1" result="geometryProbe"/>',
    '<feTile in="geometryProbe" result="geometryReadyRaw"/>',
    '<feComponentTransfer in="geometryReadyRaw" result="geometryReady"><feFuncA type="gamma" amplitude="1" exponent=".000001"/></feComponentTransfer>',
    `<feOffset in="verticalDomain" dx="${-offset}" dy="0" x="${-offset}" y="0" width="4" height="200%" result="storedY"/>`,
    `<feOffset in="horizontalDomain" dx="0" dy="${-offset}" x="0" y="${-offset}" width="200%" height="4" result="storedX"/>`,
    `<feComposite in="geometryReady" in2="geometryReady" operator="arithmetic" k2="1" x="${-offset}" y="${-offset}" width="4" height="4" result="storedReady"/>`,
    '<feMerge result="prepared"><feMergeNode in="paddedContent"/><feMergeNode in="storedY"/><feMergeNode in="storedX"/><feMergeNode in="storedReady"/></feMerge>',
    '<feComposite in="prepared" in2="geometryReady" operator="in" result="preparedPixels"/>',
    '<feComposite in="SourceGraphic" in2="geometryReady" operator="out" result="originalPixels"/>',
    '<feComposite in="preparedPixels" in2="originalPixels" operator="arithmetic" k2="1" k3="1"/>',
  );
  return `<svg xmlns="http://www.w3.org/2000/svg"><defs><filter id="source" filterUnits="userSpaceOnUse" x="${-extent}" y="${-extent}" width="calc(100% + ${extent * 2}px)" height="calc(100% + ${extent * 2}px)" color-interpolation-filters="sRGB">${primitives.join('')}</filter></defs></svg>`;
}

function nativeSourcePrimitives(radius) {
  const offset = paddingForRadius(radius) + 4;
  const primitives = [];
  for (const [axis, dx, dy, x, y, width, height] of [
    ['Y', offset, 0, 1, 0, '2', '200%'],
    ['X', 0, offset, 0, 1, '200%', '2'],
    ['Ready', offset, offset, 1, 1, '2', '2'],
  ]) {
    primitives.push(
      `<feOffset in="SourceGraphic" dx="${dx}" dy="${dy}" result="shifted${axis}Metadata"/>`,
      `<feComposite in="shifted${axis}Metadata" in2="shifted${axis}Metadata" operator="arithmetic" k2="1" x="${x}" y="${y}" width="${width}" height="${height}" result="${axis}Metadata"/>`,
      `<feTile in="${axis}Metadata" ${nativeBounds} result="${axis}CoverageRaw"/>`,
      `<feComponentTransfer in="${axis}CoverageRaw" result="${axis}Coverage"><feFuncA type="gamma" amplitude="1" exponent=".000001"/></feComponentTransfer>`,
    );
  }
  primitives.push(
    '<feComposite in="XCoverage" in2="YCoverage" operator="in" result="viewportCoverage"/>',
    '<feFlood flood-color="white" result="opaqueDomain"/>',
    '<feComposite in="opaqueDomain" in2="ReadyCoverage" operator="out" result="notReady"/>',
    '<feComposite in="viewportCoverage" in2="notReady" operator="over" result="effectiveDomain"/>',
    '<feComposite in="SourceGraphic" in2="effectiveDomain" operator="in" result="content"/>',
  );
  return primitives;
}

export function renderBlurFrame({ radius, band, progressive, stops, easing, axis }) {
  const id = `blur-${randomUUID()}`;
  const count = progressive ? stops : 1;
  const totalConvolutionPasses = Array.from({ length: count }, (_, index) =>
    Math.max(
      1,
      Math.ceil(((radius * (index + 1)) / count / maxRadiusPerPass) ** 2),
    ),
  ).reduce((sum, passes) => sum + passes, 0);
  const fitsConvolutionBudget =
    Number.isSafeInteger(totalConvolutionPasses) &&
    totalConvolutionPasses <= Math.floor(maximumFilterPrimitives / 2);
  if (!fitsConvolutionBudget) throw new RangeError(filterBudgetError);
  const renderFilter = (mode) => {
    const useNativeGaussian = mode === "native";
    const useSamplingGeometry = mode !== "portable";
    const contentSource = useSamplingGeometry ? "content" : "SourceGraphic";
    let sourcePrimitives = [];
    if (useNativeGaussian) sourcePrimitives = nativeSourcePrimitives(radius);
    else if (useSamplingGeometry) sourcePrimitives = samplingPrimitives();
    const activationPrimitives = [
      `<feFlood flood-color="white" style="flood-opacity:var(--tw-blur-generated-t,1)" result="leading"/>`,
      `<feFlood flood-color="white" style="flood-opacity:var(--tw-blur-generated-b,1)" result="trailing"/>`,
      `<feFlood flood-color="white" style="flood-opacity:var(--tw-blur-generated-l,1)" result="horizontalLeading"/>`,
      `<feFlood flood-color="white" style="flood-opacity:var(--tw-blur-generated-r,1)" result="horizontalTrailing"/>`,
    ].filter(primitive => !axis || (axis === "y" ? !primitive.includes('result="horizontal') : primitive.includes('result="horizontal')));
    const primitives = [...sourcePrimitives, ...activationPrimitives];
    for (let level = 1; level <= count; level++) {
      const currentRadius = (radius * level) / count;
      const blurSource = mode === "geometry" ? "sampleContent" : "SourceGraphic";
      if (useNativeGaussian) {
        primitives.push(
          `<feGaussianBlur in="${blurSource}" stdDeviation="${roundSvgNumber(currentRadius)}" result="blur${level}"/>`,
        );
      } else {
        const sigma = currentRadius;
        const passes = Math.max(1, Math.ceil((sigma / maxRadiusPerPass) ** 2));
        const passSigma = sigma / Math.sqrt(passes);
        const half = Math.ceil(passSigma * 3);
        const values = Array.from({ length: half * 2 + 1 }, (_, i) =>
          passSigma === 0 ? 1 : Math.exp(-(((i - half) / passSigma) ** 2) / 2),
        );
        const sum = values.reduce((a, b) => a + b, 0);
        const kernel = values.map((value) =>
          Math.round((value / sum) * kernelWeightTotal),
        );
        kernel[half] += kernelWeightTotal - kernel.reduce((a, b) => a + b, 0);
        for (let pass = 0; pass < passes; pass++) {
          const input = pass === 0 ? blurSource : `blur${level}pass${pass - 1}`;
          const output =
            pass === passes - 1 ? `blur${level}` : `blur${level}pass${pass}`;
          primitives.push(
            `<feConvolveMatrix in="${input}" order="${kernel.length} 1" targetX="${half}" targetY="0" kernelMatrix="${kernel.join(" ")}" divisor="${kernelWeightTotal}" edgeMode="duplicate" preserveAlpha="false" result="blurX${level}pass${pass}"/>`,
            `<feConvolveMatrix in="blurX${level}pass${pass}" order="1 ${kernel.length}" targetX="0" targetY="${half}" kernelMatrix="${kernel.join(" ")}" divisor="${kernelWeightTotal}" edgeMode="duplicate" preserveAlpha="false" result="${output}"/>`,
          );
        }
      }
    }
    const edges = [
      ["y", false, band, "leading"],
      ["y", true, band, "trailing"],
      ["x", false, band, "horizontalLeading"],
      ["x", true, band, "horizontalTrailing"],
    ].filter(([edgeAxis]) => !axis || axis === edgeAxis);
    for (const [
      index,
      [edgeAxis, trailingEdge, edgeBand, activation],
    ] of edges.entries()) {
      primitives.push(
        `<feImage href="${maskImage(edgeAxis, trailingEdge, edgeBand, easing, useNativeGaussian ? 2 : 1)}" ${useNativeGaussian ? nativeBounds : viewportBounds} preserveAspectRatio="none" result="field${index}"/>`,
        `<feComposite in="field${index}" in2="${activation}" operator="in" result="activeField${index}"/>`,
      );
      if (index > 0)
        primitives.push(
          `<feComposite in="${index === 1 ? "activeField0" : `combinedField${index - 1}`}" in2="activeField${index}" operator="over" result="combinedField${index}"/>`,
        );
    }
    const combinedField = `combinedField${edges.length - 1}`;
    if (useSamplingGeometry) primitives.push(
      `<feComposite in="${combinedField}" in2="${useNativeGaussian ? "ReadyCoverage" : "viewportCoverage"}" operator="in" result="readyField"/>`,
    );
    const coverageField = useSamplingGeometry ? "readyField" : combinedField;
    for (let level = 1; level <= count; level++) {
      const table = Array.from({ length: 257 }, (_, index) => {
        const fraction = Math.max(
          0,
          Math.min(1, (index / 256) * count - level + 1),
        );
        return roundSvgNumber(
          easing === "linear"
            ? fraction
            : fraction * fraction * (3 - 2 * fraction),
        );
      }).join(" ");
      primitives.push(
        `<feComponentTransfer in="${coverageField}" result="coverage${level}"><feFuncA type="table" tableValues="${table}"/></feComponentTransfer>`,
      );
    }
    for (let level = 1; level <= count; level++) {
      const hasNextLevel = level < count;
      primitives.push(
        hasNextLevel
          ? `<feComposite in="coverage${level}" in2="coverage${level + 1}" operator="arithmetic" k2="1" k3="-1" result="mask${level}"/>`
          : `<feColorMatrix in="coverage${level}" type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0" result="mask${level}"/>`,
      );
      primitives.push(
        `<feComposite in="blur${level}" in2="mask${level}" operator="in" result="filtered${level}"/>`,
      );
      if (level > 1)
        primitives.push(
          `<feComposite in="${level === 2 ? "filtered1" : `filteredSum${level - 1}`}" in2="filtered${level}" operator="arithmetic" k2="1" k3="1" result="filteredSum${level}"/>`,
        );
    }
    if (useNativeGaussian) primitives.push(
      `<feComposite in="${count === 1 ? "filtered1" : `filteredSum${count}`}" in2="effectiveDomain" operator="in" result="clippedBlur"/>`,
    );
    primitives.push(
      `<feComposite in="${contentSource}" in2="coverage1" operator="out" result="sharp"/>`,
      `<feComposite in="sharp" in2="${useNativeGaussian ? "clippedBlur" : count === 1 ? "filtered1" : `filteredSum${count}`}" operator="arithmetic" k2="1" k3="1" result="mixed"/>`,
    );
    if (!useNativeGaussian) {
      primitives.push(
        `<feFlood flood-color="black" ${useSamplingGeometry ? viewportBounds : ""} result="opaqueBlack"/>`,
        `<feComposite in="${contentSource}" in2="opaqueBlack" operator="over" result="sourceColor"/>`,
        `<feColorMatrix in="${contentSource}" type="matrix" values="0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 1" result="sourceAlpha"/>`,
      );
      for (let level = 1; level <= count; level++) {
        primitives.push(
          `<feComposite in="blur${level}" in2="opaqueBlack" operator="over" result="blurColor${level}"/>`,
          `<feColorMatrix in="blur${level}" type="matrix" values="0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 1" result="blurAlpha${level}"/>`,
          `<feBlend in="sourceColor" in2="blurColor${level}" mode="difference" result="colorDifference${level}"/>`,
          `<feBlend in="sourceAlpha" in2="blurAlpha${level}" mode="difference" result="alphaDifference${level}"/>`,
          `<feComposite in="colorDifference${level}" in2="alphaDifference${level}" operator="arithmetic" k2="1" k3="1" result="difference${level}"/>`,
        );
        if (level > 1)
          primitives.push(
            `<feBlend in="${level === 2 ? "difference1" : `differenceSum${level - 1}`}" in2="difference${level}" mode="lighten" result="differenceSum${level}"/>`,
          );
      }
      primitives.push(
        `<feColorMatrix in="${count === 1 ? "difference1" : `differenceSum${count}`}" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 1 1 0 0" result="differenceAlpha"/>`,
        `<feComponentTransfer in="differenceAlpha" result="changedMask"><feFuncA type="linear" slope="255"/></feComponentTransfer>`,
        `<feComposite in="mixed" in2="changedMask" operator="in" result="changedPixels"/>`,
        `<feComposite in="${contentSource}" in2="changedMask" operator="out" result="unchangedPixels"/>`,
        `<feComposite in="changedPixels" in2="unchangedPixels" operator="arithmetic" k2="1" k3="1"/>`,
      );
    }
    const bounds = useNativeGaussian
      ? 'filterUnits="userSpaceOnUse" x="0" y="0" width="200%" height="200%"'
      : useSamplingGeometry
        ? 'filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" x="-1" y="-1" width="3" height="3"'
        : 'primitiveUnits="objectBoundingBox" x="0" y="0" width="100%" height="100%"';
    const filterMarkup = primitives.join("");
    const primitiveCount = (filterMarkup.match(/<fe[A-Z]/g) ?? []).length;
    if (primitiveCount > maximumFilterPrimitives)
      throw new RangeError(filterBudgetError);
    return `<filter id="${id}${mode === "portable" ? "" : `-${mode}`}" ${bounds} color-interpolation-filters="sRGB">${filterMarkup}</filter>`;
  };
  return `<div style="--tw-blur-generated-convolve-filter:url(#${id});--tw-blur-generated-geometry-filter:url(#${id}-geometry);--tw-blur-generated-native-filter:url(#${id}-native);--tw-fade-size:${roundSvgNumber(band * 100)}%"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs>${renderFilter("portable")}${renderFilter("geometry")}${renderFilter("native")}</defs></svg></div>`;
}
