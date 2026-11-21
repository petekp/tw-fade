function surfaceStateFor(button) {
  const existing = surfaceInteractionState.get(button);
  if (existing) return existing;
  const next = { hovered: false, pressed: false };
  surfaceInteractionState.set(button, next);
  return next;
}

function setSurfaceScale(button, buttonScale, swatchScale, animated = true) {
  const values = {
    "--surface-button-scale": buttonScale,
    "--surface-swatch-scale": swatchScale,
  };
  const motion = window.Motion;

  if (!motion) {
    for (const [property, value] of Object.entries(values)) {
      button.style.setProperty(property, String(value));
    }
    return;
  }

  let motionState = surfaceMotionState.get(button);
  if (!motionState) {
    const styles = getComputedStyle(button);
    motionState = Object.fromEntries(
      Object.keys(values).map((property) => {
        const value = motion.motionValue(
          parseFloat(styles.getPropertyValue(property)),
        );
        value.on("change", (latest) => {
          button.style.setProperty(property, String(latest));
        });
        return [property, { value, target: value.get() }];
      }),
    );
    surfaceMotionState.set(button, motionState);
  }

  const immediate = !animated || prefersReducedSurfaceMotion();
  for (const [property, target] of Object.entries(values)) {
    const state = motionState[property];
    if (immediate) {
      state.value.jump(target);
    } else if (state.target !== target) {
      motion.animate(state.value, target, {
        type: "spring",
        stiffness: 500,
        damping: 24,
        mass: 0.8,
        restDelta: 0.001,
        restSpeed: 0.02,
      });
    }
    state.target = target;
  }
}

function syncSurfaceButtonSpring(button, animated = true) {
  const state = surfaceStateFor(button);
  const checked = button.getAttribute("aria-checked") === "true";
  const buttonScale = state.pressed
    ? 0.92
    : checked
      ? 1.05
      : state.hovered
        ? 1.04
        : 1;
  const swatchScale = state.pressed
    ? checked
      ? 0.84
      : 0.5
    : checked
      ? 0.92
      : state.hovered
        ? 0.68
        : 0.54;

  setSurfaceScale(button, buttonScale, swatchScale, animated);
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

