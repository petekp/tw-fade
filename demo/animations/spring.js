// Local spring runtime and decorative SVG animations for demo/index.html.
// This file sets window.demoAnimations before demo-controls.js runs.

const prefersReducedMotion = window.matchMedia?.(
  "(prefers-reduced-motion: reduce)",
).matches;
const spring = {
  fade: {
    type: "spring",
    stiffness: 320,
    damping: 36,
    mass: 0.85,
    restDelta: 0.001,
  },
  scroll: {
    type: "spring",
    stiffness: 260,
    damping: 34,
    mass: 0.85,
    restDelta: 0.001,
  },
  sweep: {
    type: "spring",
    stiffness: 250,
    damping: 42,
    mass: 0.9,
    restDelta: 0.001,
  },
  installIcon: {
    // Soft + underdamped (ζ≈0.34): low stiffness gives a rubbery squish on
    // press/release rather than a stiff snap, while staying bouncy.
    type: "spring",
    stiffness: 340,
    damping: 10,
    mass: 0.62,
    restDelta: 0.001,
  },
  installCheck: {
    // Click pop: an upward initial velocity kicks the checkmark up to ~1.5
    // then it settles back to 1.0 in one continuous, satisfying bounce.
    // The damping ratio (zeta ~0.59) keeps the return calm: a single mild
    // dip to ~0.96 with a negligible secondary overshoot, not erratic ringing.
    type: "spring",
    stiffness: 200,
    damping: 10,
    mass: 0.8,
    velocity: 10,
    restDelta: 0.001,
  },
  edge: {
    type: "spring",
    stiffness: 560,
    damping: 46,
    mass: 0.7,
    restDelta: 0.001,
  },
  rail: {
    type: "spring",
    stiffness: 520,
    damping: 48,
    mass: 0.75,
    restDelta: 0.001,
  },
  token: {
    type: "spring",
    stiffness: 420,
    damping: 44,
    mass: 0.75,
    restDelta: 0.001,
  },
  lexBar: {
    // Notch grow-in (zeta ~0.63): the bar springs from 0 to full height with
    // one gentle, elegant overshoot — present but never bouncy or erratic.
    type: "spring",
    stiffness: 500,
    damping: 28,
    mass: 1,
    restDelta: 0.001,
  },
  swatch: {
    // Background-picker thumbnails (ζ≈0.89): a restrained overshoot on
    // hover/press, and a pop on selection (driven by a transient over-target,
    // not a velocity kick) that settles without feeling rubbery.
    type: "spring",
    stiffness: 520,
    damping: 34,
    mass: 0.7,
    restDelta: 0.001,
  },
};
const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
const observeGraphicActivity = (element, onChange) => {
  if (!element || typeof IntersectionObserver !== "function") {
    onChange(true);
    return;
  }
  let intersecting = true;
  let lastActive = null;
  const sync = () => {
    const next = intersecting && document.visibilityState !== "hidden";
    if (next === lastActive) return;
    lastActive = next;
    onChange(next);
  };
  const root =
    document.body && getComputedStyle(document.body).overflowY !== "visible"
      ? document.body
      : null;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) intersecting = entry.isIntersecting;
      sync();
    },
    { root, rootMargin: "200px 0px" },
  );
  observer.observe(element);
  document.addEventListener("visibilitychange", sync);
};
const finish = (control) =>
  control?.finished?.catch(() => {}) ?? Promise.resolve();
const setNumber = (element, property, value) => {
  element?.style.setProperty(property, String(value));
};
const readTranslate = (element, axis) => {
  const transform = getComputedStyle(element).transform;
  if (!transform || transform === "none") return 0;
  const matrix3d = transform.match(/^matrix3d\((.+)\)$/);
  if (matrix3d) {
    return Number(matrix3d[1].split(",")[axis === "x" ? 12 : 13]) || 0;
  }
  const matrix = transform.match(/^matrix\((.+)\)$/);
  if (matrix) {
    return Number(matrix[1].split(",")[axis === "x" ? 4 : 5]) || 0;
  }
  return 0;
};
const readValue = (element, property) => {
  const styles = getComputedStyle(element);
  if (property === "opacity") return Number(styles.opacity) || 0;
  if (property === "x" || property === "y")
    return readTranslate(element, property);
  if (property === "strokeDashoffset")
    return parseFloat(styles.strokeDashoffset) || 0;
  if (property.startsWith("--"))
    return Number(styles.getPropertyValue(property)) || 0;
  return parseFloat(styles[property]) || 0;
};
const writeValue = (element, property, value) => {
  if (property === "opacity") {
    element.style.opacity = String(value);
    return;
  }
  if (property === "x") {
    element.style.transform = `translate3d(${value}px, 0, 0)`;
    return;
  }
  if (property === "y") {
    element.style.transform = `translate3d(0, ${value}px, 0)`;
    return;
  }
  if (property === "strokeDashoffset") {
    element.style.strokeDashoffset = `${value}px`;
    return;
  }
  if (property.startsWith("--")) {
    element.style.setProperty(property, String(value));
    return;
  }
  element.style[property] = String(value);
};
const createLocalSpringAnimate =
  () =>
  (target, keyframes, transition = spring.fade) => {
    const elements =
      typeof target === "string"
        ? Array.from(document.querySelectorAll(target))
        : target instanceof NodeList
          ? Array.from(target)
          : Array.isArray(target)
            ? target
            : [target];
    const entries = elements.filter(Boolean).flatMap((element) =>
      Object.entries(keyframes).map(([property, to]) => ({
        element,
        property,
        target: Number(Array.isArray(to) ? to[to.length - 1] : to),
        value: readValue(element, property),
        // Optional initial velocity kick — lets a spring overshoot
        // past its target (e.g. a checkmark popping up to 1.2 on the
        // way to a 1.0 rest) instead of only easing in from rest.
        velocity: Number(transition.velocity) || 0,
      })),
    );
    const stiffness = transition.stiffness ?? 300;
    const damping = transition.damping ?? 36;
    const mass = transition.mass ?? 1;
    const restDelta = transition.restDelta ?? 0.001;
    const restSpeed = transition.restSpeed ?? 0.02;
    let frame = 0;
    let previous = performance.now();
    let resolveFinished;
    const finished = new Promise((resolve) => {
      resolveFinished = resolve;
    });

    const step = (now) => {
      const elapsed = Math.min(0.034, Math.max(0.001, (now - previous) / 1000));
      const substeps = Math.ceil(elapsed / (1 / 120));
      const dt = elapsed / substeps;
      previous = now;
      let settled = true;

      for (const entry of entries) {
        for (let index = 0; index < substeps; index++) {
          const force = -stiffness * (entry.value - entry.target);
          const drag = -damping * entry.velocity;
          const acceleration = (force + drag) / mass;
          entry.velocity += acceleration * dt;
          entry.value += entry.velocity * dt;
        }

        if (
          Math.abs(entry.velocity) > restSpeed ||
          Math.abs(entry.target - entry.value) > restDelta
        ) {
          settled = false;
        }
        writeValue(entry.element, entry.property, entry.value);
      }

      if (settled) {
        for (const entry of entries)
          writeValue(entry.element, entry.property, entry.target);
        resolveFinished();
        return;
      }
      frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return {
      finished,
      stop() {
        cancelAnimationFrame(frame);
        resolveFinished();
      },
    };
  };
const localSpringAnimate = createLocalSpringAnimate();
const animate = (target, keyframes, transition) =>
  localSpringAnimate(target, keyframes, transition);
const motionAnimations = {
  animate: (target, keyframes, transition) =>
    animate(target, keyframes, transition),
  copySweep: () => {},
  spring,
};
window.demoAnimations = motionAnimations;
document.documentElement.dataset.motionAnimations = prefersReducedMotion
  ? "reduced"
  : "local-spring";
document.addEventListener("tw-fade:copy-sweep", () => {
  motionAnimations.copySweep();
});
