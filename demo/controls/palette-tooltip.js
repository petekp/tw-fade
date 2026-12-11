const paletteTooltip = floatingSurfacePalette?.querySelector("[data-palette-tooltip]");
const PALETTE_TOOLTIP_OPEN_DELAY_MS = 450;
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
