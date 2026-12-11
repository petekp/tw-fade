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
  // Start centered so both the left and right fade edges are active at once: the
  // words dissolve into the patterned stage on either side, proving the fade
  // masks content rather than overlaying a flat gradient. Re-center after fonts
  // load since the word widths (and thus scrollWidth) shift on font swap.
  const centerAnybgRail = () => {
    anybgRail.scrollLeft = (anybgRail.scrollWidth - anybgRail.clientWidth) / 2;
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
