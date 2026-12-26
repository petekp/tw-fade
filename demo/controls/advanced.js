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

// Shows the class for the control that changed last. One control can change
// several entries, so they are listed with the most relevant first. A control
// that changes no class shows the active effect classes.
function showLatestClass(entries) {
  const changed = Object.keys(entries).find(
    (key) => entries[key] !== latestClassEntries?.[key],
  );
  latestClassEntries = entries;
  const classNames = entries[changed ?? "effect"];
  fadeOptionMorph ??= createFadeEdgeMorph(fadeOptionLabel);
  fadeOptionMorph.update(classNames);
  fadeOptionLabel.setAttribute("aria-label", classNames);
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
  const fadeClasses = effectState.fade ? edgeUtilities(activeEdges) : [];
  const blurClasses = hasBlur ? edgeUtilities(activeEdges, "fade-blur") : [];
  const strengthIndex = Math.min(
    blurStrengths.length - 1,
    Math.max(0, Number(blurStrengthSlider?.value ?? 1)),
  );
  const strength = blurStrengths[strengthIndex];
  const travelClass = nextTravel.default ? null : nextTravel.className;
  const utilityClasses = [
    ...fadeClasses,
    ...blurClasses,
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
  showLatestClass({
    effect: [...fadeClasses, ...blurClasses].join(" "),
    travel: nextTravel.className,
    ...(!hasBlur && { size: `fade-size-[${nextSize.value}]` }),
  });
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
  for (const control of floatingSurfacePalette.querySelectorAll("input")) {
    control.tabIndex = nextVisible && !control.disabled ? 0 : -1;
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

