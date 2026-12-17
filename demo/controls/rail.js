function railStateFor(card) {
  const existing = railInteractionState.get(card);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  railInteractionState.set(card, next);
  return next;
}

function setRailValues(card, cardValues, letterValues, animated = true) {
  const cardControl = railSpringControls.get(card);
  const letterControl = railLetterSpringControls.get(card);
  const letter = card.querySelector(".rail-card-initial");
  cardControl?.stop?.();
  letterControl?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    for (const [property, value] of Object.entries(cardValues)) {
      card.style.setProperty(property, String(value));
    }
    if (letter) {
      for (const [property, value] of Object.entries(letterValues)) {
        letter.style.setProperty(property, String(value));
      }
    }
    railSpringControls.delete(card);
    railLetterSpringControls.delete(card);
    return;
  }

  const railSpring = animation.spring?.rail ?? {
    type: "spring",
    stiffness: 520,
    damping: 48,
    mass: 0.75,
    restDelta: 0.001,
  };
  railSpringControls.set(card, animation.animate(card, cardValues, railSpring));
  if (letter) {
    railLetterSpringControls.set(
      card,
      animation.animate(letter, letterValues, railSpring),
    );
  }
}

function syncRailCardSpring(card, animated = true) {
  const state = railStateFor(card);
  const selected = card.getAttribute("aria-selected") === "true";
  const cardScale = state.pressed
    ? 0.965
    : selected
      ? state.hovered
        ? 1.035
        : 1.01
      : state.hovered
        ? 1.03
        : 1;
  const letterScale = state.pressed
    ? selected
      ? 1.04
      : 0.98
    : selected
      ? state.hovered
        ? 1.12
        : 1.08
      : state.hovered
        ? 1.06
        : 1;

  setRailValues(
    card,
    {
      "--rail-card-scale": cardScale,
    },
    {
      "--rail-letter-scale": letterScale,
      "--rail-letter-active": selected ? 1 : 0,
    },
    animated,
  );
}

function springRailSelection(card) {
  const state = railStateFor(card);
  setRailValues(
    card,
    {
      "--rail-card-scale": state.hovered ? 1.04 : 1.03,
    },
    {
      "--rail-letter-scale": 1.15,
      "--rail-letter-active": 1,
    },
    true,
  );
  window.setTimeout(() => {
    syncRailCardSpring(card, true);
  }, 130);
}

function setSurface(nextSurface, { animated = true } = {}) {
  document.documentElement.dataset.surface = nextSurface;
  scheduleThemeFaviconUpdate();
  window.demoAnimations?.syncAnybgSurface?.();
  for (const button of surfaceButtons) {
    const checked = button.dataset.surfaceOption === nextSurface;
    button.setAttribute("aria-checked", String(checked));
    button.tabIndex =
      floatingSurfacePalette?.dataset.visible === "true" && checked ? 0 : -1;
    syncSurfaceButtonSpring(button, animated);
  }
}

function selectRailCard(nextCard, animated = true) {
  for (const card of railCards) {
    card.setAttribute("aria-selected", String(card === nextCard));
    syncRailCardSpring(card, animated);
  }
  if (animated) springRailSelection(nextCard);
}

function alignInitialRailScroll() {
  if (!rail || !railCards.length) return;

  const selectedCard =
    railCards.find((card) => card.getAttribute("aria-selected") === "true") ??
    railCards[0];
  const railRect = rail.getBoundingClientRect();
  const cardRect = selectedCard.getBoundingClientRect();
  const nextScrollLeft =
    rail.scrollLeft + cardRect.left - railRect.left - initialRailCardInset;
  const maxScrollLeft = Math.max(0, rail.scrollWidth - rail.clientWidth);

  rail.scrollLeft = Math.min(maxScrollLeft, Math.max(0, nextScrollLeft));
}

