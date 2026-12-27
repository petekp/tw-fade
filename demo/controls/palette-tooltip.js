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
  return target.querySelector("input");
}

function anchorToPaletteControl(element, target) {
  const paletteBox = floatingSurfacePalette.getBoundingClientRect();
  const targetBox = target.getBoundingClientRect();
  const center = targetBox.left + targetBox.width / 2;
  element.style.setProperty("--palette-anchor-y", `${targetBox.top + targetBox.height / 2 - paletteBox.top}px`);
  if (target === colorSliderThumb) {
    element.style.setProperty("--palette-anchor-x", `${center - paletteBox.left}px`);
    element.style.setProperty("--palette-space-right", `${window.innerWidth - center}px`);
    return;
  }
  const inset = element.offsetWidth / 2 + 8;
  const x = Math.max(inset, Math.min(center, window.innerWidth - inset));
  element.style.setProperty("--palette-anchor-x", `${x - paletteBox.left}px`);
  element.style.setProperty("--palette-arrow-offset", `${center - x}px`);
}

function showPaletteTooltip(target) {
  if (!paletteTooltip || floatingSurfacePalette.dataset.visible !== "true") return;
  clearTimeout(paletteTooltipOpenTimer);
  clearTimeout(paletteTooltipCloseTimer);
  hidePaletteCaption();
  const alreadyOpen = paletteTooltip.hasAttribute("data-open");
  paletteTooltip.toggleAttribute("data-gliding", alreadyOpen && paletteTooltipTarget !== target);
  paletteTooltip.textContent = paletteTooltipControl(target).getAttribute("aria-label");
  anchorToPaletteControl(paletteTooltip, target);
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
  for (const target of floatingSurfacePalette.querySelectorAll(".color-slider, .palette-effect")) {
    target.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch" || paletteTooltipPressedTarget === target) return;
      const showingCaption = paletteCaption?.dataset.state === "open" && target.contains(paletteCaptionTarget);
      if (showingCaption && isPaletteDocked()) return;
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
