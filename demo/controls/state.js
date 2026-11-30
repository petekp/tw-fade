// Interactive controls for the demo page.
// Depends on window.demoAnimations from demo-animations.js.

const surfaceButtons = Array.from(
  document.querySelectorAll("[data-surface-option]"),
);
const themeFaviconEnabled = Boolean(
  document.querySelector("[data-theme-favicon]"),
);
const floatingSurfacePalette = document.querySelector(
  "[data-floating-surface-palette]",
);
const rail = document.querySelector('[data-demo="rail"]');
const railCards = rail ? Array.from(rail.querySelectorAll(".rail-card")) : [];
const initialRailCardInset = 140;
const lexiconList = document.querySelector('[data-demo="list"]');
const lexiconRows = lexiconList
  ? Array.from(lexiconList.querySelectorAll(".lexicon-row"))
  : [];
const installCommand = document.querySelector("[data-install-command]");
const installCopyButton = document.querySelector("[data-copy-install]");
const installCopyIconStack = document.querySelector(".install-copy-icon-stack");
const installCopyStatus = document.querySelector("[data-copy-install-status]");
const installCopyError = document.querySelector("[data-copy-install-error]");
const fadeDepthSlider = document.querySelector("[data-fade-depth-slider]");
const fadeTravelSlider = document.querySelector("[data-fade-travel-slider]");
const blurStrengthSlider = document.querySelector("[data-blur-strength-slider]");
const blurStrengthValue = document.querySelector("[data-blur-strength-value]");
const advancedEffects = document.querySelector("[data-advanced-effects]");
const blurSupported = CSS.supports(
  '(anchor-name: --tw-fade-blur) and (position-anchor: --tw-fade-blur) and (anchor-scope: --tw-fade-blur) and (animation-timeline: scroll()) and (timeline-scope: --tw-fade-y) and (backdrop-filter: blur(1px)) and selector(:nth-child(1 of .fade-blur-layer))'
);
const blurStrengths = [3, 6, 12].map(pixels => ({
  value: `${pixels}px`, aria: `${pixels} pixels`, pixels,
}));
const generatedSize = Number(document.body.dataset.blurSize ?? .2);
const generatedStrength = Number(document.body.dataset.blurStrength ?? 6);
const generatedProgressive = document.body.dataset.blurProgressive === 'true';
const progressiveControl = document.querySelector('[data-blur-progressive-control]');
const demoQuery = new URLSearchParams(location.search);
for (const group of ['example', 'advanced']) {
  const mode = demoQuery.get(group);
  const hasValidMode = ['fade', 'blur', 'both'].includes(mode);
  if (hasValidMode) document.querySelector(`input[name="${group}-effect"][value="${mode}"]`).checked = true;
}
if (blurStrengthSlider) blurStrengthSlider.value = String([3, 6, 12].indexOf(generatedStrength));
if (progressiveControl) progressiveControl.value = String(generatedProgressive);
if (demoQuery.has('edges')) {
  const edges = demoQuery.get('edges').split(',');
  for (const button of document.querySelectorAll('[data-fade-edge-toggle]')) button.setAttribute('aria-pressed', String(edges.includes(button.dataset.fadeEdgeToggle)));
}
const savedDirection = demoQuery.get('dir');
if (['ltr', 'rtl'].includes(savedDirection)) {
  for (const button of document.querySelectorAll('[data-fade-dir]')) button.setAttribute('aria-checked', String(button.dataset.fadeDir === savedDirection));
}
const savedTravel = Number(demoQuery.get('travel'));
if (demoQuery.has('travel') && Number.isInteger(savedTravel) && savedTravel >= 0 && savedTravel <= 6 && fadeTravelSlider) fadeTravelSlider.value = String(savedTravel);

const fadeOptionLabel = document.querySelector("[data-fade-option-label]");
const fadeDepthValue = document.querySelector("[data-fade-depth-value]");
const fadeTravelValue = document.querySelector("[data-fade-travel-value]");
const fadeSpecimen = document.querySelector('[data-demo="type-specimen"]');
const fadeFrame = fadeSpecimen?.parentElement;
const fadeEdgeButtons = Array.from(
  document.querySelectorAll("[data-fade-edge-toggle]"),
);
const edgeGradientTipStops = Array.from(
  document.querySelectorAll(".edge-toggle-gradient-tip"),
);
const fadeDepthSizes = [.1, .15, .2, .25, .3, .35, .4].map(fraction => ({
  value: `${Math.round(fraction * 100)}%`, aria: `${Math.round(fraction * 100)} percent`, fraction,
}));
if (fadeDepthSlider) fadeDepthSlider.value = String(fadeDepthSizes.findIndex(size => size.fraction === generatedSize));
const fadeTravels = [
  { className: "fade-travel-sm", value: "sm", aria: "small", default: true },
  { className: "fade-travel-md", value: "md", aria: "medium" },
  { className: "fade-travel-lg", value: "lg", aria: "large" },
  {
    className: "fade-travel-xl",
    value: "xl",
    aria: "extra large",
  },
  {
    className: "fade-travel-2xl",
    value: "2xl",
    aria: "double extra large",
  },
  {
    className: "fade-travel-3xl",
    value: "3xl",
    aria: "triple extra large",
  },
  {
    className: "fade-travel-4xl",
    value: "4xl",
    aria: "quadruple extra large",
  },
];
const fadeEdgeOrder = ["top", "end", "bottom", "start"];
const fadeEdgeClassNames = [
  "fade",
  "fade-x",
  "fade-y",
  ...fadeEdgeOrder.map((edge) => `fade-${edge}`),
];
const faviconSize = 256;
const faviconCells = 32;
const faviconBayer8 = [
  [0, 48, 12, 60, 3, 51, 15, 63],
  [32, 16, 44, 28, 35, 19, 47, 31],
  [8, 56, 4, 52, 11, 59, 7, 55],
  [40, 24, 36, 20, 43, 27, 39, 23],
  [2, 50, 14, 62, 1, 49, 13, 61],
  [34, 18, 46, 30, 33, 17, 45, 29],
  [10, 58, 6, 54, 9, 57, 5, 53],
  [42, 26, 38, 22, 41, 25, 37, 21],
];
const themedFaviconCells = createThemedFaviconCells();
let installCopyResetTimer = 0;
let installCommandFlashTimer = 0;
let installIconStackSpringControl = null;
const surfaceMotionState = new WeakMap();
const surfaceInteractionState = new WeakMap();
const surfaceLastPointerType = new WeakMap();
const swatchSpringControls = new WeakMap();
const swatchInteractionState = new WeakMap();
const edgeToggleSpringControls = new WeakMap();
const edgeToggleInteractionState = new WeakMap();
const railSpringControls = new WeakMap();
const railLetterSpringControls = new WeakMap();
const railInteractionState = new WeakMap();
const lexiconWordSpringControls = new WeakMap();
const lexiconBarSpringControls = new WeakMap();
const lexiconInteractionState = new WeakMap();
let fadeOptionMorph = null;

