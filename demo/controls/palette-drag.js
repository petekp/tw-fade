const paletteEffectGroup = exampleControls?.querySelector(".palette-effect-group");
const paletteEffects = Array.from(paletteEffectGroup?.querySelectorAll("input") ?? []);
let paletteDrag = null;

function isPaletteDocked() {
  return getComputedStyle(floatingSurfacePalette.parentElement).position === "sticky";
}

function startPaletteDrag(event) {
  const canStart = event.isPrimary && event.button === 0 && !paletteDrag && isPaletteDocked();
  if (!canStart) return;
  const control = event.currentTarget;
  const isColor = control === colorSlider;
  const input = isColor ? colorSliderInput : event.target.closest("label")?.querySelector("input");
  if (!input || input.disabled) return;

  const bounds = control.getBoundingClientRect();
  paletteDrag = {
    control, bounds, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
    sliding: false,
  };
  control.setPointerCapture(event.pointerId);
  control.setAttribute("data-adjusting", "");
  if (isColor) {
    const radius = colorSliderThumb.offsetWidth / 2;
    const thumb = colorSliderThumb.getBoundingClientRect();
    const offset = event.clientX - (thumb.left + thumb.width / 2);
    paletteDrag.trackStart = bounds.left + radius + (Math.abs(offset) < 12 ? offset : 0);
    paletteDrag.travel = bounds.width - 2 * radius;
    paletteDrag.startValue = input.valueAsNumber;
    showPaletteCaption(colorSliderThumb, input.getAttribute("aria-valuetext"));
  } else {
    paletteDrag.startEffect = paletteEffects.find((effect) => effect.checked);
    showPaletteCaption(input.parentElement, input.getAttribute("aria-label"));
  }
}

function adjustPalette(x) {
  const { control, bounds, trackStart, travel } = paletteDrag;
  if (control === colorSlider) {
    const progress = Math.min(1, Math.max(0, (x - trackStart) / travel));
    updateColorSlider(progress * Number(colorSliderInput.max), true);
    return;
  }

  const last = paletteEffects.length - 1;
  const position = (x - bounds.left) * paletteEffects.length / bounds.width - 0.5;
  const center = Math.min(last, Math.max(0, position));
  const input = paletteEffects[Math.round(center)];
  if (input.disabled) return;
  if (paletteDrag.sliding) {
    const resistance = Math.tanh(position - center) * 0.12;
    control.style.setProperty("--effect-position", String(center + resistance));
  }
  if (!input.checked) input.click();
  else if (paletteCaptionTarget !== input.parentElement) {
    showPaletteCaption(input.parentElement, input.getAttribute("aria-label"));
  }
}

function releasePaletteDrag() {
  const { control, pointerId } = paletteDrag;
  paletteDrag = null;
  control.removeAttribute("data-adjusting");
  control.removeAttribute("data-sliding");
  control.style.removeProperty("--effect-position");
  if (control.hasPointerCapture(pointerId)) control.releasePointerCapture(pointerId);
}

function cancelPaletteDrag() {
  if (!paletteDrag) return;
  const { control, startEffect, startValue } = paletteDrag;
  releasePaletteDrag();
  if (control === colorSlider) {
    if (colorSliderInput.valueAsNumber !== startValue) updateColorSlider(startValue, false);
  } else if (!startEffect.checked) startEffect.click();
  hidePaletteCaption();
}

function movePaletteDrag(event) {
  if (event.pointerId !== paletteDrag?.pointerId) return;
  const dx = Math.abs(event.clientX - paletteDrag.x);
  const dy = Math.abs(event.clientY - paletteDrag.y);
  if (!paletteDrag.sliding) {
    if (dy > dx && dy > 6) return cancelPaletteDrag();
    if (dx <= 4) return;
    paletteDrag.sliding = true;
    paletteDrag.control.setAttribute("data-sliding", "");
  }
  adjustPalette(event.clientX);
}

function finishPaletteDrag(event) {
  if (event.pointerId !== paletteDrag?.pointerId) return;
  if (event.type !== "pointerup") return cancelPaletteDrag();
  adjustPalette(event.clientX);
  if (paletteEffectGroup.contains(document.activeElement)) {
    paletteEffectGroup.querySelector(":checked").focus({ preventScroll: true });
  }
  releasePaletteDrag();
  schedulePaletteCaptionClose();
}

if (paletteEffectGroup && colorSlider) {
  for (const control of [paletteEffectGroup, colorSlider]) {
    control.addEventListener("pointerdown", startPaletteDrag);
    control.addEventListener("pointermove", movePaletteDrag);
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      control.addEventListener(type, finishPaletteDrag);
    }
  }
  paletteEffectGroup.addEventListener("click", (event) => {
    if (event.detail > 0 && isPaletteDocked()) event.preventDefault();
  });
  exampleProgressiveGroup.addEventListener("pointerdown", () => {
    if (blurSupported && exampleProgressive.disabled && isPaletteDocked()) {
      showPaletteCaption(exampleProgressive.parentElement, "Progressive blur needs Blur or Both");
    }
  });
  window.addEventListener("blur", cancelPaletteDrag);
  window.addEventListener("resize", cancelPaletteDrag);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") cancelPaletteDrag();
  });
}
