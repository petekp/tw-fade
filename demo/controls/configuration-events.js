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
    setFadeControls();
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
  const visible = document.body.scrollTop > 24;
  if (visible === (floatingSurfacePalette.dataset.visible === "true")) return;
  if (!visible) {
    cancelPaletteDrag();
    hidePaletteCaption();
  }
  setFloatingPaletteVisible(visible);
}

document.body.addEventListener("scroll", syncFloatingPalette, {
  passive: true,
});
syncFloatingPalette();
