const exampleControls = document.querySelector("[data-example-effects]");
const exampleFrames = Array.from(document.querySelectorAll("[data-example-axis]"));
if (exampleControls) {
  const picker = exampleControls.querySelector("fieldset");
  const supportNote = document.querySelector("[data-example-blur-support]");
  for (const input of picker.querySelectorAll('input[name="example-effect"]')) {
    input.disabled = input.value !== "fade" && !blurSupported;
    input.addEventListener("change", () => {
      if (!input.checked) return;
      for (const frame of exampleFrames) {
        const axis = frame.dataset.exampleAxis;
        const classes = {
          fade: [`fade-${axis}`],
          blur: [`fade-blur-${axis}`],
          both: [`fade-${axis}`, `fade-blur-${axis}`],
        }[input.value];
        frame.classList.remove(`fade-${axis}`, `fade-blur-${axis}`);
        frame.classList.add(...classes);
        for (const readout of document.querySelectorAll(`[data-example-class="${axis}"]`)) {
          readout.textContent = classes.join(" ");
        }
      }
      setFloatingPaletteVisible(floatingSurfacePalette.dataset.visible === "true");
    });
  }
  for (const option of picker.querySelectorAll(".palette-effect")) {
    const revealTooltip = () => { delete option.dataset.tooltipDismissed; };
    option.addEventListener("pointerenter", revealTooltip);
    option.addEventListener("focusin", revealTooltip);
    option.addEventListener("keydown", event => {
      if (event.key === "Escape") option.dataset.tooltipDismissed = "true";
    });
  }
  supportNote.hidden = blurSupported;
  if (!blurSupported) picker.setAttribute("aria-describedby", supportNote.id);
  exampleControls.hidden = false;
  picker.querySelector("input:checked")?.dispatchEvent(new Event("change"));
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

const chatThread = document.querySelector('[data-demo="chat"]');
if (chatThread) {
  // Start pinned to the newest message so the fade-y edge reads immediately:
  // older messages dissolve into the top edge while the latest reply stays crisp
  // at the bottom (the bottom fade is scroll-gated off here). Re-pin after
  // fonts/emoji settle so a late reflow can't unstick it.
  const pinChatToBottom = () => {
    chatThread.scrollTop = chatThread.scrollHeight;
  };
  window.requestAnimationFrame(pinChatToBottom);
  document.fonts?.ready.then(pinChatToBottom);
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

installCopyButton?.addEventListener("click", async () => {
  const command = installCommand?.textContent.trim() || "npm i tw-fade";
  window.clearTimeout(installCopyResetTimer);
  if (installCopyError) installCopyError.hidden = true;

  try {
    await copyText(command);
    document.dispatchEvent(new CustomEvent("tw-fade:copy-sweep"));
    flashInstallCommand();
    bounceInstallCheckIcon();
    installCopyButton.dataset.copied = "true";
    installCopyButton.setAttribute("aria-label", "Copied npm install command");
    announceInstallCopy(`Copied ${command}`);
  } catch {
    installCopyButton.dataset.copied = "false";
    installCopyButton.setAttribute("aria-label", "Copy npm install command");
    if (installCopyError) {
      announceInstallCopy(installCopyError.textContent.trim());
      installCopyError.hidden = false;
    }
    return;
  }

  installCopyResetTimer = window.setTimeout(() => {
    installCopyButton.dataset.copied = "false";
    installCopyButton.setAttribute("aria-label", "Copy npm install command");
    if (installCopyStatus) installCopyStatus.textContent = "";
  }, 2000);
});

if (advancedEffects) {
  const supportNote = document.querySelector("[data-advanced-blur-support]");
  for (const input of advancedEffects.querySelectorAll(
    'input[name="advanced-effect"]',
  )) {
    input.disabled = input.value !== "fade" && !blurSupported;
    input.addEventListener("change", setFadeControls);
  }
  if (supportNote) {
    supportNote.hidden = blurSupported;
    if (!blurSupported) {
      advancedEffects.querySelector("fieldset").setAttribute("aria-describedby", supportNote.id);
    }
  }
  advancedEffects.hidden = false;
}
