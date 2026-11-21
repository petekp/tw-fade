// --- Lexicon (Vertical / fade-y demo) -------------------------------------
// A scrollable glossary of fade words. Hover/press spring the word, click (or
// arrow keys) spotlights a word in the accent color and scrolls it to the
// crisp center band, so the list reads as words dissolving past the fade edge.

function lexiconStateFor(row) {
  const existing = lexiconInteractionState.get(row);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  lexiconInteractionState.set(row, next);
  return next;
}

function setLexiconWordScale(row, scale, animated = true) {
  const word = row.querySelector(".lexicon-word");
  if (!word) return;
  const control = lexiconWordSpringControls.get(row);
  control?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    word.style.setProperty("--lex-word-scale", String(scale));
    lexiconWordSpringControls.delete(row);
    return;
  }

  const railSpring = animation.spring?.rail ?? {
    type: "spring",
    stiffness: 520,
    damping: 48,
    mass: 0.75,
    restDelta: 0.001,
  };
  lexiconWordSpringControls.set(
    row,
    animation.animate(word, { "--lex-word-scale": scale }, railSpring),
  );
}

// The accent notch on a row's leading edge. It grows from --lex-bar-scale 0
// (height collapsed) to 1 (full height) via a soft spring so a freshly
// selected word's marker springs elegantly into place.
function setLexiconBarScale(row, scale, animated = true) {
  const control = lexiconBarSpringControls.get(row);
  control?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    row.style.setProperty("--lex-bar-scale", String(scale));
    lexiconBarSpringControls.delete(row);
    return;
  }

  const barSpring = animation.spring?.lexBar ?? {
    type: "spring",
    stiffness: 500,
    damping: 28,
    mass: 1,
    restDelta: 0.001,
  };
  lexiconBarSpringControls.set(
    row,
    animation.animate(row, { "--lex-bar-scale": scale }, barSpring),
  );
}

function syncLexiconRow(row, animated = true) {
  const state = lexiconStateFor(row);
  const selected = row.getAttribute("aria-selected") === "true";
  const scale = state.pressed
    ? selected
      ? 1.02
      : 0.98
    : selected
      ? state.hovered
        ? 1.07
        : 1.05
      : state.hovered
        ? 1.04
        : 1;
  setLexiconWordScale(row, scale, animated);
}

function springLexiconSelection(row) {
  setLexiconWordScale(row, 1.1, true);
  window.setTimeout(() => {
    syncLexiconRow(row, true);
  }, 130);
}

// Hand-rolled smooth scroll. Native scroll-behavior:smooth is unreliable
// (and untestable in headless), so we tween scrollTop ourselves with an
// ease-out curve — consistent with the demo's local animation runtime.
let lexiconScrollFrame = 0;

function animateLexiconScrollTop(target, duration = 460) {
  if (!lexiconList) return;
  window.cancelAnimationFrame(lexiconScrollFrame);
  const start = lexiconList.scrollTop;
  const delta = target - start;
  if (prefersReducedSurfaceMotion() || Math.abs(delta) < 1) {
    lexiconList.scrollTop = target;
    lexiconList.style.scrollSnapType = "";
    return;
  }
  // Suspend CSS scroll snapping while we drive scrollTop frame-by-frame, so the
  // browser's proximity snap doesn't fight (and stutter against) the tween. It
  // is restored on the final frame, which already lands on a snap point.
  lexiconList.style.scrollSnapType = "none";
  const begin = performance.now();
  const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
  const step = (now) => {
    const progress = Math.min(1, (now - begin) / duration);
    lexiconList.scrollTop = start + delta * easeOutCubic(progress);
    if (progress < 1) {
      lexiconScrollFrame = window.requestAnimationFrame(step);
    } else {
      lexiconList.style.scrollSnapType = "";
    }
  };
  lexiconScrollFrame = window.requestAnimationFrame(step);
}

function scrollLexiconRowToCenter(row, animated = true) {
  if (!lexiconList) return;
  const listRect = lexiconList.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  const nextScrollTop =
    lexiconList.scrollTop +
    (rowRect.top - listRect.top) -
    (lexiconList.clientHeight - rowRect.height) / 2;
  const maxScrollTop = Math.max(
    0,
    lexiconList.scrollHeight - lexiconList.clientHeight,
  );
  const top = Math.min(maxScrollTop, Math.max(0, nextScrollTop));
  if (animated) {
    animateLexiconScrollTop(top);
  } else {
    window.cancelAnimationFrame(lexiconScrollFrame);
    lexiconList.scrollTop = top;
    // A direct jump may interrupt an in-flight tween; make sure snapping is
    // re-enabled so the resting scroll position still anchors to a row edge.
    lexiconList.style.scrollSnapType = "";
  }
}

function selectLexiconRow(nextRow, { animated = true, scroll = true } = {}) {
  const prevRow = lexiconRows.find(
    (row) => row.getAttribute("aria-selected") === "true",
  );
  const prevIndex = prevRow ? lexiconRows.indexOf(prevRow) : -1;
  const nextIndex = lexiconRows.indexOf(nextRow);
  const movingDown = prevIndex >= 0 && prevIndex < nextIndex;
  // Both bands travel in the direction of the selection. The incoming tint
  // wipes in from the edge facing where we came from; the outgoing tint
  // retreats toward the edge facing where we're going. Moving down: the new
  // row fills from its top while the old row empties toward its bottom; moving
  // up, the reverse. (transform-origin drives the scaleY wipe in CSS.)
  nextRow.dataset.tintFrom = movingDown ? "top" : "bottom";
  if (prevRow && prevRow !== nextRow) {
    prevRow.dataset.tintFrom = movingDown ? "bottom" : "top";
  }

  for (const row of lexiconRows) {
    const isSelected = row === nextRow;
    row.setAttribute("aria-selected", String(isSelected));
    syncLexiconRow(row, animated);
    setLexiconBarScale(row, isSelected ? 1 : 0, animated);
  }
  if (animated) springLexiconSelection(nextRow);
  if (scroll) scrollLexiconRowToCenter(nextRow);
}

