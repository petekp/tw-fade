const paletteCaption = floatingSurfacePalette?.querySelector("[data-palette-caption]");
const PALETTE_CAPTION_HOLD_MS = 1100;
const PALETTE_CAPTION_EXIT_MS = 320;
let paletteCaptionTarget = null;
let paletteCaptionTimer = 0;
let paletteNameMorph = null;

function schedulePaletteCaptionClose() {
  clearTimeout(paletteCaptionTimer);
  paletteCaptionTimer = setTimeout(hidePaletteCaption, PALETTE_CAPTION_HOLD_MS);
}

function showPaletteCaption(target, text) {
  if (!paletteCaption || floatingSurfacePalette.dataset.visible !== "true") return;
  hidePaletteTooltip();
  clearTimeout(paletteCaptionTimer);
  const adjusting = target.closest("[data-adjusting]");
  const isContinuing =
    paletteCaption.dataset.state === "open" && (paletteCaptionTarget === target || adjusting);
  if (!isContinuing) {
    delete paletteCaption.dataset.state;
    // Commits the starting style, so a repeated selection animates again.
    paletteCaption.getBoundingClientRect();
  }
  const isColor = target === colorSliderThumb;
  paletteCaption.toggleAttribute("data-color", isColor);
  if (!isContinuing || !isColor) {
    paletteNameMorph?.destroy();
    paletteNameMorph = null;
  }
  if (isColor) {
    if (!paletteNameMorph) {
      const label = document.createElement("span");
      paletteCaption.replaceChildren(label);
      paletteNameMorph = createFadeEdgeMorph(label, { quick: true });
    }
    paletteNameMorph.update(text);
  } else {
    paletteCaption.textContent = text;
  }
  anchorToPaletteControl(paletteCaption, target);
  paletteCaption.dataset.state = "open";
  paletteCaptionTarget = target;
  if (!adjusting) schedulePaletteCaptionClose();
}

function hidePaletteCaption() {
  if (paletteCaption?.dataset.state !== "open") return;
  clearTimeout(paletteCaptionTimer);
  paletteCaption.dataset.state = "closing";
  paletteCaptionTimer = setTimeout(() => {
    delete paletteCaption.dataset.state;
  }, PALETTE_CAPTION_EXIT_MS);
}

for (const input of floatingSurfacePalette?.querySelectorAll(".palette-effect input") ?? []) {
  input.addEventListener("change", () => {
    const name = input.getAttribute("aria-label");
    showPaletteCaption(input.parentElement, input.checked ? name : `${name} off`);
  });
}
