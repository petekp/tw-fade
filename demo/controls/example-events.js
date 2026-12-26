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
    if (!frame.hasAttribute("data-gradient-overlay")) frame.classList.add(...classes);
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
  const showLayers = isProgressiveAvailable && effectState.progressive;
  for (const layer of advancedBlurLayers) {
    if (showLayers) fadeFrame.append(layer);
    else layer.remove();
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

document.querySelector("[data-anybg-technique]")?.addEventListener("change", (event) => {
  const isOverlay = event.target.value === "overlay";
  document.querySelector(".anybg-frame").toggleAttribute("data-gradient-overlay", isOverlay);
  applyExampleEffect(effectName(effectState));
});

const ANYBG_WORD_SCROLL_MS = 700;
const anybgRail = document.querySelector('[data-demo="anybg"]');
let advanceAnybgWord = () => {};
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
  let targetWordIndex = null;

  const centeredWordIndex = () => {
    const maxScroll = anybgRail.scrollWidth - anybgRail.clientWidth;
    // The last word sits too close to the end of the rail to reach its center.
    if (anybgRail.scrollLeft >= maxScroll - 1) return anybgWords.length - 1;
    const viewCenter = anybgRail.scrollLeft + anybgRail.clientWidth / 2;
    const distances = wordCenters.map((center) => Math.abs(center - viewCenter));
    return distances.indexOf(Math.min(...distances));
  };

  advanceAnybgWord = () => {
    const isScrolling = scrollAnimationFrames.has(anybgRail);
    const currentIndex = isScrolling ? targetWordIndex : centeredWordIndex();
    targetWordIndex = (currentIndex + 1) % anybgWords.length;
    const maxScroll = anybgRail.scrollWidth - anybgRail.clientWidth;
    const left = wordCenters[targetWordIndex] - anybgRail.clientWidth / 2;
    animateScroll(
      anybgRail,
      "scrollLeft",
      Math.max(0, Math.min(maxScroll, left)),
      ANYBG_WORD_SCROLL_MS,
    );
  };

  for (const type of ["wheel", "pointerdown", "keydown"]) {
    anybgRail.addEventListener(type, () => stopScrollAnimation(anybgRail), { passive: true });
  }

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
    advanceAnybgWord();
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
