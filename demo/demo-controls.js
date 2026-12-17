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
const installLabel = document.querySelector("[data-install-label]");
const agentPrompt = document.querySelector("[data-agent-prompt]");
const agentPromptFallback = document.querySelector("[data-agent-prompt-fallback]");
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
const progressiveSwitch = document.querySelector('[data-blur-progressive-switch]');
const effectState = { fade: true, blur: false, progressive: false };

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
let installLabelFlashTimer = 0;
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

const paletteTooltip = floatingSurfacePalette?.querySelector("[data-palette-tooltip]");
const PALETTE_TOOLTIP_OPEN_DELAY_MS = 225;
const PALETTE_TOOLTIP_WARM_MS = 300;
const PALETTE_TOOLTIP_CLOSE_DELAY_MS = 90;
let paletteTooltipTarget = null;
let paletteTooltipOpenTimer = 0;
let paletteTooltipCloseTimer = 0;
let paletteTooltipClosedAt = -Infinity;
let paletteTooltipPressedTarget = null;

function paletteTooltipControl(target) {
  return target.matches(".palette-effect") ? target.querySelector("input") : target;
}

function showPaletteTooltip(target) {
  if (!paletteTooltip || floatingSurfacePalette.dataset.visible !== "true") return;
  clearTimeout(paletteTooltipOpenTimer);
  clearTimeout(paletteTooltipCloseTimer);
  const paletteBox = floatingSurfacePalette.getBoundingClientRect();
  const targetBox = target.getBoundingClientRect();
  const alreadyOpen = paletteTooltip.hasAttribute("data-open");
  paletteTooltip.toggleAttribute("data-gliding", alreadyOpen && paletteTooltipTarget !== target);
  paletteTooltip.textContent = paletteTooltipControl(target).getAttribute("aria-label");
  paletteTooltip.style.setProperty("--tooltip-anchor-y", `${targetBox.top + targetBox.height / 2 - paletteBox.top}px`);
  paletteTooltip.style.setProperty("--tooltip-anchor-x", `${targetBox.left + targetBox.width / 2 - paletteBox.left}px`);
  paletteTooltip.setAttribute("data-open", "");
  paletteTooltipTarget = target;
}

function hidePaletteTooltip() {
  if (!paletteTooltip) return;
  clearTimeout(paletteTooltipOpenTimer);
  clearTimeout(paletteTooltipCloseTimer);
  if (paletteTooltip.hasAttribute("data-open")) paletteTooltipClosedAt = performance.now();
  paletteTooltip.removeAttribute("data-open");
  paletteTooltip.removeAttribute("data-gliding");
  paletteTooltipTarget = null;
}

function scheduleHidePaletteTooltip() {
  clearTimeout(paletteTooltipOpenTimer);
  clearTimeout(paletteTooltipCloseTimer);
  paletteTooltipCloseTimer = setTimeout(hidePaletteTooltip, PALETTE_TOOLTIP_CLOSE_DELAY_MS);
}

if (paletteTooltip) {
  for (const target of floatingSurfacePalette.querySelectorAll("[data-surface-option], .palette-effect")) {
    target.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || paletteTooltipPressedTarget === target) return;
      clearTimeout(paletteTooltipCloseTimer);
      clearTimeout(paletteTooltipOpenTimer);
      const isWarm = paletteTooltip.hasAttribute("data-open")
        || performance.now() - paletteTooltipClosedAt < PALETTE_TOOLTIP_WARM_MS;
      paletteTooltipOpenTimer = setTimeout(
        () => showPaletteTooltip(target),
        isWarm ? 0 : PALETTE_TOOLTIP_OPEN_DELAY_MS,
      );
    });
    target.addEventListener("pointerleave", () => {
      if (paletteTooltipPressedTarget === target) paletteTooltipPressedTarget = null;
      scheduleHidePaletteTooltip();
    });
    target.addEventListener("pointerdown", () => {
      paletteTooltipPressedTarget = target;
      hidePaletteTooltip();
    });
    paletteTooltipControl(target).addEventListener("focus", (event) => {
      if (event.currentTarget.matches(":focus-visible")) showPaletteTooltip(target);
    });
    paletteTooltipControl(target).addEventListener("blur", () => {
      if (paletteTooltipTarget === target) hidePaletteTooltip();
    });
  }
  paletteTooltip.addEventListener("pointerenter", () => clearTimeout(paletteTooltipCloseTimer));
  paletteTooltip.addEventListener("pointerleave", scheduleHidePaletteTooltip);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && paletteTooltip.hasAttribute("data-open")) hidePaletteTooltip();
  }, { capture: true });
}
function prefersReducedSurfaceMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function createThemedFaviconCells() {
  const cellSize = faviconSize / faviconCells;
  const cells = [];

  for (let y = 0; y < faviconCells; y++) {
    for (let x = 0; x < faviconCells; x++) {
      const diagonal = (x + y) / (2 * (faviconCells - 1));
      const value = Math.max(0, Math.min(1, (diagonal - 0.22) / 0.52));
      const threshold = (faviconBayer8[y % 8][x % 8] + 0.5) / 64;
      cells.push({
        className: value >= threshold ? "favicon-light" : "favicon-dark",
        x: (x * cellSize).toFixed(3),
        y: (y * cellSize).toFixed(3),
        size: cellSize.toFixed(3),
      });
    }
  }

  return cells;
}

function themeColor(propertyName, fallback) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(propertyName)
    .trim();
  return value || fallback;
}

// The theme tokens resolve to oklch / display-p3; normalize to a concrete sRGB
// string the 2D canvas always understands before painting.
function resolveColor(value, fallback) {
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.fillStyle = fallback;
  ctx.fillStyle = value;
  return ctx.fillStyle;
}

// Paint the dither to a small canvas and return a PNG data URL. Chrome's
// favicon pipeline renders and refreshes PNG data URLs reliably; SVG data URLs
// are frequently ignored there (even valid ones that render fine in an <img>),
// which is why the tab icon never recolored. This is the canvas->PNG approach
// proven dynamic-favicon libraries rely on.
function renderThemedFaviconDataUrl() {
  const px = 64;
  const scale = px / faviconSize;
  const canvas = document.createElement("canvas");
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext("2d");
  const background = resolveColor(
    themeColor("--demo-page-bg", "#020617"),
    "#020617",
  );
  const accent = resolveColor(
    themeColor("--demo-accent-text", "#f8fafc"),
    "#f8fafc",
  );

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = accent;
  for (const cell of themedFaviconCells) {
    if (cell.className !== "favicon-light") continue;
    ctx.fillRect(
      Number(cell.x) * scale,
      Number(cell.y) * scale,
      Number(cell.size) * scale,
      Number(cell.size) * scale,
    );
  }
  return canvas.toDataURL("image/png");
}

function updateThemeFavicon() {
  if (!themeFaviconEnabled) return;
  const href = renderThemedFaviconDataUrl();
  // Remove every tab icon (the static .ico/.png fallbacks plus any prior
  // dynamic link) and install a single fresh one. A brand-new <link> is what
  // makes Chrome re-read the favicon, and clearing the competitors guarantees
  // this themed icon is the one it paints.
  for (const link of document.querySelectorAll('link[rel~="icon"]')) {
    link.remove();
  }
  const link = document.createElement("link");
  link.rel = "icon";
  link.type = "image/png";
  link.setAttribute("data-theme-favicon", "");
  link.href = href;
  document.head.appendChild(link);
}

function scheduleThemeFaviconUpdate() {
  if (!themeFaviconEnabled) return;
  if (window.requestAnimationFrame) {
    window.requestAnimationFrame(updateThemeFavicon);
    return;
  }
  updateThemeFavicon();
}

function setInstallIconStackScale(scale, animated = true, transition) {
  if (!installCopyIconStack) return;
  const animation = window.demoAnimations;
  installIconStackSpringControl?.stop?.();

  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    installCopyIconStack.style.setProperty(
      "--install-icon-stack-scale",
      String(scale),
    );
    installIconStackSpringControl = null;
    return;
  }

  installIconStackSpringControl = animation.animate(
    installCopyIconStack,
    { "--install-icon-stack-scale": scale },
    transition ??
      animation.spring?.installIcon ?? {
        type: "spring",
        stiffness: 650,
        damping: 22,
        mass: 0.55,
        restDelta: 0.001,
      },
  );
}

function pressInstallCopyIcon() {
  setInstallIconStackScale(0.84, true);
}

function releaseInstallCopyIcon() {
  setInstallIconStackScale(1, true);
}

// On a successful copy: pop the checkmark up to ~1.5 (velocity-kicked spring)
// then let it settle back to 1.0 in one continuous bounce.
function bounceInstallCheckIcon() {
  setInstallIconStackScale(
    1,
    true,
    window.demoAnimations?.spring?.installCheck,
  );
}

function flashInstallLabel() {
  if (!installLabel) return;
  window.clearTimeout(installLabelFlashTimer);

  if (prefersReducedSurfaceMotion()) {
    installLabel.classList.remove("is-flashing");
    return;
  }

  installLabel.classList.add("is-flashing");
  installLabelFlashTimer = window.setTimeout(() => {
    installLabel.classList.remove("is-flashing");
  }, 160);
}

function surfaceStateFor(button) {
  const existing = surfaceInteractionState.get(button);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  surfaceInteractionState.set(button, next);
  return next;
}

function setSurfaceScale(button, buttonScale, swatchScale, animated = true) {
  const values = {
    "--surface-button-scale": buttonScale,
    "--surface-swatch-scale": swatchScale,
  };
  const motion = window.Motion;

  if (!motion) {
    for (const [property, value] of Object.entries(values)) {
      button.style.setProperty(property, String(value));
    }
    return;
  }

  let motionState = surfaceMotionState.get(button);
  if (!motionState) {
    const styles = getComputedStyle(button);
    motionState = Object.fromEntries(
      Object.keys(values).map((property) => {
        const value = motion.motionValue(
          parseFloat(styles.getPropertyValue(property)),
        );
        value.on("change", (latest) => {
          button.style.setProperty(property, String(latest));
        });
        return [property, { value, target: value.get() }];
      }),
    );
    surfaceMotionState.set(button, motionState);
  }

  const immediate = !animated || prefersReducedSurfaceMotion();
  for (const [property, target] of Object.entries(values)) {
    const state = motionState[property];
    if (immediate) {
      state.value.jump(target);
    } else if (state.target !== target) {
      motion.animate(state.value, target, {
        type: "spring",
        stiffness: 500,
        damping: 24,
        mass: 0.8,
        restDelta: 0.001,
        restSpeed: 0.02,
      });
    }
    state.target = target;
  }
}

function syncSurfaceButtonSpring(button, animated = true) {
  const state = surfaceStateFor(button);
  const checked = button.getAttribute("aria-checked") === "true";
  const buttonScale = state.pressed
    ? 0.92
    : checked
      ? 1.05
      : state.hovered
        ? 1.04
        : 1;
  const swatchScale = state.pressed
    ? checked
      ? 0.84
      : 0.5
    : checked
      ? 0.92
      : state.hovered
        ? 0.68
        : 0.54;

  setSurfaceScale(button, buttonScale, swatchScale, animated);
}

// Background-picker thumbnails use the local spring runtime.
function swatchStateFor(swatch) {
  const existing = swatchInteractionState.get(swatch);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  swatchInteractionState.set(swatch, next);
  return next;
}

function setSwatchScale(swatch, scale, animated = true, transition) {
  const control = swatchSpringControls.get(swatch);
  control?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    swatch.style.setProperty("--swatch-scale", String(scale));
    swatchSpringControls.delete(swatch);
    return;
  }

  swatchSpringControls.set(
    swatch,
    animation.animate(
      swatch,
      { "--swatch-scale": scale },
      transition ??
        animation.spring?.swatch ?? {
          type: "spring",
          stiffness: 520,
          damping: 34,
          mass: 0.7,
          restDelta: 0.001,
        },
    ),
  );
}

function syncSwatchSpring(swatch, animated = true) {
  const state = swatchStateFor(swatch);
  const checked = swatch.getAttribute("aria-checked") === "true";
  const scale = state.pressed
    ? 0.95
    : checked
      ? 1.08
      : state.hovered
        ? 1.05
        : 1;
  setSwatchScale(swatch, scale, animated);
}

function springSwatchSelection(swatch) {
  // Pop: spring past the checked rest scale, then settle back to it. The
  // transient over-target (1.13 → 1.08) reads as selection without a rubbery
  // rebound.
  setSwatchScale(swatch, 1.13, true);
  window.setTimeout(() => {
    syncSwatchSpring(swatch, true);
  }, 130);
}

function edgeToggleStateFor(button) {
  const existing = edgeToggleInteractionState.get(button);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  edgeToggleInteractionState.set(button, next);
  return next;
}

function setEdgeToggleValues(button, values, animated = true) {
  const controls = edgeToggleSpringControls.get(button);
  controls?.forEach((control) => control?.stop?.());

  const svg = button.querySelector(".edge-toggle-svg");
  const glow = button.querySelector(".edge-toggle-inner-glow");
  const gradientStops = button.querySelectorAll(".edge-toggle-gradient-stop");
  const svgValues = {};
  const glowValues = {};
  const gradientValues = {};

  for (const [property, value] of Object.entries(values)) {
    if (
      property === "--edge-toggle-active" ||
      property === "--edge-toggle-hover"
    ) {
      gradientValues[property] = value;
    } else if (property === "edgeGlowOpacity") {
      glowValues.opacity = value;
    } else {
      svgValues[property] = value;
    }
  }

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    if (svg) {
      for (const [property, value] of Object.entries(svgValues)) {
        svg.style.setProperty(property, String(value));
      }
    }
    if (gradientStops.length) {
      for (const [property, value] of Object.entries(gradientValues)) {
        gradientStops.forEach((stop) => {
          stop.style.setProperty(property, String(value));
        });
      }
    }
    if (glow) {
      for (const [property, value] of Object.entries(glowValues)) {
        glow.style.setProperty(property, String(value));
      }
    }
    edgeToggleSpringControls.delete(button);
    return;
  }

  const edgeSpring = animation.spring?.edge ?? {
    type: "spring",
    stiffness: 560,
    damping: 46,
    mass: 0.7,
    restDelta: 0.001,
  };
  const nextControls = [];

  if (svg && Object.keys(svgValues).length) {
    nextControls.push(animation.animate(svg, svgValues, edgeSpring));
  }
  if (gradientStops.length && Object.keys(gradientValues).length) {
    gradientStops.forEach((stop) => {
      nextControls.push(animation.animate(stop, gradientValues, edgeSpring));
    });
  }
  if (glow && Object.keys(glowValues).length) {
    nextControls.push(animation.animate(glow, glowValues, edgeSpring));
  }
  edgeToggleSpringControls.set(button, nextControls);
}

function syncEdgeToggleSpring(button, animated = true) {
  const state = edgeToggleStateFor(button);
  const active = button.getAttribute("aria-pressed") === "true";
  const scale = state.pressed
    ? 0.965
    : active
      ? state.hovered
        ? 1.015
        : 1
      : state.hovered
        ? 1.01
        : 1;
  const glowOpacity = active ? 0 : state.hovered ? 0.16 : 0.08;

  setEdgeToggleValues(
    button,
    {
      "--edge-toggle-active": active ? 1 : 0,
      "--edge-toggle-hover": state.hovered ? 1 : 0,
      "--edge-toggle-scale": scale,
      edgeGlowOpacity: glowOpacity,
    },
    animated,
  );
}

function springEdgeToggleSelection(button) {
  const state = edgeToggleStateFor(button);
  const active = button.getAttribute("aria-pressed") === "true";
  setEdgeToggleValues(
    button,
    {
      "--edge-toggle-active": active ? 1 : 0,
      "--edge-toggle-hover": state.hovered ? 1 : 0,
      "--edge-toggle-scale": active ? 1.035 : 0.975,
      edgeGlowOpacity: active ? 0 : 0.2,
    },
    true,
  );
  window.setTimeout(() => {
    syncEdgeToggleSpring(button, true);
  }, 120);
}

function railStateFor(card) {
  const existing = railInteractionState.get(card);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  railInteractionState.set(card, next);
  return next;
}

function setRailValues(card, cardValues, letterValues, animated = true) {
  const cardControl = railSpringControls.get(card);
  const letterControl = railLetterSpringControls.get(card);
  const letter = card.querySelector(".rail-card-initial");
  cardControl?.stop?.();
  letterControl?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    for (const [property, value] of Object.entries(cardValues)) {
      card.style.setProperty(property, String(value));
    }
    if (letter) {
      for (const [property, value] of Object.entries(letterValues)) {
        letter.style.setProperty(property, String(value));
      }
    }
    railSpringControls.delete(card);
    railLetterSpringControls.delete(card);
    return;
  }

  const railSpring = animation.spring?.rail ?? {
    type: "spring",
    stiffness: 520,
    damping: 48,
    mass: 0.75,
    restDelta: 0.001,
  };
  railSpringControls.set(card, animation.animate(card, cardValues, railSpring));
  if (letter) {
    railLetterSpringControls.set(
      card,
      animation.animate(letter, letterValues, railSpring),
    );
  }
}

function syncRailCardSpring(card, animated = true) {
  const state = railStateFor(card);
  const selected = card.getAttribute("aria-selected") === "true";
  const cardScale = state.pressed
    ? 0.965
    : selected
      ? state.hovered
        ? 1.035
        : 1.01
      : state.hovered
        ? 1.03
        : 1;
  const letterScale = state.pressed
    ? selected
      ? 1.04
      : 0.98
    : selected
      ? state.hovered
        ? 1.12
        : 1.08
      : state.hovered
        ? 1.06
        : 1;

  setRailValues(
    card,
    {
      "--rail-card-scale": cardScale,
    },
    {
      "--rail-letter-scale": letterScale,
      "--rail-letter-active": selected ? 1 : 0,
    },
    animated,
  );
}

function springRailSelection(card) {
  const state = railStateFor(card);
  setRailValues(
    card,
    {
      "--rail-card-scale": state.hovered ? 1.04 : 1.03,
    },
    {
      "--rail-letter-scale": 1.15,
      "--rail-letter-active": 1,
    },
    true,
  );
  window.setTimeout(() => {
    syncRailCardSpring(card, true);
  }, 130);
}

function setSurface(nextSurface, { animated = true } = {}) {
  document.documentElement.dataset.surface = nextSurface;
  scheduleThemeFaviconUpdate();
  window.demoAnimations?.syncAnybgSurface?.();
  for (const button of surfaceButtons) {
    const checked = button.dataset.surfaceOption === nextSurface;
    button.setAttribute("aria-checked", String(checked));
    button.tabIndex =
      floatingSurfacePalette?.dataset.visible === "true" && checked ? 0 : -1;
    syncSurfaceButtonSpring(button, animated);
  }
}

function selectRailCard(nextCard, animated = true) {
  for (const card of railCards) {
    card.setAttribute("aria-selected", String(card === nextCard));
    syncRailCardSpring(card, animated);
  }
  if (animated) springRailSelection(nextCard);
}

function alignInitialRailScroll() {
  if (!rail || !railCards.length) return;

  const selectedCard =
    railCards.find((card) => card.getAttribute("aria-selected") === "true") ??
    railCards[0];
  const railRect = rail.getBoundingClientRect();
  const cardRect = selectedCard.getBoundingClientRect();
  const nextScrollLeft =
    rail.scrollLeft + cardRect.left - railRect.left - initialRailCardInset;
  const maxScrollLeft = Math.max(0, rail.scrollWidth - rail.clientWidth);

  rail.scrollLeft = Math.min(maxScrollLeft, Math.max(0, nextScrollLeft));
}

// --- Lexicon (Vertical / fade-y demo) -------------------------------------
// A scrollable glossary of fade words. Hover/press spring the word, click (or
// arrow keys) spotlights a word in the accent color and scrolls it to the
// crisp center band, so the list reads as words dissolving past the fade edge.

function lexiconStateFor(row) {
  const existing = lexiconInteractionState.get(row);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  lexiconInteractionState.set(row, next);
  return next;
}

function setLexiconWordScale(row, scale, animated = true) {
  const word = row.querySelector(".lexicon-word");
  if (!word) return;
  const control = lexiconWordSpringControls.get(row);
  control?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    word.style.setProperty("--lex-word-scale", String(scale));
    lexiconWordSpringControls.delete(row);
    return;
  }

  const railSpring = animation.spring?.rail ?? {
    type: "spring",
    stiffness: 520,
    damping: 48,
    mass: 0.75,
    restDelta: 0.001,
  };
  lexiconWordSpringControls.set(
    row,
    animation.animate(word, { "--lex-word-scale": scale }, railSpring),
  );
}

// The accent notch on a row's leading edge. It grows from --lex-bar-scale 0
// (height collapsed) to 1 (full height) via a soft spring so a freshly
// selected word's marker springs elegantly into place.
function setLexiconBarScale(row, scale, animated = true) {
  const control = lexiconBarSpringControls.get(row);
  control?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    row.style.setProperty("--lex-bar-scale", String(scale));
    lexiconBarSpringControls.delete(row);
    return;
  }

  const barSpring = animation.spring?.lexBar ?? {
    type: "spring",
    stiffness: 500,
    damping: 28,
    mass: 1,
    restDelta: 0.001,
  };
  lexiconBarSpringControls.set(
    row,
    animation.animate(row, { "--lex-bar-scale": scale }, barSpring),
  );
}

function syncLexiconRow(row, animated = true) {
  const state = lexiconStateFor(row);
  const selected = row.getAttribute("aria-selected") === "true";
  const scale = state.pressed
    ? selected
      ? 1.02
      : 0.98
    : selected
      ? state.hovered
        ? 1.07
        : 1.05
      : state.hovered
        ? 1.04
        : 1;
  setLexiconWordScale(row, scale, animated);
}

function springLexiconSelection(row) {
  setLexiconWordScale(row, 1.1, true);
  window.setTimeout(() => {
    syncLexiconRow(row, true);
  }, 130);
}

// Hand-rolled smooth scroll. Native scroll-behavior:smooth is unreliable
// (and untestable in headless), so we tween scrollTop ourselves with an
// ease-out curve — consistent with the demo's local animation runtime.
let lexiconScrollFrame = 0;

function animateLexiconScrollTop(target, duration = 460) {
  if (!lexiconList) return;
  window.cancelAnimationFrame(lexiconScrollFrame);
  const start = lexiconList.scrollTop;
  const delta = target - start;
  if (prefersReducedSurfaceMotion() || Math.abs(delta) < 1) {
    lexiconList.scrollTop = target;
    lexiconList.style.scrollSnapType = "";
    return;
  }
  // Suspend CSS scroll snapping while we drive scrollTop frame-by-frame, so the
  // browser's proximity snap doesn't fight (and stutter against) the tween. It
  // is restored on the final frame, which already lands on a snap point.
  lexiconList.style.scrollSnapType = "none";
  const begin = performance.now();
  const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
  const step = (now) => {
    const progress = Math.min(1, (now - begin) / duration);
    lexiconList.scrollTop = start + delta * easeOutCubic(progress);
    if (progress < 1) {
      lexiconScrollFrame = window.requestAnimationFrame(step);
    } else {
      lexiconList.style.scrollSnapType = "";
    }
  };
  lexiconScrollFrame = window.requestAnimationFrame(step);
}

function scrollLexiconRowToCenter(row, animated = true) {
  if (!lexiconList) return;
  const listRect = lexiconList.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  const nextScrollTop =
    lexiconList.scrollTop +
    (rowRect.top - listRect.top) -
    (lexiconList.clientHeight - rowRect.height) / 2;
  const maxScrollTop = Math.max(
    0,
    lexiconList.scrollHeight - lexiconList.clientHeight,
  );
  const top = Math.min(maxScrollTop, Math.max(0, nextScrollTop));
  if (animated) {
    animateLexiconScrollTop(top);
  } else {
    window.cancelAnimationFrame(lexiconScrollFrame);
    lexiconList.scrollTop = top;
    // A direct jump may interrupt an in-flight tween; make sure snapping is
    // re-enabled so the resting scroll position still anchors to a row edge.
    lexiconList.style.scrollSnapType = "";
  }
}

function selectLexiconRow(nextRow, { animated = true, scroll = true } = {}) {
  const prevRow = lexiconRows.find(
    (row) => row.getAttribute("aria-selected") === "true",
  );
  const prevIndex = prevRow ? lexiconRows.indexOf(prevRow) : -1;
  const nextIndex = lexiconRows.indexOf(nextRow);
  const movingDown = prevIndex >= 0 && prevIndex < nextIndex;
  // Both bands travel in the direction of the selection. The incoming tint
  // wipes in from the edge facing where we came from; the outgoing tint
  // retreats toward the edge facing where we're going. Moving down: the new
  // row fills from its top while the old row empties toward its bottom; moving
  // up, the reverse. (transform-origin drives the scaleY wipe in CSS.)
  nextRow.dataset.tintFrom = movingDown ? "top" : "bottom";
  if (prevRow && prevRow !== nextRow) {
    prevRow.dataset.tintFrom = movingDown ? "bottom" : "top";
  }

  for (const row of lexiconRows) {
    const isSelected = row === nextRow;
    row.setAttribute("aria-selected", String(isSelected));
    syncLexiconRow(row, animated);
    setLexiconBarScale(row, isSelected ? 1 : 0, animated);
  }
  if (animated) springLexiconSelection(nextRow);
  if (scroll) scrollLexiconRowToCenter(nextRow);
}

function edgeUtilities(activeEdges, prefix = "fade") {
  const has = (edge) => activeEdges.includes(edge);

  if (has("top") && has("end") && has("bottom") && has("start"))
    return [prefix];
  if (has("top") && has("bottom") && activeEdges.length === 2)
    return [`${prefix}-y`];
  if (has("start") && has("end") && activeEdges.length === 2)
    return [`${prefix}-x`];
  return activeEdges.map((edge) => `${prefix}-${edge}`);
}

function syncSliderKnob(slider) {
  const min = Number(slider.min || 0);
  const max = Number(slider.max || 100);
  const value = Number(slider.value || min);
  const progress = max === min ? 0 : (value - min) / (max - min);
  const clampedProgress = Math.min(1, Math.max(0, progress));
  const wrapper = slider.closest(".option-slider-control");
  wrapper?.style.setProperty("--slider-progress", String(clampedProgress));
  wrapper?.style.setProperty("--slider-fill", `${clampedProgress * 100}%`);
}

function syncEdgeGradientDepth(depthIndex) {
  const maxDepthIndex = Math.max(1, fadeDepthSizes.length - 1);
  const depthProgress = Math.min(1, Math.max(0, depthIndex / maxDepthIndex));
  const accentOffset = 0.38 + depthProgress * 0.3;

  for (const stop of edgeGradientTipStops) {
    stop.setAttribute("offset", accentOffset.toFixed(3));
  }
}

function setFadeOptionLabel(utilityClasses) {
  const fullClassName = utilityClasses.join(" ");

  const isFirstRender = !fadeOptionMorph;
  if (isFirstRender) {
    fadeOptionMorph = new window.Torph.TextMorph({
      element: fadeOptionLabel,
      onAnimationComplete: clearFadeOptionFlash,
      onAnimationCancel: clearFadeOptionFlash,
    });
  }
  const previousParts = new Set(fadeOptionLabel.querySelectorAll("[torph-item]"));
  fadeOptionMorph.update(fullClassName);
  fadeOptionLabel.setAttribute("aria-label", fullClassName);

  if (isFirstRender) return;
  // Torph builds the spans for entering segments synchronously in update(), so
  // anything not present beforehand is a part of the class string that changed.
  const enteringParts = [
    ...fadeOptionLabel.querySelectorAll("[torph-item]:not([torph-exiting])"),
  ].filter((part) => !previousParts.has(part));
  // Entering segments fade in from zero opacity, so the accent holds until the
  // morph settles (or is interrupted) and only then starts its slow decay.
  for (const part of enteringParts) {
    part.classList.add("is-flashing");
  }
}

function clearFadeOptionFlash() {
  for (const part of fadeOptionLabel.querySelectorAll(".is-flashing")) {
    part.classList.remove("is-flashing");
  }
}

function setFadeControls() {
  if (
    !fadeDepthSlider ||
    !fadeTravelSlider ||
    !fadeOptionLabel ||
    !fadeDepthValue ||
    !fadeTravelValue ||
    !fadeSpecimen
  )
    return;

  const depthIndex = Math.min(
    fadeDepthSizes.length - 1,
    Math.max(0, Number(fadeDepthSlider.value)),
  );
  const travelIndex = Math.min(
    fadeTravels.length - 1,
    Math.max(0, Number(fadeTravelSlider.value)),
  );
  const nextSize = fadeDepthSizes[depthIndex];
  const nextTravel = fadeTravels[travelIndex];
  const activeEdges = fadeEdgeOrder.filter((edge) => {
    const button = fadeEdgeButtons.find(
      (candidate) => candidate.dataset.fadeEdgeToggle === edge,
    );
    return button?.getAttribute("aria-pressed") === "true";
  });
  const hasBlur = blurSupported && effectState.blur;
  const edgeClasses = [
    ...(effectState.fade ? edgeUtilities(activeEdges) : []),
    ...(hasBlur ? edgeUtilities(activeEdges, "fade-blur") : []),
  ];
  const strengthIndex = Math.min(
    blurStrengths.length - 1,
    Math.max(0, Number(blurStrengthSlider?.value ?? 1)),
  );
  const strength = blurStrengths[strengthIndex];
  const travelClass = nextTravel.default ? null : nextTravel.className;
  const utilityClasses = [
    ...edgeClasses,
    travelClass,
  ].filter(Boolean);

  fadeFrame.classList.remove(
    ...fadeEdgeClassNames,
    ...fadeEdgeClassNames.map((name) => name.replace("fade", "fade-blur")),
    ...fadeTravels.map((travel) => travel.className),
  );
  fadeFrame.classList.add(...utilityClasses);
  const blurProfile = effectState.progressive ? "progressive" : "standard";
  fadeFrame.dataset.blurConfig = `${blurProfile}-${strength.pixels}-${Math.round(nextSize.fraction * 100)}`;
  for (const frame of exampleFrames) frame.dataset.blurConfig = blurProfile;
  setFadeOptionLabel(utilityClasses);
  if (blurStrengthSlider && blurStrengthValue) {
    blurStrengthSlider.disabled = !hasBlur;
    blurStrengthValue.textContent = strength.value;
    blurStrengthSlider.setAttribute("aria-valuetext", strength.aria);
    syncSliderKnob(blurStrengthSlider);
  }
  fadeDepthValue.textContent = nextSize.value;
  fadeTravelValue.textContent = nextTravel.value;
  fadeDepthSlider.setAttribute("aria-valuetext", nextSize.aria);
  fadeTravelSlider.setAttribute("aria-valuetext", nextTravel.aria);
  syncSliderKnob(fadeDepthSlider);
  syncSliderKnob(fadeTravelSlider);
  syncEdgeGradientDepth(depthIndex);
}

function setFloatingPaletteVisible(nextVisible) {
  if (!nextVisible && floatingSurfacePalette.contains(document.activeElement)) {
    document.activeElement.blur();
  }
  if (!nextVisible) hidePaletteTooltip();
  floatingSurfacePalette.dataset.visible = String(nextVisible);
  floatingSurfacePalette.setAttribute("aria-hidden", String(!nextVisible));
  for (const control of floatingSurfacePalette.querySelectorAll(
    '[data-surface-option], input[name="example-effect"], input[name="example-progressive"]',
  )) {
    const isFocusable = control.matches("[data-surface-option]")
      ? control.getAttribute("aria-checked") === "true"
      : !control.disabled;
    control.tabIndex = nextVisible && isFocusable ? 0 : -1;
  }
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Local file previews can deny Clipboard API access; fall back below.
    }
  }

  const previousFocus = document.activeElement;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.append(textarea);
  try {
    textarea.select();
    if (!document.execCommand("copy")) throw new Error("Copy command failed");
  } finally {
    textarea.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }
}

// Hover and press are affordances of a device that actually hovers (a mouse).
// On touch, the browser fires pointerenter/pointerdown on whatever the finger
// lands on BEFORE it decides the gesture is a scroll — so flicking through a
// list springs every word the finger grazes ("chars dancing"), and a hover
// state stranded by the follow-up pointercancel leaves a word enlarged so the
// next tap makes it jump. Gate hover/press springs to non-touch pointers; real
// taps still activate (and play their own selection spring) via each element's
// click handler, and keyboard focus stays untouched.
function attachHoverPressSprings(el, getState, sync) {
  el.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).hovered = true;
    sync(el, true);
  });
  el.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    const state = getState(el);
    state.hovered = false;
    state.pressed = false;
    sync(el, true);
  });
  el.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).pressed = true;
    sync(el, true);
  });
  el.addEventListener("pointerup", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).pressed = false;
    sync(el, true);
  });
  el.addEventListener("pointercancel", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).pressed = false;
    sync(el, true);
  });
  el.addEventListener("blur", () => {
    const state = getState(el);
    state.hovered = false;
    state.pressed = false;
    sync(el, true);
  });
}

for (const button of surfaceButtons) {
  syncSurfaceButtonSpring(button, false);

  attachHoverPressSprings(button, surfaceStateFor, syncSurfaceButtonSpring);
  button.addEventListener("pointerdown", (event) => {
    surfaceLastPointerType.set(button, event.pointerType);
  });
  button.addEventListener("click", () => {
    const animated = surfaceLastPointerType.get(button) !== "touch";
    surfaceLastPointerType.delete(button);
    setSurface(button.dataset.surfaceOption, { animated });
  });
  button.addEventListener("keydown", (event) => {
    const direction =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!direction) return;
    event.preventDefault();
    const groupButtons = Array.from(
      button
        .closest("[data-surface-group]")
        .querySelectorAll("[data-surface-option]"),
    );
    const nextIndex =
      (groupButtons.indexOf(button) + direction + groupButtons.length) %
      groupButtons.length;
    groupButtons[nextIndex].focus();
    setSurface(groupButtons[nextIndex].dataset.surfaceOption);
  });
}

updateThemeFavicon();

for (const card of railCards) {
  syncRailCardSpring(card, false);

  attachHoverPressSprings(card, railStateFor, syncRailCardSpring);
  card.addEventListener("click", () => {
    selectRailCard(card);
  });
}

window.requestAnimationFrame(alignInitialRailScroll);

for (const row of lexiconRows) {
  syncLexiconRow(row, false);
  // Start every notch collapsed; the preselected row's springs in on load.
  setLexiconBarScale(row, 0, false);

  attachHoverPressSprings(row, lexiconStateFor, syncLexiconRow);
  row.addEventListener("click", () => {
    selectLexiconRow(row);
  });
}

if (lexiconList) {
  // Arrow / Home / End move the spotlight; the active word scrolls to center.
  lexiconList.addEventListener("keydown", (event) => {
    const current =
      lexiconRows.find((row) => row.getAttribute("aria-selected") === "true") ??
      lexiconRows[0];
    const index = lexiconRows.indexOf(current);
    let nextIndex = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = Math.min(lexiconRows.length - 1, index + 1);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = Math.max(0, index - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = lexiconRows.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextRow = lexiconRows[nextIndex];
    selectLexiconRow(nextRow);
    // preventScroll: let our smooth scroll-to-center own the motion instead of
    // the browser snapping focus into view instantly.
    nextRow.focus({ preventScroll: true });
  });

  // Center the pre-selected word on load, without animating the scroll, then
  // spring its notch in from nothing so the default selection announces itself.
  window.requestAnimationFrame(() => {
    const selected =
      lexiconRows.find((row) => row.getAttribute("aria-selected") === "true") ??
      lexiconRows[0];
    if (selected) {
      scrollLexiconRowToCenter(selected, false);
      setLexiconBarScale(selected, 1, true);
    }
  });
}

const exampleControls = document.querySelector("[data-example-effects]");
const exampleProgressive = document.querySelector('input[name="example-progressive"]');
const exampleProgressiveGroup = document.querySelector("[data-example-progressive]");
const exampleFrames = Array.from(document.querySelectorAll("[data-example-axis]"));
if (exampleControls) {
  const picker = exampleControls.querySelector("fieldset");
  const supportNote = document.querySelector("[data-example-blur-support]");
  for (const input of picker.querySelectorAll('input[name="example-effect"]')) {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      setEffects({ ...effectState, fade: input.value !== "blur", blur: input.value !== "fade" });
    });
  }
  exampleProgressive.addEventListener("change", () => {
    setEffects({ ...effectState, progressive: exampleProgressive.checked });
  });
  supportNote.hidden = blurSupported;
  if (!blurSupported) picker.setAttribute("aria-describedby", supportNote.id);
  exampleControls.hidden = false;
}

function effectName({ fade, blur }) {
  if (fade && blur) return "both";
  return blur ? "blur" : "fade";
}

function applyExampleEffect(effect) {
  for (const frame of exampleFrames) {
    const axis = frame.dataset.exampleAxis;
    const classes = {
      fade: [`fade-${axis}`],
      blur: [`fade-blur-${axis}`],
      both: [`fade-${axis}`, `fade-blur-${axis}`],
    }[effect];
    frame.classList.remove(`fade-${axis}`, `fade-blur-${axis}`);
    frame.classList.add(...classes);
    for (const readout of document.querySelectorAll(`[data-example-class="${axis}"]`)) {
      readout.textContent = classes.join(" ");
    }
  }
}

function setEffects(next) {
  const hasVisibleEffect = next.fade || next.blur;
  if (hasVisibleEffect) Object.assign(effectState, next);
  const isProgressiveAvailable = blurSupported && effectState.blur;
  const effect = effectName(effectState);
  for (const input of document.querySelectorAll('input[name="example-effect"]')) {
    input.checked = input.value === effect;
    input.disabled = input.value !== "fade" && !blurSupported;
  }
  if (exampleProgressive) {
    exampleProgressive.checked = effectState.progressive;
    exampleProgressive.disabled = !isProgressiveAvailable;
    exampleProgressiveGroup.toggleAttribute("data-collapsed", !isProgressiveAvailable);
    exampleProgressiveGroup.inert = !isProgressiveAvailable;
  }
  for (const input of document.querySelectorAll('input[name="advanced-effect"]')) {
    input.checked = input.value === effect;
  }
  if (progressiveSwitch) {
    progressiveSwitch.checked = effectState.progressive;
    progressiveSwitch.disabled = !isProgressiveAvailable;
  }
  applyExampleEffect(effect);
  setFadeControls();
  if (exampleControls) setFloatingPaletteVisible(floatingSurfacePalette.dataset.visible === "true");
}

for (const tooltipRoot of document.querySelectorAll(".support-tooltip-root")) {
  const revealTooltip = () => {
    delete tooltipRoot.dataset.tooltipDismissed;
  };
  tooltipRoot.addEventListener("pointerenter", revealTooltip);
  tooltipRoot.addEventListener("focusin", revealTooltip);
  tooltipRoot.addEventListener("keydown", (event) => {
    if (event.key === "Escape") tooltipRoot.dataset.tooltipDismissed = "true";
  });
}

const anybgRail = document.querySelector('[data-demo="anybg"]');
if (anybgRail) {
  const anybgWords = Array.from(anybgRail.querySelectorAll(".anybg-word"));
  let wordCenters = [];
  const lastWeights = anybgWords.map(() => -1);
  let weightRaf = 0;

  const measureAnybgWords = () => {
    wordCenters = anybgWords.map(
      (word) => word.offsetLeft + word.offsetWidth / 2,
    );
  };

  const syncAnybgWordWeights = () => {
    const railWidth = anybgRail.clientWidth;
    if (!railWidth) return;
    const viewCenter = anybgRail.scrollLeft + railWidth * 0.5;
    const falloff = Math.max(railWidth * 0.54, 240);

    for (let i = 0; i < anybgWords.length; i += 1) {
      const center = wordCenters[i];
      if (center === undefined) continue;
      const dist = Math.abs(center - viewCenter);
      const norm = Math.min(1, dist / falloff);
      const proximity = 0.5 * (1 + Math.cos(norm * Math.PI));
      const weight = 100 + Math.pow(proximity, 1.15) * 600;
      const rounded = Math.round(weight * 2) / 2;
      if (Math.abs(rounded - lastWeights[i]) >= 0.5) {
        lastWeights[i] = rounded;
        anybgWords[i].style.setProperty("--anybg-wght", String(rounded));
      }
    }
  };

  const queueSyncWeights = () => {
    if (weightRaf) return;
    weightRaf = window.requestAnimationFrame(() => {
      weightRaf = 0;
      syncAnybgWordWeights();
    });
  };

  anybgRail.addEventListener("scroll", queueSyncWeights, { passive: true });
  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => {
      measureAnybgWords();
      syncAnybgWordWeights();
    });
    observer.observe(anybgRail);
  } else {
    window.addEventListener(
      "resize",
      () => {
        measureAnybgWords();
        syncAnybgWordWeights();
      },
      { passive: true },
    );
  }

  // Start centered on "Fade" so both the left and right fade edges and
  // variable-weight edge recession are active at once. Re-center after fonts
  // load since word widths (and thus scrollWidth) shift on font swap.
  const centerAnybgRail = () => {
    measureAnybgWords();
    const markedIndex = anybgWords.findIndex((word) =>
      word.hasAttribute("data-anybg-initial"),
    );
    const initialIndex =
      markedIndex !== -1 ? markedIndex : Math.floor(anybgWords.length / 2);
    const initialWord = anybgWords[initialIndex];
    if (initialWord && anybgRail.clientWidth) {
      const maxScroll = Math.max(
        0,
        anybgRail.scrollWidth - anybgRail.clientWidth,
      );
      const target =
        (wordCenters[initialIndex] ??
          initialWord.offsetLeft + initialWord.offsetWidth / 2) -
        anybgRail.clientWidth / 2;
      anybgRail.scrollLeft = Math.max(0, Math.min(maxScroll, target));
    } else {
      anybgRail.scrollLeft =
        (anybgRail.scrollWidth - anybgRail.clientWidth) / 2;
    }
    syncAnybgWordWeights();
  };
  window.requestAnimationFrame(centerAnybgRail);
  document.fonts?.ready.then(centerAnybgRail);
}

// Pattern selector: point the stage's background rect at the chosen <pattern>
// def (all defs live once in the stage SVG; swatches preview them by id).
const anybgPicker = document.querySelector("[data-anybg-picker]");
const anybgRect = document.querySelector("[data-anybg-rect]");
if (anybgPicker && anybgRect) {
  const swatches = Array.from(anybgPicker.querySelectorAll(".pattern-swatch"));

  const selectPattern = (swatch, focus = false) => {
    const key = swatch.dataset.anybgPattern;
    if (!key) return;
    anybgRect.setAttribute("fill", `url(#anybg-${key})`);
    window.demoAnimations?.setAnybgPattern?.(key);
    for (const other of swatches) {
      const active = other === swatch;
      other.setAttribute("aria-checked", active ? "true" : "false");
      // Roving tabindex: only the selected radio stays in the tab order.
      other.tabIndex = active ? 0 : -1;
      // Deselected swatches spring back to rest; the chosen one pops below.
      if (!active) syncSwatchSpring(other, true);
    }
    springSwatchSelection(swatch);
    if (focus) swatch.focus();
  };

  for (const swatch of swatches) {
    swatch.tabIndex = swatch.getAttribute("aria-checked") === "true" ? 0 : -1;
    syncSwatchSpring(swatch, false);

    attachHoverPressSprings(swatch, swatchStateFor, syncSwatchSpring);
    swatch.addEventListener("click", () => selectPattern(swatch));
  }

  // Arrow keys move and select within the group, matching native radio semantics.
  anybgPicker.addEventListener("keydown", (event) => {
    const current = swatches.indexOf(document.activeElement);
    if (current === -1) return;
    let next = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (current + 1) % swatches.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (current - 1 + swatches.length) % swatches.length;
    }
    if (next === null) return;
    event.preventDefault();
    selectPattern(swatches[next], true);
  });
}

if (installCopyButton) {
  setInstallIconStackScale(1, false);

  installCopyButton.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    installCopyButton.setPointerCapture?.(event.pointerId);
    pressInstallCopyIcon();
  });
  installCopyButton.addEventListener("pointerup", releaseInstallCopyIcon);
  installCopyButton.addEventListener("pointercancel", releaseInstallCopyIcon);
  installCopyButton.addEventListener(
    "lostpointercapture",
    releaseInstallCopyIcon,
  );
  installCopyButton.addEventListener("blur", releaseInstallCopyIcon);
  installCopyButton.addEventListener("keydown", (event) => {
    if (event.repeat || (event.key !== " " && event.key !== "Enter")) {
      return;
    }
    pressInstallCopyIcon();
  });
  installCopyButton.addEventListener("keyup", (event) => {
    if (event.key !== " " && event.key !== "Enter") return;
    releaseInstallCopyIcon();
  });
}

let lastInstallCopyAnnouncement = "";
const announceInstallCopy = (text) => {
  if (!installCopyStatus) return;
  let message = text;
  if (message === lastInstallCopyAnnouncement) message += "\u00A0";
  lastInstallCopyAnnouncement = message;
  installCopyStatus.textContent = message;
};

installLabel?.addEventListener("click", () => installCopyButton?.click());

installCopyButton?.addEventListener("click", async () => {
  const prompt = agentPrompt?.content.textContent.trim() ?? "";
  window.clearTimeout(installCopyResetTimer);
  if (installCopyError) installCopyError.hidden = true;
  if (agentPromptFallback) agentPromptFallback.hidden = true;

  try {
    await copyText(prompt);
    document.dispatchEvent(new CustomEvent("tw-fade:copy-sweep"));
    flashInstallLabel();
    bounceInstallCheckIcon();
    installCopyButton.dataset.copied = "true";
    announceInstallCopy("Copied the agent prompt");
  } catch {
    installCopyButton.dataset.copied = "false";
    if (installCopyError) {
      announceInstallCopy(installCopyError.textContent.trim());
      installCopyError.hidden = false;
    }
    if (agentPromptFallback) {
      agentPromptFallback.value = prompt;
      agentPromptFallback.hidden = false;
    }
    return;
  }

  installCopyResetTimer = window.setTimeout(() => {
    installCopyButton.dataset.copied = "false";
    if (installCopyStatus) installCopyStatus.textContent = "";
  }, 2000);
});

if (advancedEffects) {
  const supportNote = document.querySelector("[data-advanced-blur-support]");
  for (const input of advancedEffects.querySelectorAll(
    'input[name="advanced-effect"]',
  )) {
    input.disabled = input.value !== "fade" && !blurSupported;
    input.addEventListener("change", () => {
      if (!input.checked) return;
      setEffects({ ...effectState, fade: input.value !== "blur", blur: input.value !== "fade" });
    });
  }
  if (supportNote) {
    supportNote.hidden = blurSupported;
    if (!blurSupported) {
      advancedEffects.querySelector("fieldset").setAttribute("aria-describedby", supportNote.id);
    }
  }
  advancedEffects.hidden = false;
}

progressiveSwitch?.addEventListener("change", () => {
  setEffects({ ...effectState, progressive: progressiveSwitch.checked });
});
blurStrengthSlider?.addEventListener('input', setFadeControls);
fadeDepthSlider?.addEventListener('input', setFadeControls);

fadeTravelSlider?.addEventListener("input", () => {
  setFadeControls();
});

for (const button of fadeEdgeButtons) {
  syncEdgeToggleSpring(button, false);

  attachHoverPressSprings(button, edgeToggleStateFor, syncEdgeToggleSpring);
  button.addEventListener("click", () => {
    const isPressed = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!isPressed));
    springEdgeToggleSelection(button);
    setFadeControls();
  });
}

setEffects(effectState);

// --- Direction (LTR / RTL) -------------------------------------------------
// The plugin routes RTL entirely through the :dir(rtl) selector, so flipping
// the scroll container's `dir` attribute is all it takes to make fade-start /
// fade-end swap physical edges. This control sets nothing but `dir` and lets
// the CSS do the rest.
const dirGroup = document.querySelector("[data-fade-dir-group]");
if (dirGroup && fadeSpecimen) {
  const dirOptions = Array.from(dirGroup.querySelectorAll("[data-fade-dir]"));

  const hasHorizontalEdge = () =>
    fadeEdgeButtons.some(
      (button) =>
        (button.dataset.fadeEdgeToggle === "start" ||
          button.dataset.fadeEdgeToggle === "end") &&
        button.getAttribute("aria-pressed") === "true",
    );

  // Block-axis edges (top / bottom) never flip with direction, so switching to
  // RTL with no horizontal edge active would look like nothing happened. Enable
  // `end` — it's the edge visible at the specimen's rest scroll position, so the
  // left/right swap reads at once. The toggle springs on, so the user sees the
  // cause rather than a hidden side effect.
  const ensureHorizontalEdgeVisible = () => {
    if (hasHorizontalEdge()) return;
    const endButton = fadeEdgeButtons.find(
      (button) => button.dataset.fadeEdgeToggle === "end",
    );
    if (!endButton) return;
    endButton.setAttribute("aria-pressed", "true");
    springEdgeToggleSelection(endButton);
    setFadeControls();
  };

  const setDir = (dir, focus = false) => {
    fadeFrame.setAttribute("dir", dir);
    for (const option of dirOptions) {
      const active = option.dataset.fadeDir === dir;
      option.setAttribute("aria-checked", active ? "true" : "false");
      // Roving tabindex: only the selected radio stays in the tab order.
      option.tabIndex = active ? 0 : -1;
      if (active && focus) option.focus();
    }
    if (dir === "rtl") ensureHorizontalEdgeVisible();
  };

  for (const option of dirOptions) {
    option.tabIndex = option.getAttribute("aria-checked") === "true" ? 0 : -1;
    option.addEventListener("click", () => setDir(option.dataset.fadeDir));
  }

  // Arrow keys move and select within the group, matching native radio semantics.
  dirGroup.addEventListener("keydown", (event) => {
    const current = dirOptions.indexOf(document.activeElement);
    if (current === -1) return;
    let next = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (current + 1) % dirOptions.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (current - 1 + dirOptions.length) % dirOptions.length;
    }
    if (next === null) return;
    event.preventDefault();
    setDir(dirOptions[next].dataset.fadeDir, true);
  });

  // Establish the initial direction on the specimen (LTR by default) without
  // tripping the RTL safeguard.
  const initialDir =
    dirOptions.find((option) => option.getAttribute("aria-checked") === "true")
      ?.dataset.fadeDir ?? "ltr";
  fadeFrame.setAttribute("dir", initialDir);
}

if (fadeSpecimen) {
  fadeSpecimen.scrollLeft = 100;
  fadeSpecimen.scrollTop = 100;
}

function syncFloatingPalette() {
  setFloatingPaletteVisible(document.body.scrollTop > 24);
}

document.body.addEventListener("scroll", syncFloatingPalette, {
  passive: true,
});
syncFloatingPalette();
