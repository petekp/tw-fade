// Hover and press are affordances of a device that actually hovers (a mouse).
// On touch, the browser fires pointerenter/pointerdown on whatever the finger
// lands on BEFORE it decides the gesture is a scroll — so flicking through a
// list springs every word the finger grazes ("chars dancing"), and a hover
// state stranded by the follow-up pointercancel leaves a word enlarged so the
// next tap makes it jump. Gate hover/press springs to non-touch pointers; real
// taps still activate (and play their own selection spring) via each element's
// click handler, and keyboard focus stays untouched.
function attachHoverPressSprings(el, getState, sync) {
  el.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).hovered = true;
    sync(el, true);
  });
  el.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    const state = getState(el);
    state.hovered = false;
    state.pressed = false;
    sync(el, true);
  });
  el.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).pressed = true;
    sync(el, true);
  });
  el.addEventListener("pointerup", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).pressed = false;
    sync(el, true);
  });
  el.addEventListener("pointercancel", (event) => {
    if (event.pointerType === "touch") return;
    getState(el).pressed = false;
    sync(el, true);
  });
  el.addEventListener("blur", () => {
    const state = getState(el);
    state.hovered = false;
    state.pressed = false;
    sync(el, true);
  });
}

for (const button of surfaceButtons) {
  syncSurfaceButtonSpring(button, false);

  attachHoverPressSprings(button, surfaceStateFor, syncSurfaceButtonSpring);
  button.addEventListener("pointerdown", (event) => {
    surfaceLastPointerType.set(button, event.pointerType);
  });
  button.addEventListener("click", () => {
    const animated = surfaceLastPointerType.get(button) !== "touch";
    surfaceLastPointerType.delete(button);
    setSurface(button.dataset.surfaceOption, { animated });
  });
  button.addEventListener("keydown", (event) => {
    const direction =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!direction) return;
    event.preventDefault();
    const groupButtons = Array.from(
      button
        .closest("[data-surface-group]")
        .querySelectorAll("[data-surface-option]"),
    );
    const nextIndex =
      (groupButtons.indexOf(button) + direction + groupButtons.length) %
      groupButtons.length;
    groupButtons[nextIndex].focus();
    setSurface(groupButtons[nextIndex].dataset.surfaceOption);
  });
}

updateThemeFavicon();

for (const card of railCards) {
  syncRailCardSpring(card, false);

  attachHoverPressSprings(card, railStateFor, syncRailCardSpring);
  card.addEventListener("click", () => {
    selectRailCard(card);
  });
}

window.requestAnimationFrame(alignInitialRailScroll);

for (const row of lexiconRows) {
  syncLexiconRow(row, false);
  // Start every notch collapsed; the preselected row's springs in on load.
  setLexiconBarScale(row, 0, false);

  attachHoverPressSprings(row, lexiconStateFor, syncLexiconRow);
  row.addEventListener("click", () => {
    selectLexiconRow(row);
  });
}

if (lexiconList) {
  // Arrow / Home / End move the spotlight; the active word scrolls to center.
  lexiconList.addEventListener("keydown", (event) => {
    const current =
      lexiconRows.find((row) => row.getAttribute("aria-selected") === "true") ??
      lexiconRows[0];
    const index = lexiconRows.indexOf(current);
    let nextIndex = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = Math.min(lexiconRows.length - 1, index + 1);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = Math.max(0, index - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = lexiconRows.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextRow = lexiconRows[nextIndex];
    selectLexiconRow(nextRow);
    // preventScroll: let our smooth scroll-to-center own the motion instead of
    // the browser snapping focus into view instantly.
    nextRow.focus({ preventScroll: true });
  });

  // Center the pre-selected word on load, without animating the scroll, then
  // spring its notch in from nothing so the default selection announces itself.
  window.requestAnimationFrame(() => {
    const selected =
      lexiconRows.find((row) => row.getAttribute("aria-selected") === "true") ??
      lexiconRows[0];
    if (selected) {
      scrollLexiconRowToCenter(selected, false);
      setLexiconBarScale(selected, 1, true);
    }
  });
}

