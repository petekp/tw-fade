const paletteCaption = floatingSurfacePalette?.querySelector("[data-palette-caption]");
const PALETTE_CAPTION_HOLD_MS = 1100;
const PALETTE_CAPTION_EXIT_MS = 320;
let paletteCaptionTarget = null;
let paletteCaptionTimer = 0;

function showPaletteCaption(target, text) {
  if (!paletteCaption) return;
  hidePaletteTooltip();
  clearTimeout(paletteCaptionTimer);
  const isContinuing =
    paletteCaption.dataset.state === "open" && paletteCaptionTarget === target;
  if (!isContinuing) {
    delete paletteCaption.dataset.state;
    // Commits the starting style, so a repeated selection animates again.
    paletteCaption.getBoundingClientRect();
  }
  anchorToPaletteControl(paletteCaption, target);
  paletteCaption.textContent = text;
  paletteCaption.dataset.state = "open";
  paletteCaptionTarget = target;
  paletteCaptionTimer = setTimeout(hidePaletteCaption, PALETTE_CAPTION_HOLD_MS);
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
