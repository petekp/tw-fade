// Native scroll-behavior:smooth is unreliable (and untestable in headless), so
// the demo tweens scroll positions itself.
const scrollAnimationFrames = new WeakMap();

function stopScrollAnimation(scroller) {
  window.cancelAnimationFrame(scrollAnimationFrames.get(scroller));
  scrollAnimationFrames.delete(scroller);
  scroller.style.scrollSnapType = "";
}

function animateScroll(scroller, property, target, duration = 460) {
  stopScrollAnimation(scroller);
  const start = scroller[property];
  const delta = target - start;
  if (prefersReducedSurfaceMotion() || Math.abs(delta) < 1) {
    scroller[property] = target;
    return;
  }
  // Scroll snapping would fight the tween frame by frame.
  scroller.style.scrollSnapType = "none";
  const begin = performance.now();
  const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
  const step = (now) => {
    const progress = Math.min(1, Math.max(0, (now - begin) / duration));
    scroller[property] = start + delta * easeOutCubic(progress);
    if (progress < 1) {
      scrollAnimationFrames.set(scroller, window.requestAnimationFrame(step));
    } else {
      stopScrollAnimation(scroller);
    }
  };
  scrollAnimationFrames.set(scroller, window.requestAnimationFrame(step));
}

// Background-picker thumbnails use the local spring runtime.
function swatchStateFor(swatch) {
  const existing = swatchInteractionState.get(swatch);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  swatchInteractionState.set(swatch, next);
  return next;
}

function setSwatchScale(swatch, scale, animated = true, transition) {
  const control = swatchSpringControls.get(swatch);
  control?.stop?.();

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    swatch.style.setProperty("--swatch-scale", String(scale));
    swatchSpringControls.delete(swatch);
    return;
  }

  swatchSpringControls.set(
    swatch,
    animation.animate(
      swatch,
      { "--swatch-scale": scale },
      transition ??
        animation.spring?.swatch ?? {
          type: "spring",
          stiffness: 520,
          damping: 34,
          mass: 0.7,
          restDelta: 0.001,
        },
    ),
  );
}

function syncSwatchSpring(swatch, animated = true) {
  const state = swatchStateFor(swatch);
  const checked = swatch.getAttribute("aria-checked") === "true";
  const scale = state.pressed
    ? 0.95
    : checked
      ? 1.08
      : state.hovered
        ? 1.05
        : 1;
  setSwatchScale(swatch, scale, animated);
}

function springSwatchSelection(swatch) {
  // Pop: spring past the checked rest scale, then settle back to it. The
  // transient over-target (1.13 → 1.08) reads as selection without a rubbery
  // rebound.
  setSwatchScale(swatch, 1.13, true);
  window.setTimeout(() => {
    syncSwatchSpring(swatch, true);
  }, 130);
}

function edgeToggleStateFor(button) {
  const existing = edgeToggleInteractionState.get(button);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  edgeToggleInteractionState.set(button, next);
  return next;
}

function setEdgeToggleValues(button, values, animated = true) {
  const controls = edgeToggleSpringControls.get(button);
  controls?.forEach((control) => control?.stop?.());

  const svg = button.querySelector(".edge-toggle-svg");
  const glow = button.querySelector(".edge-toggle-inner-glow");
  const gradientStops = button.querySelectorAll(".edge-toggle-gradient-stop");
  const svgValues = {};
  const glowValues = {};
  const gradientValues = {};

  for (const [property, value] of Object.entries(values)) {
    if (
      property === "--edge-toggle-active" ||
      property === "--edge-toggle-hover"
    ) {
      gradientValues[property] = value;
    } else if (property === "edgeGlowOpacity") {
      glowValues.opacity = value;
    } else {
      svgValues[property] = value;
    }
  }

  const animation = window.demoAnimations;
  if (!animated || prefersReducedSurfaceMotion() || !animation?.animate) {
    if (svg) {
      for (const [property, value] of Object.entries(svgValues)) {
        svg.style.setProperty(property, String(value));
      }
    }
    if (gradientStops.length) {
      for (const [property, value] of Object.entries(gradientValues)) {
        gradientStops.forEach((stop) => {
          stop.style.setProperty(property, String(value));
        });
      }
    }
    if (glow) {
      for (const [property, value] of Object.entries(glowValues)) {
        glow.style.setProperty(property, String(value));
      }
    }
    edgeToggleSpringControls.delete(button);
    return;
  }

  const edgeSpring = animation.spring?.edge ?? {
    type: "spring",
    stiffness: 560,
    damping: 46,
    mass: 0.7,
    restDelta: 0.001,
  };
  const nextControls = [];

  if (svg && Object.keys(svgValues).length) {
    nextControls.push(animation.animate(svg, svgValues, edgeSpring));
  }
  if (gradientStops.length && Object.keys(gradientValues).length) {
    gradientStops.forEach((stop) => {
      nextControls.push(animation.animate(stop, gradientValues, edgeSpring));
    });
  }
  if (glow && Object.keys(glowValues).length) {
    nextControls.push(animation.animate(glow, glowValues, edgeSpring));
  }
  edgeToggleSpringControls.set(button, nextControls);
}

function syncEdgeToggleSpring(button, animated = true) {
  const state = edgeToggleStateFor(button);
  const active = button.getAttribute("aria-pressed") === "true";
  const scale = state.pressed
    ? 0.965
    : active
      ? state.hovered
        ? 1.015
        : 1
      : state.hovered
        ? 1.01
        : 1;
  const glowOpacity = active ? 0 : state.hovered ? 0.16 : 0.08;

  setEdgeToggleValues(
    button,
    {
      "--edge-toggle-active": active ? 1 : 0,
      "--edge-toggle-hover": state.hovered ? 1 : 0,
      "--edge-toggle-scale": scale,
      edgeGlowOpacity: glowOpacity,
    },
    animated,
  );
}

function springEdgeToggleSelection(button) {
  const state = edgeToggleStateFor(button);
  const active = button.getAttribute("aria-pressed") === "true";
  setEdgeToggleValues(
    button,
    {
      "--edge-toggle-active": active ? 1 : 0,
      "--edge-toggle-hover": state.hovered ? 1 : 0,
      "--edge-toggle-scale": active ? 1.035 : 0.975,
      edgeGlowOpacity: active ? 0 : 0.2,
    },
    true,
  );
  window.setTimeout(() => {
    syncEdgeToggleSpring(button, true);
  }, 120);
}

