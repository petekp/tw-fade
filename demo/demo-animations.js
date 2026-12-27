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
const creatorNote = document.querySelector(".creator-note-tooltip-root");
if (creatorNote) {
  const shimmers = creatorNote.querySelectorAll(".shimmer");
  observeGraphicActivity(creatorNote, (active) => {
    for (const shimmer of shimmers) {
      shimmer.style.animationPlayState = active ? "" : "paused";
    }
  });
}

function initHeroEntrance() {
  const hero = document.querySelector(".hero-title-stack[data-hero-entrance]");
  if (!hero) return;
  const surroundings = Array.from(document.querySelectorAll("[data-hero-reveal]"));
  const show = (element) => {
    element.removeAttribute("data-hero-reveal");
    element.style.removeProperty("opacity");
  };
  const complete = () => {
    hero.dataset.heroEntrance = "complete";
    hero.style.removeProperty("--hero-entrance-progress");
  };
  if (prefersReducedMotion || !window.Motion) {
    complete();
    surroundings.forEach(show);
    return;
  }

  let surroundingsStarted = false;
  const revealSurroundings = () => {
    if (surroundingsStarted) return;
    surroundingsStarted = true;
    for (const element of surroundings) {
      window.Motion.animate(element, { opacity: [0, 1] }, {
        duration: 0.65,
        delay: Number(element.dataset.heroReveal) * 0.1,
        ease: [0.22, 0.68, 0.24, 1],
        onComplete: () => show(element),
      });
    }
  };

  // CSS combines this progress with each layer's current scroll offset.
  window.Motion.animate(0, 1, {
    type: "spring",
    stiffness: 160,
    damping: 34,
    mass: 1,
    delay: 0.2,
    restDelta: 0.001,
    restSpeed: 0.001,
    onUpdate: (progress) => {
      hero.style.setProperty("--hero-entrance-progress", String(progress));
      if (progress >= 0.8) revealSurroundings();
    },
    onComplete: complete,
  });
}

// Motion's deferred script has loaded or failed before DOMContentLoaded.
document.addEventListener("DOMContentLoaded", initHeroEntrance, { once: true });

function initHeroPointer() {
  const hero = document.querySelector(".hero-title-stack[data-hero-entrance]");
  if (!hero || !window.Motion) return;
  const pointerMotion = window.matchMedia(
    "(prefers-reduced-motion: no-preference) and (any-hover: hover) and (any-pointer: fine)",
  );
  const layers = Array.from(hero.querySelectorAll(":scope > span"));
  layers.forEach((layer, index) => {
    layer.style.setProperty("--hero-layer-depth", String(index / (layers.length - 1)));
  });

  const axes = ["x", "y"].map((axis) => {
    const value = window.Motion.motionValue(0);
    value.on("change", (latest) => {
      hero.style.setProperty(`--hero-pointer-${axis}`, String(latest));
    });
    return { value, target: 0 };
  });
  const move = (targets, immediate = false) => {
    axes.forEach((axis, index) => {
      const target = targets[index];
      if (immediate) {
        axis.value.jump(target);
      } else if (axis.target !== target) {
        window.Motion.animate(axis.value, target, {
          type: "spring",
          stiffness: 140,
          damping: 30,
          mass: 1,
          restDelta: 0.001,
          restSpeed: 0.001,
        });
      }
      axis.target = target;
    });
  };

  let pointer = null;
  let frame = 0;
  const reset = (immediate = false) => {
    pointer = null;
    cancelAnimationFrame(frame);
    frame = 0;
    move([0, 0], immediate);
  };
  const update = () => {
    frame = 0;
    if (!pointer) return;
    // The stack stays still; measuring it avoids feedback from the moving layers.
    const rect = hero.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
      reset();
      return;
    }
    const radius = Math.max(rect.width * 0.6, 300);
    const clamp = (value) => Math.max(-1, Math.min(1, value / radius));
    move([
      clamp(pointer.x - rect.left - rect.width / 2),
      clamp(pointer.y - rect.top - rect.height / 2),
    ]);
  };
  const schedule = () => {
    if (pointer && !frame) frame = requestAnimationFrame(update);
  };
  window.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || !pointerMotion.matches) return;
    pointer = { x: event.clientX, y: event.clientY };
    schedule();
  }, { passive: true });
  window.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse") reset();
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => reset());
  window.addEventListener("blur", () => reset());
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  pointerMotion.addEventListener("change", () => {
    if (!pointerMotion.matches) reset(true);
  });
}

document.addEventListener("DOMContentLoaded", initHeroPointer, { once: true });
function initCopySweep() {
  const sweep = document.querySelector("[data-install-sweep]");
  if (!sweep) return;

  let sweepControl = null;
  let sweepOpacityControl = null;
  motionAnimations.copySweep = () => {
    sweepControl?.stop();
    sweepOpacityControl?.stop();
    const distance = Math.max(
      280,
      sweep.getBoundingClientRect().width * 1.25,
    );
    sweep.style.transform = `translate3d(${-distance}px, 0, 0)`;
    sweep.style.opacity = "0";
    sweepControl = animate(sweep, { x: distance }, spring.sweep);
    sweepOpacityControl = animate(sweep, { opacity: 1 }, spring.fade);
    sleep(460).then(() => {
      sweepOpacityControl = animate(sweep, { opacity: 0 }, spring.fade);
    });
  };
}

function initWaveBackground() {
  const field = document.querySelector("[data-demo-wave-field]");
  const pattern = document.querySelector("[data-demo-wave-pattern]");
  const path = document.querySelector("[data-demo-wave-path]");
  const strips = document.querySelector("[data-demo-wave-strips]");
  const svg = field?.querySelector("svg");
  if (!field || !pattern || !path || !svg) return;

  const params = {
    amplitudeTop: 60,
    wavelengthTop: 543,
    cycles: 3,
    spacing: 128,
    columns: 1,
    stagger: false,
    ...(window.__demoWaveParams || {}),
  };

  // Stepped per-strip fill (tuned in wave-lab.html): every band between wave
  // lines gets ONE flat shade, stepping across the screen along `angle`.
  // Color comes from --demo-wave-fill (CSS); only opacity is set per strip.
  const fill = {
    angle: 180,
    opacityStart: 0.122,
    opacityEnd: 0.0,
    offsetStart: 0,
    offsetEnd: 77,
  };

  const round = (value) => Number(value.toFixed(3));
  const lerp = (from, to, amount) => from + (to - from) * amount;
  const clamp01 = (value) => (value < 0 ? 0 : value > 1 ? 1 : value);
  // Short sine-matched spans remove the center-crossing curvature jump while
  // keeping the old half-wave Bezier's tuned 45px visual reach.
  const sineSegmentsPerCycle = 8;
  const tunedAmplitudeScale = 0.75;
  const columnCubics = (centerX, sign0, amplitude, wavelength, cycleCount) => {
    const visualAmplitude = amplitude * tunedAmplitudeScale;
    const segmentCount = sineSegmentsPerCycle * cycleCount;
    const segmentHeight = wavelength / sineSegmentsPerCycle;
    const phaseStep = (Math.PI * 2) / sineSegmentsPerCycle;
    const cubics = [];

    for (let segment = 0; segment < segmentCount; segment += 1) {
      const phase0 = segment * phaseStep;
      const phase1 = phase0 + phaseStep;
      const y0 = segment * segmentHeight;
      const y1 = (segment + 1) * segmentHeight;
      const x0 = centerX + sign0 * visualAmplitude * Math.sin(phase0);
      const x3 = centerX + sign0 * visualAmplitude * Math.sin(phase1);
      const dx0 = sign0 * visualAmplitude * Math.cos(phase0) * phaseStep;
      const dx1 = sign0 * visualAmplitude * Math.cos(phase1) * phaseStep;

      cubics.push({
        p0: { x: x0, y: y0 },
        p1: { x: x0 + dx0 / 3, y: y0 + segmentHeight / 3 },
        p2: { x: x3 - dx1 / 3, y: y1 - segmentHeight / 3 },
        p3: { x: x3, y: y1 },
      });
    }

    return cubics;
  };

  const cubicsPath = (cubics) => {
    let d = `M${round(cubics[0].p0.x)} ${round(cubics[0].p0.y)}`;
    for (const c of cubics) {
      d += `C${round(c.p1.x)} ${round(c.p1.y)} ${round(c.p2.x)} ${round(c.p2.y)} ${round(c.p3.x)} ${round(c.p3.y)}`;
    }
    return d;
  };

  const buildWave = (amplitude, wavelength) => {
    const cycleCount = Math.round(params.cycles);
    const columnCount = Math.round(params.columns);
    const tileWidth = Math.round(params.spacing) * columnCount;
    const tileHeight = cycleCount * wavelength;
    let d = "";

    for (let column = 0; column < columnCount; column += 1) {
      const centerX = params.spacing * column + params.spacing / 2;
      const initialSign = params.stagger && column % 2 === 1 ? -1 : 1;
      d += cubicsPath(
        columnCubics(centerX, initialSign, amplitude, wavelength, cycleCount),
      );
    }

    return { d, tileWidth, tileHeight };
  };

  const shiftCubics = (cubics, dx) =>
    cubics.map((c) => ({
      p0: { x: c.p0.x + dx, y: c.p0.y },
      p1: { x: c.p1.x + dx, y: c.p1.y },
      p2: { x: c.p2.x + dx, y: c.p2.y },
      p3: { x: c.p3.x + dx, y: c.p3.y },
    }));

  // Closed path for the strip between two adjacent wave lines: down the left
  // edge, across the bottom, up the right edge (reversed), close across top.
  const stripPath = (left, right, cxLeft, cxRight, totalHeight) => {
    let d = `M${round(cxLeft)} 0`;
    for (const c of left) {
      d += `C${round(c.p1.x)} ${round(c.p1.y)} ${round(c.p2.x)} ${round(c.p2.y)} ${round(c.p3.x)} ${round(c.p3.y)}`;
    }
    d += `L${round(cxRight)} ${round(totalHeight)}`;
    for (let i = right.length - 1; i >= 0; i -= 1) {
      const c = right[i];
      d += `C${round(c.p2.x)} ${round(c.p2.y)} ${round(c.p1.x)} ${round(c.p1.y)} ${round(c.p0.x)} ${round(c.p0.y)}`;
    }
    return `${d}Z`;
  };

  // A strip's flat shade: project its horizontal center onto the gradient
  // direction (0°=left→right), remap through the start/end stop offsets.
  const stripShade = (centerX, fieldWidth, fieldHeight) => {
    const rad = (fill.angle * Math.PI) / 180;
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);
    const half = (Math.abs(dirX) * fieldWidth + Math.abs(dirY) * fieldHeight) / 2 || 1;
    const t = ((centerX - fieldWidth / 2) * dirX + half) / (2 * half);
    const o0 = fill.offsetStart / 100;
    const o1 = fill.offsetEnd / 100;
    const span = o1 - o0 || 1e-6;
    return lerp(fill.opacityStart, fill.opacityEnd, clamp01((t - o0) / span));
  };

  const buildStrips = (amplitude, wavelength, fieldWidth, fieldHeight) => {
    if (!strips || !fieldWidth || !fieldHeight) return;
    const spacing = Math.round(params.spacing);
    const cycleCount = Math.ceil(fieldHeight / wavelength) + 1;
    const totalHeight = cycleCount * wavelength;
    const base = columnCubics(0, 1, amplitude, wavelength, cycleCount);
    const columnMax = Math.ceil(fieldWidth / spacing) + 1;
    for (let column = -1; column < columnMax; column += 1) {
      const cxLeft = column * spacing + spacing / 2;
      const cxRight = cxLeft + spacing;
      const d = stripPath(
        shiftCubics(base, cxLeft),
        shiftCubics(base, cxRight),
        cxLeft,
        cxRight,
        totalHeight,
      );
      const opacity = round(stripShade(cxLeft + spacing / 2, fieldWidth, fieldHeight));
      let strip = strips.children[column + 1];
      if (!strip) {
        strip = document.createElementNS("http://www.w3.org/2000/svg", "path");
        strip.setAttribute("shape-rendering", "geometricPrecision");
        strips.appendChild(strip);
      }
      strip.setAttribute("d", d);
      strip.setAttribute("fill-opacity", String(opacity));
    }
    while (strips.children.length > columnMax + 1) {
      strips.lastElementChild.remove();
    }
  };

  const wave = buildWave(params.amplitudeTop, params.wavelengthTop);
  pattern.setAttribute("width", String(wave.tileWidth));
  pattern.setAttribute("height", String(wave.tileHeight));
  path.setAttribute("d", wave.d);
  document.documentElement.dataset.waveField = "svg";
  const resize = () => {
    const { width, height } = svg.getBoundingClientRect();
    buildStrips(params.amplitudeTop, params.wavelengthTop, Math.round(width), Math.round(height));
  };
  resize();
  if (typeof ResizeObserver === "function") new ResizeObserver(resize).observe(svg);
  else window.addEventListener("resize", resize);
}

if (!prefersReducedMotion) initCopySweep();
function observeFeatureMotion(element, onChange) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false;
  const update = () => onChange(visible && !reduced.matches, reduced.matches);
  observeGraphicActivity(element, (active) => {
    visible = active;
    update();
  });
  reduced.addEventListener("change", update);
}

function runFeatureTimeline(selector, createAnimations) {
  const svg = document.querySelector(selector);
  if (!svg) return;
  let animations;
  observeFeatureMotion(svg, (active, reduced) => {
    if (active) animations ??= createAnimations(svg);
    for (const animation of animations ?? []) {
      if (reduced) animation.cancel();
      else if (active) animation.play();
      else animation.pause();
    }
  });
}

function featureEase(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function springResponse(time, decay, frequency) {
  const phase = frequency * time;
  return 1 - Math.exp(-decay * time) *
    (Math.cos(phase) + (decay / frequency) * Math.sin(phase));
}

function scrollAwareAnimations(svg) {
  const rows = svg.querySelector(".scroll-aware-rows");
  const thumb = svg.querySelector(".scroll-aware-thumb");
  const viewport = svg.querySelector("mask");
  const padding = rows.firstElementChild.y.baseVal.value - viewport.y.baseVal.value;
  const last = rows.lastElementChild;
  const contentEnd = last.y.baseVal.value + last.height.baseVal.value + padding;
  const travel = contentEnd - viewport.y.baseVal.value - viewport.height.baseVal.value;
  const track = svg.querySelector(".scroll-aware-scrollbar-track");
  const thumbTravel = track.height.baseVal.value - thumb.height.baseVal.value;
  const poses = [{ offset: 0, y: 0, pressure: 0 }];
  const spring = (t) => springResponse(t, 6.2, 5.4);
  const springEnd = spring(1);

  function flick(start, end, from, to) {
    const steps = Math.round((end - start) * 200);
    const stops = [0, padding, travel - padding, travel];
    if (to < from) stops.reverse();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const offset = start + (end - start) * t;
      const y = from + (to - from) * (spring(t) / springEnd);
      const pressure = featureEase(t / 0.14) * (1 - featureEase((t - 0.19) / 0.64));
      const previous = poses.at(-1);
      for (const stop of stops) {
        if ((previous.y - stop) * (y - stop) >= 0) continue;
        const fraction = (stop - previous.y) / (y - previous.y);
        poses.push({
          offset: previous.offset + fraction * (offset - previous.offset),
          y: stop,
          pressure: previous.pressure + fraction * (pressure - previous.pressure),
        });
      }
      poses.push({ offset, y, pressure });
    }
  }

  flick(0.08, 0.52, 0, travel);
  flick(0.60, 0.99, travel, 0);
  poses.push({ offset: 1, y: 0, pressure: 0 });
  const animatePoses = (element, keyframe) =>
    element.animate(poses.map((pose) => ({ offset: pose.offset, ...keyframe(pose) })), {
      duration: 8200,
      iterations: Infinity,
    });
  return [
    animatePoses(rows, ({ y }) => ({ transform: `translateY(${-y}px)` })),
    animatePoses(thumb, ({ y, pressure }) => {
      const progress = Math.max(0, Math.min(1, y / travel));
      return { transform: `translateY(${thumbTravel * progress}px) scaleX(${1 + pressure * 0.26})` };
    }),
    animatePoses(svg.querySelector(".scroll-aware-reveal-top"), ({ y }) => ({
      opacity: 1 - featureEase(y / padding),
    })),
    animatePoses(svg.querySelector(".scroll-aware-reveal-bottom"), ({ y }) => ({
      opacity: 1 - featureEase((travel - y) / padding),
    })),
  ];
}

function composableAnimations(svg) {
  const [first, second] = svg.querySelectorAll(".kin-line");
  const duration = 9100;
  const animations = [];
  const play = (element, frames, start = 0) => {
    const keyframes = frames.map(({ time, ...style }) => ({ offset: time / duration, ...style }));
    animations.push(element.animate(keyframes, { duration, iterations: Infinity, delay: start - duration }));
  };
  const arrive = (t) => 1 - (1 - t) ** 4 * (1 + 4 * t);
  const sample = (start, length, frame) => Array.from({ length: 25 }, (_, index) => {
    const t = index / 24;
    return { time: start + length * t, ...frame(t) };
  });
  const translate = (y) => `translateY(${y}px)`;
  const showTop = 1150;
  const addLine = 2560;
  const showTravel = 4440;
  const showX = 6300;
  const showSize = showX + 75;
  const removeLine = 8260;
  const lineGone = removeLine + 260;

  for (const [line, idle, paired] of [[first, 95, 78], [second, 125, 112]]) {
    const position = (t) => ({ transform: translate(idle + (paired - idle) * t) });
    play(line, [
      { time: 0, ...position(0) },
      ...sample(addLine, 500, (t) => position(arrive(t))),
      ...sample(removeLine, 430, (t) => position(1 - arrive(t))),
      { time: duration, ...position(0) },
    ]);
  }
  play(second, [
    { time: 0, opacity: 0 }, { time: addLine + 60, opacity: 0 },
    { time: addLine + 255, opacity: 1 }, { time: removeLine, opacity: 1 },
    { time: lineGone, opacity: 0 }, { time: duration, opacity: 0 },
  ]);

  const lettersIn = sample(0, 350, (t) => ({
    opacity: arrive(Math.min(1, t * 1.2)),
    transform: translate(t === 1 ? 0 : 10 * (1 - springResponse(t, 6.3, 5.2))),
  }));
  function cascade(word, startTime, endTime, firstLetterDelay = 80) {
    const text = word.firstElementChild;
    const x = text.x.baseVal.getItem(0).value;
    const letters = Array.from(text.textContent, (value, i) => {
      const letter = text.cloneNode(false);
      letter.textContent = value;
      letter.setAttribute("x", x + 14.2 * i);
      return letter;
    });
    word.replaceChildren(...letters);
    const exit = endTime - startTime;
    play(word, [
      { time: 0, opacity: 1, transform: translate(0) },
      { time: exit, opacity: 1, transform: translate(0) },
      { time: exit + 115, opacity: 0, transform: translate(-6) },
      { time: duration, opacity: 0, transform: translate(-6) },
    ], startTime);
    letters.forEach((letter, i) => {
      const delay = firstLetterDelay + i * 17;
      play(letter, [
        { time: 0, opacity: 0, transform: translate(10) },
        ...lettersIn.map((frame) => ({ ...frame, time: delay + frame.time })),
        { time: duration, opacity: 1, transform: translate(0) },
      ], startTime);
    });
  }
  const [y, top, end, x] = first.querySelectorAll(".kin-tok");
  const [start, travel, size] = second.querySelectorAll(".kin-tok");
  cascade(y, removeLine, duration + showTop);
  cascade(top, showTop, addLine);
  cascade(end, addLine, showX);
  cascade(x, showX, removeLine);
  cascade(start, addLine + 75, showTravel, 15);
  cascade(travel, showTravel, showSize);
  cascade(size, showSize, lineGone);
  return animations;
}

const blurGraphic = document.querySelector(".feature-graphic-blur");
if (blurGraphic) {
  observeGraphicActivity(blurGraphic, (active) => {
    blurGraphic.style.setProperty("--ring-play-state", active ? "running" : "paused");
  });
}

runFeatureTimeline(".feature-graphic-scroll svg", scrollAwareAnimations);
runFeatureTimeline(".feature-graphic-compose svg", composableAnimations);
// Live sliders for the eased-curve feel knobs (?tune only; never rendered in
// the published demo without that query parameter).
function mountEasedCurveTuner(curve, config) {
  if (
    !new URLSearchParams(window.location.search).has("tune") ||
    document.querySelector(".eased-tuner")
  ) {
    return;
  }

  const defaults = { ...config };
  const fields = [
    {
      key: "lapDuration",
      label: "Lap duration",
      min: 1000,
      max: 8000,
      step: 50,
      format: (value) => `${Math.round(value)} ms`,
    },
    {
      key: "downhillBoost",
      label: "Downhill boost",
      min: 0,
      max: 4,
      step: 0.1,
      format: (value) => value.toFixed(1),
    },
    {
      key: "uphillDrag",
      label: "Uphill drag",
      min: 0,
      max: 4,
      step: 0.1,
      format: (value) => value.toFixed(1),
    },
    {
      key: "minSpeed",
      label: "Min speed",
      min: 0.1,
      max: 1.5,
      step: 0.05,
      format: (value) => value.toFixed(2),
    },
  ];

  if (!document.getElementById("eased-tuner-style")) {
    const style = document.createElement("style");
    style.id = "eased-tuner-style";
    style.textContent = `
.eased-tuner{position:fixed;right:16px;bottom:16px;z-index:2147483000;width:228px;
  padding:12px 14px 13px;border-radius:12px;border:1px solid rgba(255,255,255,.1);
  background:rgba(18,18,20,.86);backdrop-filter:blur(12px);
  -webkit-backdrop-filter:blur(12px);box-shadow:0 8px 30px rgba(0,0,0,.45);
  color:#e6e6e6;font:500 11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace}
.eased-tuner[data-collapsed="true"] .eased-tuner-body{display:none}
.eased-tuner-head{display:flex;align-items:center;justify-content:space-between;
  margin-bottom:10px}
.eased-tuner-title{letter-spacing:.04em;text-transform:uppercase;font-size:10px;
  color:#9b9b9b}
.eased-tuner-toggle{cursor:pointer;border:none;background:none;color:#9b9b9b;
  font:inherit;padding:0 4px;line-height:1}
.eased-tuner-row{margin-bottom:10px}
.eased-tuner-label{display:flex;justify-content:space-between;margin-bottom:5px}
.eased-tuner-label span:last-child{color:var(--demo-accent-text,#7dd3fc)}
.eased-tuner input[type=range]{width:100%;height:4px;-webkit-appearance:none;
  appearance:none;background:rgba(255,255,255,.14);border-radius:999px;outline:none;
  margin:0;cursor:pointer}
.eased-tuner input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;
  appearance:none;width:13px;height:13px;border-radius:50%;
  background:var(--demo-accent-text,#7dd3fc);border:none;
  box-shadow:0 0 0 3px rgba(125,211,252,.18)}
.eased-tuner input[type=range]::-moz-range-thumb{width:13px;height:13px;
  border-radius:50%;background:var(--demo-accent-text,#7dd3fc);border:none}
.eased-tuner-actions{display:flex;gap:8px;margin-top:12px}
.eased-tuner-btn{flex:1;cursor:pointer;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.04);color:#d4d4d4;font:inherit;padding:6px 0;
  border-radius:7px}
.eased-tuner-btn:hover{background:rgba(255,255,255,.09)}`;
    document.head.appendChild(style);
  }

  const panel = document.createElement("div");
  panel.className = "eased-tuner";
  const accent = getComputedStyle(curve)
    .getPropertyValue("--demo-accent-text")
    .trim();
  if (accent) panel.style.setProperty("--demo-accent-text", accent);

  const head = document.createElement("div");
  head.className = "eased-tuner-head";
  const title = document.createElement("span");
  title.className = "eased-tuner-title";
  title.textContent = "Eased gradient";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "eased-tuner-toggle";
  toggle.textContent = "–";
  toggle.addEventListener("click", () => {
    const collapsed = panel.dataset.collapsed === "true";
    panel.dataset.collapsed = collapsed ? "false" : "true";
    toggle.textContent = collapsed ? "–" : "+";
  });
  head.append(title, toggle);

  const body = document.createElement("div");
  body.className = "eased-tuner-body";
  const inputEls = {};
  const valueEls = {};

  for (const field of fields) {
    const row = document.createElement("div");
    row.className = "eased-tuner-row";

    const label = document.createElement("div");
    label.className = "eased-tuner-label";
    const name = document.createElement("span");
    name.textContent = field.label;
    const value = document.createElement("span");
    value.textContent = field.format(config[field.key]);
    label.append(name, value);

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = String(field.step);
    input.value = String(config[field.key]);
    input.addEventListener("input", () => {
      const next = Number(input.value);
      config[field.key] = next;
      value.textContent = field.format(next);
    });

    inputEls[field.key] = input;
    valueEls[field.key] = value;
    row.append(label, input);
    body.appendChild(row);
  }

  const syncControls = () => {
    for (const field of fields) {
      inputEls[field.key].value = String(config[field.key]);
      valueEls[field.key].textContent = field.format(config[field.key]);
    }
  };

  const actions = document.createElement("div");
  actions.className = "eased-tuner-actions";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "eased-tuner-btn";
  copyBtn.textContent = "Copy values";
  copyBtn.addEventListener("click", async () => {
    const text = fields
      .map((field) => {
        const raw = config[field.key];
        const value =
          field.key === "lapDuration"
            ? Math.round(raw)
            : Math.round(raw * 100) / 100;
        return `    ${field.key}: ${value},`;
      })
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "Copied!";
    } catch {
      copyBtn.textContent = "Copy failed";
      window.prompt("Copy these values:", text);
    }
    window.setTimeout(() => {
      copyBtn.textContent = "Copy values";
    }, 1200);
  });

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "eased-tuner-btn";
  resetBtn.textContent = "Reset";
  resetBtn.addEventListener("click", () => {
    Object.assign(config, defaults);
    syncControls();
  });

  actions.append(copyBtn, resetBtn);
  body.appendChild(actions);
  panel.append(head, body);
  document.body.appendChild(panel);
}
function initEasedCurveGraphic() {
  const svg = document.querySelector(".feature-graphic-eased svg");
  if (!svg) return;
  const base = svg.querySelector(".eased-curve-base");
  const curve = svg.querySelector(".eased-curve-active");
  const guide = svg.querySelector(".eased-handle-line");
  const gradient = svg.querySelector("#eased-curve-illumination");
  const handles = [...svg.querySelectorAll(".eased-handle-point")];
  const lights = [...svg.querySelectorAll(".eased-anchor-lights circle")];
  const anchors = lights.map((dot) => [dot.cx.baseVal.value, dot.cy.baseVal.value]);
  const config = {
    lapDuration: 3800,
    downhillBoost: 0.9,
    uphillDrag: 0.6,
    minSpeed: 0.35,
  };

  const steps = 75;
  const samples = steps * 2;
  const positions = new Float64Array(samples + 1);
  const times = new Float64Array(samples + 1);

  function traceCurve(controls) {
    let previousY = anchors[0][1];
    positions[0] = anchors[0][0];
    for (let segment = 0; segment < 2; segment++) {
      const start = anchors[segment];
      const first = controls[2 * segment];
      const second = controls[2 * segment + 1];
      const end = anchors[segment + 1];
      for (let step = 1; step <= steps; step++) {
        const index = segment * steps + step;
        const t = step / steps;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const d = t * t * t;
        const x = a * start[0] + b * first[0] + c * second[0] + d * end[0];
        const y = a * start[1] + b * first[1] + c * second[1] + d * end[1];
        const distance = Math.hypot(x - positions[index - 1], y - previousY);
        const slope = (y - previousY) / distance;
        const gain = slope > 0 ? config.downhillBoost : config.uphillDrag;
        const speed = Math.max(config.minSpeed, 1 + slope * gain);
        times[index] = times[index - 1] + distance / speed;
        positions[index] = x;
        previousY = y;
      }
    }
  }

  function xAtPhase(phase) {
    const time = phase * times[samples];
    let left = 0;
    let right = samples;
    while (right - left > 1) {
      const mid = (left + right) >> 1;
      if (times[mid] < time) left = mid;
      else right = mid;
    }
    const fraction = (time - times[left]) / (times[right] - times[left]);
    return positions[left] + (positions[right] - positions[left]) * fraction;
  }

  function moveHandles(turn) {
    const dx = 41 + Math.sin(turn) * 7;
    const dy = 70 + Math.sin(turn - 0.84) * 4;
    const [cx, cy] = anchors[1];
    const controls = [
      [72 + Math.sin(turn + 1.2) * 7, 46 + Math.sin(turn + 0.6) * 4],
      [cx - dx, cy - dy],
      [cx + dx, cy + dy],
      [244 + Math.cos(turn - 0.6) * 7, 186 + Math.sin(turn + 0.2) * 4],
    ];
    traceCurve(controls);
    const point = ([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`;
    const [a, b, c, d] = controls.map(point);
    const path = `M${anchors[0]}C${a} ${b} ${anchors[1]}C${c} ${d} ${anchors[2]}`;
    base.setAttribute("d", path);
    curve.setAttribute("d", path);
    guide.setAttribute("d", `M${anchors[0]}L${a}M${anchors[1]}L${b}M${anchors[1]}L${c}M${anchors[2]}L${d}`);
    handles.forEach((handle, i) => {
      handle.setAttribute("cx", controls[i][0]);
      handle.setAttribute("cy", controls[i][1]);
    });
  }

  function paintRibbon(phase) {
    const halfSpan = 0.143;
    const left = xAtPhase(phase - halfSpan);
    const right = xAtPhase(phase + halfSpan);
    gradient.setAttribute("x1", left);
    gradient.setAttribute("x2", right);
    const brightness = featureEase(Math.min(phase / 0.07, (1 - phase) / 0.085));
    curve.style.opacity = String(brightness);
    lights.forEach((light, i) => {
      const u = (anchors[i][0] - left) / (right - left);
      const coverage = featureEase(Math.min(u, 1 - u) / 0.38);
      light.style.opacity = String(featureEase(1.6 * coverage * brightness));
    });
  }

  let phase = 0;
  let turn = 0;
  let lastTime;
  let frame;
  function tick(now) {
    const elapsed = Math.min(40, now - (lastTime ?? now));
    lastTime = now;
    phase = (phase + elapsed / config.lapDuration) % 1;
    turn = (turn + elapsed / 15200) % 1;
    moveHandles(turn * 2 * Math.PI);
    paintRibbon(phase);
    frame = requestAnimationFrame(tick);
  }

  observeFeatureMotion(svg, (active, reduced) => {
    cancelAnimationFrame(frame);
    guide.style.animationPlayState = active ? "running" : "paused";
    lastTime = undefined;
    if (active) frame = requestAnimationFrame(tick);
    if (reduced) {
      gradient.setAttribute("x1", anchors[0][0]);
      gradient.setAttribute("x2", anchors[2][0]);
      curve.style.removeProperty("opacity");
      for (const light of lights) light.style.removeProperty("opacity");
    }
  });
  mountEasedCurveTuner(curve, config);
}

initEasedCurveGraphic();
function createAnybgFluidSolver(simW = 128, simH = 64) {
  const simCount = simW * simH;
  let hCurr = new Float32Array(simCount);
  let hVel = new Float32Array(simCount);
  let hNext = new Float32Array(simCount);
  let vx = new Float32Array(simCount);
  let vy = new Float32Array(simCount);
  let vxNext = new Float32Array(simCount);
  let vyNext = new Float32Array(simCount);
  let dye = new Float32Array(simCount);
  let dyeNext = new Float32Array(simCount);
  const simBytes = new Uint8Array(simCount * 4);

  const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const sampleBilinear = (arr, x, y) => {
    const cx = clampNum(x, 0, simW - 1.001);
    const cy = clampNum(y, 0, simH - 1.001);
    const x0 = cx | 0;
    const y0 = cy | 0;
    const fx = cx - x0;
    const fy = cy - y0;
    const i00 = y0 * simW + x0;
    const i10 = i00 + 1;
    const i01 = i00 + simW;
    const i11 = i01 + 1;
    const top = arr[i00] + (arr[i10] - arr[i00]) * fx;
    const bot = arr[i01] + (arr[i11] - arr[i01]) * fx;
    return top + (bot - top) * fy;
  };

  const splat = (nx, ny, fx, fy, waveImpulse, dyeAmount, radius) => {
    const cx = clampNum(nx, 0, 1) * (simW - 1);
    const cy = clampNum(ny, 0, 1) * (simH - 1);
    const r = Math.max(1, radius);
    const r2 = r * r;
    const yMin = Math.max(1, Math.floor(cy - r));
    const yMax = Math.min(simH - 2, Math.ceil(cy + r));
    const xMin = Math.max(1, Math.floor(cx - r));
    const xMax = Math.min(simW - 2, Math.ceil(cx + r));

    for (let y = yMin; y <= yMax; y++) {
      const dy = y - cy;
      const row = y * simW;
      for (let x = xMin; x <= xMax; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const w = Math.exp((-d2 / r2) * 2.2);
        const idx = row + x;
        hCurr[idx] = clampNum(hCurr[idx] + waveImpulse * w, -1.35, 1.35);
        hVel[idx] = clampNum(hVel[idx] + waveImpulse * 0.26 * w, -0.8, 0.8);
        vx[idx] = clampNum(vx[idx] + fx * w, -1.8, 1.8);
        vy[idx] = clampNum(vy[idx] + fy * w, -1.8, 1.8);
        dye[idx] = clampNum(dye[idx] + dyeAmount * w, 0, 1.3);
      }
    }
  };

  let ambientPhase = 0;

  const step = (dt) => {
    const s = clampNum(dt * 60, 0.15, 1.5);
    ambientPhase += dt * 0.12;
    // Subtle drifting ambient currents so the fluid horizon breathes continuously
    const ax1 = 0.24 + 0.16 * Math.sin(ambientPhase * 0.71);
    const ay1 = 0.48 + 0.14 * Math.cos(ambientPhase * 0.93);
    splat(
      ax1,
      ay1,
      Math.cos(ambientPhase) * 0.014 * s,
      Math.sin(ambientPhase * 0.8) * 0.014 * s,
      Math.sin(ambientPhase * 2.1) * 0.008 * s,
      0.01 * s,
      10,
    );
    const ax2 = 0.76 + 0.16 * Math.cos(ambientPhase * 0.63);
    const ay2 = 0.52 + 0.14 * Math.sin(ambientPhase * 0.87);
    splat(
      ax2,
      ay2,
      -Math.sin(ambientPhase * 0.9) * 0.014 * s,
      Math.cos(ambientPhase * 0.7) * 0.014 * s,
      Math.cos(ambientPhase * 1.9) * 0.008 * s,
      0.01 * s,
      10,
    );

    // 1. Medium-viscosity heightfield swell coupled with fluid velocity
    const diffH = clampNum(0.09 * s, 0.015, 0.16);
    const hVelDamp = Math.pow(0.92, s);
    const hDecay = Math.pow(0.986, s);
    for (let y = 1; y < simH - 1; y++) {
      const row = y * simW;
      for (let x = 1; x < simW - 1; x++) {
        const i = row + x;
        const avgH =
          0.25 *
          (hCurr[i - 1] + hCurr[i + 1] + hCurr[i - simW] + hCurr[i + simW]);
        const lapH = 4 * (avgH - hCurr[i]);
        const advH = sampleBilinear(
          hCurr,
          x - vx[i] * 0.24 * s,
          y - vy[i] * 0.24 * s,
        );
        const hDiffused = advH * (1 - diffH) + avgH * diffH;
        hVel[i] = clampNum((hVel[i] + lapH * 0.018 * s) * hVelDamp, -0.8, 0.8);
        hNext[i] = clampNum(
          (hDiffused + hVel[i] * 0.72 * s) * hDecay,
          -1.35,
          1.35,
        );
      }
    }

    // Soft absorbing boundary damping
    const edgeDamp = Math.pow(0.88, s);
    for (let x = 0; x < simW; x++) {
      hNext[x] = hCurr[simW + x] * edgeDamp;
      hNext[(simH - 1) * simW + x] = hCurr[(simH - 2) * simW + x] * edgeDamp;
    }
    for (let y = 0; y < simH; y++) {
      const row = y * simW;
      hNext[row] = hCurr[row + 1] * edgeDamp;
      hNext[row + simW - 1] = hCurr[row + simW - 2] * edgeDamp;
    }

    // 2. Semi-Lagrangian advection + medium-viscosity diffusion for velocity & dye
    const advScale = 0.28 * s;
    const diffV = clampNum(0.11 * s, 0.02, 0.18);
    const diffD = clampNum(0.08 * s, 0.015, 0.14);
    const velDrag = Math.pow(0.968, s);
    const dyeDecay = Math.pow(0.986, s);
    for (let y = 1; y < simH - 1; y++) {
      const row = y * simW;
      for (let x = 1; x < simW - 1; x++) {
        const i = row + x;
        const sx = clampNum(x - vx[i] * advScale, 0, simW - 1.001);
        const sy = clampNum(y - vy[i] * advScale, 0, simH - 1.001);

        const advVx = sampleBilinear(vx, sx, sy);
        const advVy = sampleBilinear(vy, sx, sy);
        const advDye = sampleBilinear(dye, sx, sy);

        const avgVx =
          0.25 * (vx[i - 1] + vx[i + 1] + vx[i - simW] + vx[i + simW]);
        const avgVy =
          0.25 * (vy[i - 1] + vy[i + 1] + vy[i - simW] + vy[i + simW]);
        const avgDye =
          0.25 * (dye[i - 1] + dye[i + 1] + dye[i - simW] + dye[i + simW]);

        vxNext[i] = clampNum(
          (advVx * (1 - diffV) + avgVx * diffV) * velDrag,
          -1.8,
          1.8,
        );
        vyNext[i] = clampNum(
          (advVy * (1 - diffV) + avgVy * diffV) * velDrag,
          -1.8,
          1.8,
        );
        dyeNext[i] = clampNum(
          (advDye * (1 - diffD) + avgDye * diffD) * dyeDecay,
          0,
          1.3,
        );
      }
    }

    // Swap ping-pong buffers without allocation
    const tmpH = hCurr;
    hCurr = hNext;
    hNext = tmpH;

    const tmpVx = vx;
    vx = vxNext;
    vxNext = tmpVx;

    const tmpVy = vy;
    vy = vyNext;
    vyNext = tmpVy;

    const tmpDye = dye;
    dye = dyeNext;
    dyeNext = tmpDye;

    for (let i = 0; i < simCount; i++) {
      const idx = i * 4;
      simBytes[idx] = clampNum(
        Math.round((hCurr[i] * 0.5 + 0.5) * 255),
        0,
        255,
      );
      simBytes[idx + 1] = clampNum(
        Math.round((vx[i] * 0.35 + 0.5) * 255),
        0,
        255,
      );
      simBytes[idx + 2] = clampNum(
        Math.round((vy[i] * 0.35 + 0.5) * 255),
        0,
        255,
      );
      simBytes[idx + 3] = clampNum(Math.round(dye[i] * 255), 0, 255);
    }
  };

  return {
    simW,
    simH,
    bytes: simBytes,
    splat,
    step,
  };
}
// Each effect returns (phase, energy, iridescence): the position in the palette,
// the brightness, and the hue shift. They vary slowly across the stage, so they
// are drawn at low resolution and stretched.
const ANYBG_EFFECTS_GLSL = `
    // 1: Seigaiha — Fluid-Advected Bioluminescent Tidal Caustics
    vec3 fieldSeigaiha(vec2 p, float h, vec2 vel, float dye, vec2 gradH) {
      float t = uTime * 0.25;
      vec2 sp = p * 1.02 + vec2(uScroll * 0.00065, 0.0) - vel * 0.21;

      vec2 q = vec2(
        fbm(sp * 1.15 + vec2(t * 0.26, -t * 0.18) + vel * 0.28),
        fbm(sp * 1.15 + vec2(-t * 0.20, t * 0.22) + vec2(5.2, 1.3))
      );
      vec2 r = vec2(
        fbm(sp * 1.65 + 1.9 * q + vec2(t * 0.30, 1.7) + gradH * 0.52),
        fbm(sp * 1.65 + 1.9 * q + vec2(-t * 0.27, 9.2))
      );

      float c1 = sin((sp.x * 3.2 + sp.y * 2.2 + r.x * 4.0 + h * 1.90) - t * 1.25);
      float c2 = sin((sp.x * 1.9 - sp.y * 3.6 + r.y * 3.8 - h * 1.50) + t * 0.95);
      float caustic = 0.5 + 0.5 * sin((c1 + c2) * 1.55);

      float slopeGlow = clamp(length(gradH) * 1.05, 0.0, 1.0);
      float wake = clamp(dye * 0.56 + abs(h) * 0.36 + slopeGlow * 0.46, 0.0, 1.0);
      float energy = pow(clamp(caustic, 0.0, 1.0), 1.45) * 0.74 + 0.14 * r.y + wake * 0.54;
      float phase = 0.44 * r.x + 0.32 * caustic + 0.17 * h + 0.16 * dye;

      return vec3(phase, energy, (c1 - c2) + (vel.x - vel.y) * 0.95);
    }

    // 2: Strapwork — Woven Bronze Damascus Oil-Film Ribbons
    vec3 fieldStrapwork(vec2 p, float h, vec2 vel, float dye, vec2 gradH) {
      float t = uTime * 0.27;
      vec2 sp = p * 1.02 + vec2(uScroll * 0.00065, 0.0) - vel * 0.22 + gradH * 0.18;

      float n1 = fbm(sp * 1.35 + vec2(t * 0.20, -t * 0.15) + vel * 0.30);
      float n2 = fbm(sp * 1.35 + vec2(-t * 0.22, t * 0.19) + vec2(3.7, 8.4));
      vec2 adv = sp + vec2(sin(n1 * TAU + t), cos(n2 * TAU - t)) * 0.38 - vel * 0.20;

      float plasma = sin(adv.x * 4.2 + sin(adv.y * 3.4 - t * 1.15) + h * 1.85)
        + cos(adv.y * 4.6 - sin(adv.x * 3.0 + t * 0.95) - h * 1.50)
        + 0.65 * sin((adv.x - adv.y) * 3.5 + t * 1.35);
      float film = 0.5 + 0.5 * sin(plasma * 1.18 + n1 * 3.4);
      float ribbon = 0.5 + 0.5 * cos(plasma * 1.55 - t * 0.9);

      float slopeGlow = clamp(length(gradH) * 1.05, 0.0, 1.0);
      float wake = clamp(dye * 0.56 + abs(h) * 0.36 + slopeGlow * 0.46, 0.0, 1.0);
      float energy = pow(clamp(ribbon * 0.65 + film * 0.35, 0.0, 1.0), 1.5) * 0.74 + wake * 0.54;
      float phase = 0.50 * film + 0.26 * n2 + 0.17 * dye + 0.13 * h;

      return vec3(phase, energy, (n1 - n2) + (vel.x + vel.y) * 0.80);
    }

    // 0: Shippō — Cloisonné Enamel & 4-Fold Crystalline Prism Interference
    vec3 fieldShippo(vec2 p, float h, vec2 vel, float dye, vec2 gradH) {
      float t = uTime * 0.27;
      vec2 sp = p * 1.08 + vec2(uScroll * 0.00065, 0.0) - vel * 0.20 + gradH * 0.20;

      vec2 d0 = vec2(1.0, 0.0);
      vec2 d1 = vec2(0.0, 1.0);
      vec2 d2 = vec2(0.70710678, 0.70710678);
      vec2 d3 = vec2(-0.70710678, 0.70710678);

      float w0 = sin(dot(sp, d0) * 6.0 - t * 1.35 + 0.55 * sin(sp.y * 2.4 + t) + h * 1.55);
      float w1 = sin(dot(sp, d1) * 6.0 + t * 1.15 + 0.55 * cos(sp.x * 2.4 - t) - h * 1.35);
      float w2 = sin(dot(sp, d2) * 5.6 - t * 1.25 + dot(vel, d2) * 1.40);
      float w3 = sin(dot(sp, d3) * 5.6 + t * 1.10 - dot(vel, d3) * 1.35);
      float latticeWave = (w0 + w1 + w2 + w3) * 0.25;

      vec2 prismA = vec2(cos(t * 0.58), sin(t * 0.44) * 0.48) * 0.62;
      vec2 prismB = vec2(-cos(t * 0.42), -sin(t * 0.54) * 0.48) * 0.58;
      float facet = 0.5 + 0.5 * sin(length(p - prismA) * 8.2 - length(p - prismB) * 6.8 + latticeWave * 2.4 - t * 1.4 + h * 1.7);

      float slopeGlow = clamp(length(gradH) * 1.05, 0.0, 1.0);
      float beam = 0.5 + 0.5 * latticeWave;
      float wake = clamp(dye * 0.56 + abs(h) * 0.36 + slopeGlow * 0.46, 0.0, 1.0);
      float energy = pow(clamp(beam * 0.55 + facet * 0.45, 0.0, 1.0), 1.52) * 0.76 + wake * 0.54;
      float phase = 0.36 * latticeWave + 0.40 * facet + 0.17 * dye + 0.14 * h;

      return vec3(phase, energy, (w2 - w3) + dot(gradH, d0 + d1) * 1.15);
    }

    // 3: Contours — Liquid Cartographic Isobars
    vec3 fieldContours(vec2 p, float h, vec2 vel, float dye, vec2 gradH) {
      float t = uTime * 0.24;
      vec2 sp = p * 1.02 + vec2(uScroll * 0.00062, 0.0) - vel * 0.22;

      float ridgeA = fbm(sp * 1.45 + vec2(t * 0.18, -t * 0.14) + vel * 0.25);
      float ridgeB = fbm(sp * 1.85 + ridgeA * 1.6 + vec2(-t * 0.16, t * 0.20) + gradH * 0.45);
      float isobarWave = 0.5 + 0.5 * sin(ridgeB * 10.5 - t * 1.45 + h * 2.1);
      float crest = 0.5 + 0.5 * cos((sp.x * 2.4 - sp.y * 2.9) + ridgeA * 4.2 + t * 0.85);

      float slopeGlow = clamp(length(gradH) * 1.1, 0.0, 1.0);
      float wake = clamp(dye * 0.58 + abs(h) * 0.38 + slopeGlow * 0.48, 0.0, 1.0);
      float energy = pow(clamp(isobarWave * 0.62 + crest * 0.38, 0.0, 1.0), 1.46) * 0.76 + wake * 0.56;
      float phase = 0.46 * ridgeB + 0.28 * isobarWave + 0.16 * dye + 0.15 * h;

      return vec3(phase, energy, (ridgeA - ridgeB) + (vel.x - vel.y) * 0.9);
    }

    vec3 patternField(int id, vec2 p, float h, vec2 vel, float dye, vec2 gradH) {
      if (id == 0) return fieldShippo(p, h, vel, dye, gradH);
      if (id == 1) return fieldSeigaiha(p, h, vel, dye, gradH);
      if (id == 2) return fieldStrapwork(p, h, vel, dye, gradH);
      return fieldContours(p, h, vel, dye, gradH);
    }
`;
const ANYBG_FIELD_VERTEX_SOURCE = `
    attribute vec2 aPos;
    void main() {
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

const ANYBG_FLUID_GLSL = `
    uniform sampler2D uFluidTex;
    const vec2 FLUID_TEXEL = vec2(1.0 / 128.0, 1.0 / 64.0);

    float fluidHeight(vec2 fluidUV) {
      return (texture2D(uFluidTex, fluidUV).r - 0.5) * 2.0;
    }

    vec2 fluidSlope(vec2 fluidUV) {
      vec2 dx = vec2(FLUID_TEXEL.x, 0.0);
      vec2 dy = vec2(0.0, FLUID_TEXEL.y);
      return vec2(
        fluidHeight(fluidUV + dx) - fluidHeight(fluidUV - dx),
        fluidHeight(fluidUV + dy) - fluidHeight(fluidUV - dy)
      );
    }
`;

// Drawn at low resolution. Packs phase, energy, iridescence and the vertical
// spread into 0..1 so the field also works in an 8-bit texture.
const ANYBG_FIELD_FRAGMENT_SOURCE = `
    precision highp float;

    uniform vec2 uFieldSize;
    uniform float uAspect;
    uniform float uTime;
    uniform float uScroll;
    uniform int uEffect;

    const float TAU = 6.28318530718;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
      for (int i = 0; i < 3; i++) {
        v += amp * vnoise(p);
        p = m * p * 2.03 + vec2(17.1, 31.7);
        amp *= 0.5;
      }
      return v;
    }

${ANYBG_FLUID_GLSL}
${ANYBG_EFFECTS_GLSL}

    void main() {
      vec2 uv = gl_FragCoord.xy / uFieldSize;
      vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
      vec2 fluidUV = vec2(uv.x, 1.0 - uv.y);
      vec4 fluid = texture2D(uFluidTex, fluidUV);
      float h = (fluid.r - 0.5) * 2.0;
      vec2 vel = (fluid.gb - 0.5) / 0.35;
      float dye = fluid.a;

      vec3 field = patternField(uEffect, p, h, vel, dye, fluidSlope(fluidUV));

      float yDist = abs(uv.y - 0.5) * 2.0;
      float fluidReach = dye * 0.19 + abs(h) * 0.11 + length(vel) * 0.07 + (fbm(vec2(p.x * 1.15 + uTime * 0.035, uTime * 0.042)) - 0.5) * 0.17;
      float spread = pow(1.0 - smoothstep(0.52 + fluidReach, 1.0, yDist), 1.35);

      gl_FragColor = clamp(
        vec4((field.x + 1.0) / 3.0, field.y, (field.z + 4.0) / 8.0, spread),
        0.0,
        1.0
      );
    }
  `;

const ANYBG_INK_VERTEX_SOURCE = `
    attribute vec2 aPos;
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uHighlight;
    varying vec3 cDeep;
    varying vec3 cMidA;
    varying vec3 cPrimary;
    varying vec3 cSecond;
    varying vec3 cSpecular;

    vec3 hueShift(vec3 col, float angle) {
      const vec3 k = vec3(0.57735026919);
      float cosA = cos(angle);
      float sinA = sin(angle);
      return clamp(
        col * cosA + cross(k, col) * sinA + k * dot(k, col) * (1.0 - cosA),
        0.0,
        1.0
      );
    }

    vec3 boostChroma(vec3 col, float boost) {
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      return clamp(mix(vec3(luma), col, boost), 0.0, 1.0);
    }

    void main() {
      cDeep = boostChroma(hueShift(uAccent, -0.40), 1.15) * 0.42;
      cMidA = boostChroma(hueShift(uAccent, -0.58), 1.32);
      cPrimary = boostChroma(uAccent, 1.25);
      cSecond = boostChroma(uSecondary, 1.32);
      cSpecular = mix(uHighlight, vec3(1.0), 0.35);
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

// Drawn at full resolution: the pattern's lines, colored from the field. The
// pattern textures hold primary, filigree and fill coverage, then how far along
// its stroke each point sits.
const ANYBG_INK_FRAGMENT_SOURCE = `
    precision highp float;

    uniform vec2 uResolution;
    uniform float uDpr;
    uniform float uPhaseDrift;
    uniform float uMix;
    uniform vec2 uOrigin;
    uniform float uReach;
    uniform sampler2D uTexFrom;
    uniform sampler2D uTexTo;
    uniform sampler2D uFieldFrom;
    uniform sampler2D uFieldTo;
    uniform vec2 uTileFrom;
    uniform vec2 uTileTo;
    uniform vec3 uStyleFrom;
    uniform vec3 uStyleTo;
    varying vec3 cDeep;
    varying vec3 cMidA;
    varying vec3 cPrimary;
    varying vec3 cSecond;
    varying vec3 cSpecular;

    const float PI = 3.14159265359;
    const float TRANSITION_SPREAD = 0.42;
    const float PEN_SOFTNESS = 0.05;

${ANYBG_FLUID_GLSL}
    vec3 hueShift(vec3 col, float angle) {
      const vec3 k = vec3(0.57735026919);
      float cosA = cos(angle);
      float sinA = sin(angle);
      return clamp(
        col * cosA + cross(k, col) * sinA + k * dot(k, col) * (1.0 - cosA),
        0.0,
        1.0
      );
    }

    vec3 boostChroma(vec3 col, float boost) {
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      return clamp(mix(vec3(luma), col, boost), 0.0, 1.0);
    }

    vec4 patternTexel(sampler2D tex, vec2 cssPos, vec2 tileSize) {
      return texture2D(tex, cssPos / tileSize);
    }

    // style: filigree strength, fill opacity, refraction in pixels.
    vec3 patternLayers(vec4 texel, vec3 style) {
      return vec3(
        smoothstep(0.05, 0.72, texel.r),
        smoothstep(0.04, 0.68, texel.g) * style.x,
        texel.b * style.y
      );
    }

    vec3 sampleIridescentPalette(
      float phase,
      float iridescence
    ) {
      float s = fract(phase);
      vec3 iridescent;
      if (s < 0.3333) {
        iridescent = mix(cMidA, cPrimary, s * 3.0);
      } else if (s < 0.6667) {
        iridescent = mix(cPrimary, cSecond, (s - 0.3333) * 3.0);
      } else {
        iridescent = mix(cSecond, cMidA, (s - 0.6667) * 3.0);
      }
      return mix(iridescent, hueShift(iridescent, iridescence * 0.34), 0.36);
    }

    // Premultiplied: enamel fill, then filigree, then the primary lines.
    vec4 ink(vec3 layers, vec3 field, vec2 p) {
      float phase = field.x * 3.0 - 1.0 + uPhaseDrift;
      float e = field.y;
      float iridescence = field.z * 8.0 - 4.0;
      // Quiets the pattern behind the word in the middle.
      float centerQuiet = 1.0 - 0.14 * exp(-pow(p.y * 3.4, 2.0) - pow(p.x * 1.4, 2.0));
      float fillCenterQuiet = 1.0 - 0.35 * exp(-pow(p.y * 3.0, 2.0) - pow(p.x * 1.3, 2.0));

      vec3 fillCol = mix(cDeep, sampleIridescentPalette(phase + 0.32, iridescence * 0.75), smoothstep(0.10, 0.85, e) * 0.72);
      float fillA = layers.b * mix(0.35, 1.0, e) * fillCenterQuiet;

      vec3 filCol = mix(cDeep, sampleIridescentPalette(phase + 0.17, iridescence * 0.9), smoothstep(0.05, 0.64, e));
      filCol = mix(filCol, cSpecular, e * e * e * 0.45);
      float filA = layers.g * mix(0.16, 0.78, smoothstep(0.04, 0.86, e)) * centerQuiet;

      vec3 priCol = mix(cDeep, sampleIridescentPalette(phase, iridescence), smoothstep(0.04, 0.60, e));
      priCol = mix(priCol, cSpecular, pow(e, 2.75) * 0.78);
      float priA = layers.r * mix(0.26, 0.98, smoothstep(0.02, 0.84, e)) * centerQuiet;

      vec4 color = vec4(fillCol, 1.0) * fillA;
      color = vec4(filCol, 1.0) * filA + color * (1.0 - filA);
      return vec4(priCol, 1.0) * priA + color * (1.0 - priA);
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uResolution;
      vec2 p = (uv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
      vec2 cssPos = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uDpr;
      vec2 slope = fluidSlope(vec2(uv.x, 1.0 - uv.y));
      vec4 field = texture2D(uFieldFrom, uv);
      vec3 layers;

      if (uMix <= 0.0) {
        layers = patternLayers(patternTexel(uTexFrom, cssPos + slope * uStyleFrom.z, uTileFrom), uStyleFrom);
      } else {
        // Strokes further from the clicked button start later.
        float delay = length(cssPos - uOrigin) / uReach * TRANSITION_SPREAD;
        float local = clamp((uMix - delay) / (1.0 - TRANSITION_SPREAD), 0.0, 1.0);
        float erase = smoothstep(0.0, 0.62, local);
        float draw = smoothstep(0.22, 1.0, local);

        vec4 fromTexel = patternTexel(uTexFrom, cssPos + slope * uStyleFrom.z, uTileFrom);
        vec4 toTexel = patternTexel(uTexTo, cssPos + slope * uStyleTo.z, uTileTo);
        float erasePen = mix(-PEN_SOFTNESS, 1.0 + PEN_SOFTNESS, erase);
        float drawPen = mix(-PEN_SOFTNESS, 1.0 + PEN_SOFTNESS, draw);
        float kept = smoothstep(erasePen - PEN_SOFTNESS, erasePen + PEN_SOFTNESS, fromTexel.a);
        float drawn = 1.0 - smoothstep(drawPen - PEN_SOFTNESS, drawPen + PEN_SOFTNESS, toTexel.a);

        vec3 fromLayers = patternLayers(fromTexel, uStyleFrom) * vec3(kept, kept, 1.0 - erase);
        vec3 toLayers = patternLayers(toTexel, uStyleTo) * vec3(drawn, drawn, draw);
        layers = max(fromLayers, toLayers);

        // The pen's tip is brighter than the line behind it.
        float tip = toLayers.r * exp(-pow((toTexel.a - drawPen) * 7.0, 2.0)) * sin(PI * draw);
        field = mix(field, texture2D(uFieldTo, uv), smoothstep(0.2, 0.8, local));
        field.y = min(1.0, field.y + tip * 0.8);
      }

      gl_FragColor = clamp(ink(layers, field.xyz, p) * field.a, 0.0, 1.0);
    }
  `;
const ANYBG_COLOR_SPACE =
  "drawingBufferColorSpace" in (globalThis.WebGLRenderingContext?.prototype ?? {})
    ? "display-p3"
    : "srgb";

// Returns CSS colors as [0..1] channels in ANYBG_COLOR_SPACE.
function createAnybgColorReader() {
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = 1;
  colorCanvas.height = 1;
  const colorCtx = colorCanvas.getContext("2d", {
    willReadFrequently: true,
    colorSpace: ANYBG_COLOR_SPACE,
  });

  return (property, fallback) => {
    if (!colorCtx) return [0.5, 0.5, 0.5];
    const value =
      getComputedStyle(document.documentElement)
        .getPropertyValue(property)
        .trim() || fallback;
    colorCtx.clearRect(0, 0, 1, 1);
    colorCtx.fillStyle = fallback;
    colorCtx.fillStyle = value;
    colorCtx.fillRect(0, 0, 1, 1);
    const data = colorCtx.getImageData(0, 0, 1, 1, { colorSpace: ANYBG_COLOR_SPACE })
      .data;
    return [data[0] / 255, data[1] / 255, data[2] / 255];
  };
}

function parseAnybgTransformScale(transform) {
  const match = transform?.match(/scale\(\s*([0-9.+-eE]+)/);
  return match ? Number(match[1]) || 1 : 1;
}

const ANYBG_STROKE_STEPS = 28;

// Records how far along its stroke each point sits, as a gray level, so the
// shader can draw the lines in. Each stroke is painted as short dashes that get
// lighter: first wide, to give the line's soft edge a value too, then exact.
function paintAnybgStrokeProgress(context, paths, scale) {
  const strokes = paths.flatMap(({ d, width }) =>
    d.split(/(?=M)/).filter((part) => part.trim()).map((part) => {
      const element = document.createElementNS("http://www.w3.org/2000/svg", "path");
      element.setAttribute("d", part);
      return { path: new Path2D(part), length: element.getTotalLength(), width };
    }),
  );
  context.lineCap = "butt";
  for (const margin of [1.4, 0]) {
    for (const { path, length, width } of strokes) {
      const dash = length / ANYBG_STROKE_STEPS;
      context.lineWidth = (width + margin) / scale;
      // The extra length hides the seam between neighboring dashes.
      context.setLineDash([dash * 1.1, length * 2]);
      for (let step = 0; step < ANYBG_STROKE_STEPS; step++) {
        const level = Math.round(((step + 0.5) / ANYBG_STROKE_STEPS) * 255);
        context.strokeStyle = `rgb(${level} ${level} ${level})`;
        context.lineDashOffset = -step * dash;
        context.stroke(path);
      }
    }
  }
}

function bakeAnybgPatternTexture(stage, gl, key, texSize) {
  const patternEl = stage.querySelector(`#anybg-${key}`);
  const pathEls = patternEl
    ? Array.from(patternEl.querySelectorAll("path")).filter((el) =>
        el.getAttribute("d"),
      )
    : [];
  if (!patternEl || pathEls.length === 0 || typeof Path2D !== "function") {
    return null;
  }

  const rawW = Number(patternEl.getAttribute("width")) || 64;
  const rawH = Number(patternEl.getAttribute("height")) || 64;
  const scale = parseAnybgTransformScale(
    patternEl.getAttribute("patternTransform"),
  );
  const tileSize = [rawW * scale, rawH * scale];
  const [texW, texH] = texSize || [512, 512];

  // Step 1: Oversample each layer onto an exact-aspect offscreen canvas so
  // strokes stay crisp across non-square tiles and anti-aliasing survives mipmaps.
  const targetRes = Math.max(512, texW, texH);
  const aspectScale = Math.min(targetRes, 1536) / Math.max(rawW, rawH);
  const aspectW = Math.max(1, Math.min(1536, Math.round(rawW * aspectScale)));
  const aspectH = Math.max(1, Math.min(1536, Math.round(rawH * aspectScale)));

  const strokeWidthOf = (el, layerName) =>
    Number(el.dataset.bakeWidth) || (layerName === "filigree" ? 0.9 : 1.45);

  const bakeLayer = (paint) => {
    const aspectCanvas = document.createElement("canvas");
    aspectCanvas.width = aspectW;
    aspectCanvas.height = aspectH;
    const potCanvas = document.createElement("canvas");
    potCanvas.width = texW;
    potCanvas.height = texH;
    const aspectCtx = aspectCanvas.getContext("2d", { willReadFrequently: true });
    const potCtx = potCanvas.getContext("2d", { willReadFrequently: true });
    if (!aspectCtx || !potCtx) return null;

    aspectCtx.scale(aspectW / rawW, aspectH / rawH);
    aspectCtx.lineCap = "round";
    aspectCtx.lineJoin = "round";
    paint(aspectCtx);
    potCtx.drawImage(aspectCanvas, 0, 0, texW, texH);
    return potCtx.getImageData(0, 0, texW, texH).data;
  };

  const bakeCoverage = (layerName) => {
    const matching = pathEls.filter(
      (el) => (el.dataset.layer || "primary") === layerName,
    );
    if (matching.length === 0) return null;
    return bakeLayer((context) => {
      for (const el of matching) {
        const path2d = new Path2D(el.getAttribute("d"));
        if (layerName === "fill") {
          context.fill(path2d, el.getAttribute("fill-rule") || "nonzero");
        } else {
          context.lineWidth = strokeWidthOf(el, layerName) / scale;
          context.stroke(path2d);
        }
      }
    });
  };

  const primaryPixels = bakeCoverage("primary");
  const filigreePixels = bakeCoverage("filigree");
  const fillPixels = bakeCoverage("fill");
  if (!primaryPixels && !filigreePixels && !fillPixels) return null;

  const strokeProgress = bakeLayer((context) => {
    const paths = ["filigree", "primary"].flatMap((layerName) =>
      pathEls
        .filter((el) => (el.dataset.layer || "primary") === layerName)
        .map((el) => ({ d: el.getAttribute("d"), width: strokeWidthOf(el, layerName) })),
    );
    paintAnybgStrokeProgress(context, paths, scale);
  });

  const count = texW * texH;
  const packed = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const idx = i * 4;
    packed[idx] = primaryPixels ? primaryPixels[idx + 3] : 0;
    packed[idx + 1] = filigreePixels ? filigreePixels[idx + 3] : 0;
    packed[idx + 2] = fillPixels ? fillPixels[idx + 3] : 0;
    packed[idx + 3] = strokeProgress ? strokeProgress[idx] : 0;
  }

  const texture = gl.createTexture();
  if (!texture) return null;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    texW,
    texH,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    packed,
  );
  gl.generateMipmap(gl.TEXTURE_2D);

  return { texture, tileSize };
}

function compileAnybgShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createAnybgProgram(gl, vsSource, fsSource) {
  const vs = compileAnybgShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileAnybgShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function createAnybgFluidTexture(gl, simW, simH, bytes) {
  const texture = gl.createTexture();
  if (!texture) return null;
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    simW,
    simH,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    bytes,
  );
  return texture;
}

function readAnybgUniforms(gl, program) {
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return uniforms;
}

// Half-float targets keep the stretched colors free of banding. 8-bit works
// where they are missing.
function createAnybgFieldTarget(gl) {
  const halfFloat = gl.getExtension("OES_texture_half_float");
  const canUseHalfFloat =
    halfFloat &&
    gl.getExtension("OES_texture_half_float_linear") &&
    gl.getExtension("EXT_color_buffer_half_float");
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) return null;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

  let type = canUseHalfFloat ? halfFloat.HALF_FLOAT_OES : gl.UNSIGNED_BYTE;
  const resize = (width, height) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, type, null);
  };
  resize(1, 1);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    type = gl.UNSIGNED_BYTE;
    resize(1, 1);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { texture, framebuffer, resize };
}
function initAnybgShader() {
  const stage = document.querySelector("[data-anybg-stage]");
  const canvas = stage?.querySelector("[data-anybg-shader]");
  const rail = stage?.querySelector('[data-demo="anybg"]');
  if (!stage || !canvas) return;

  const patternOrder = [
    "shippo",
    "seigaiha",
    "strapwork",
    "contours",
  ];
  const patternTexSizes = {
    shippo: [512, 512],
    seigaiha: [512, 256],
    strapwork: [512, 512],
    contours: [1024, 1024],
  };

  // Filigree strength, fill opacity, and how far the fluid bends the lines.
  const patternStyles = {
    shippo: [0.88, 0.12, 0],
    seigaiha: [0, 0, 0],
    strapwork: [0.82, 0, 0],
    contours: [0.8, 0.08, 5.5],
  };
  const FIELD_CSS_PX = 4;

  const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  let fluid;
  let readCssColor;

  let gl = null;
  let fieldProgram = null;
  let fieldUniforms = null;
  let inkProgram = null;
  let inkUniforms = null;
  let fieldTargets = [];
  let fieldWidth = 1;
  let fieldHeight = 1;
  let patterns = [];
  let fluidTexture = null;
  let warmedUp = false;
  let failed = false;
  let isActive = false;
  let rafId = 0;
  let lastFrameTime = 0;
  let elapsedTime = prefersReducedMotion ? 4.2 : 0;

  let currentIndex = Math.max(
    0,
    patternOrder.indexOf(
      stage.parentElement
        ?.querySelector('[data-anybg-picker] [aria-checked="true"]')
        ?.getAttribute("data-anybg-pattern") || "shippo",
    ),
  );
  let targetIndex = currentIndex;
  let queuedIndex = null;
  let transitionProgress = 0;
  let transitionOrigin = [0, 0];
  const TRANSITION_SECONDS = 1.1;
  const QUEUED_TRANSITION_SPEED = 3;

  let scrollPhase = 0;
  let scrollTarget = 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  let pointerTargetX = 0.5;
  let pointerTargetY = 0.5;
  let pointerStrength = 0;
  let pointerStrengthTarget = 0;

  let hasSmoothPtr = false;
  let prevSmoothPtrX = 0.5;
  let prevSmoothPtrY = 0.5;
  let pendingRailDelta = 0;
  let pendingBodyDelta = 0;

  let prevRailScrollLeft = rail ? rail.scrollLeft : 0;
  let railScrollArmed = false;
  let prevBodyScrollTop = document.body ? document.body.scrollTop : 0;

  let accent, secondary, highlight;
  let accentTarget, secondaryTarget, highlightTarget;

  const updateSurfaceColors = () => {
    readCssColor ??= createAnybgColorReader();
    accentTarget = readCssColor("--demo-accent-text", "#ff7761");
    secondaryTarget = readCssColor("--demo-warning-text", "#fde68a");
    highlightTarget = readCssColor("--demo-accent-text-strong", "#ffd3ca");
    if (!warmedUp || prefersReducedMotion) {
      accent = accentTarget.slice();
      secondary = secondaryTarget.slice();
      highlight = highlightTarget.slice();
    }
  };

  let canvasWidth = 0;
  let canvasHeight = 0;
  let canvasDpr = 1;

  const updateCanvasSize = () => {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (
      width !== canvasWidth ||
      height !== canvasHeight ||
      dpr !== canvasDpr
    ) {
      canvasWidth = width;
      canvasHeight = height;
      canvasDpr = dpr;
      canvas.width = width;
      canvas.height = height;
      fieldWidth = Math.max(1, Math.round(rect.width / FIELD_CSS_PX));
      fieldHeight = Math.max(1, Math.round(rect.height / FIELD_CSS_PX));
      for (const target of fieldTargets) target.resize(fieldWidth, fieldHeight);
    }
  };

  const uploadFluidTexture = () => {
    if (!gl || !fluidTexture || gl.isContextLost()) return;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, fluidTexture);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      fluid.simW,
      fluid.simH,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      fluid.bytes,
    );
  };

  const bindTexture = (unit, texture, location) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(location, unit);
  };

  const drawField = (target, patternIndex) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.uniform1i(fieldUniforms.uEffect, patternIndex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const drawFrame = () => {
    const from = patterns[currentIndex];
    const to = patterns[targetIndex];
    if (!gl || !from || !to || gl.isContextLost()) return false;
    const isTransitioning = currentIndex !== targetIndex;

    updateCanvasSize();

    gl.useProgram(fieldProgram);
    gl.viewport(0, 0, fieldWidth, fieldHeight);
    bindTexture(2, fluidTexture, fieldUniforms.uFluidTex);
    gl.uniform2f(fieldUniforms.uFieldSize, fieldWidth, fieldHeight);
    gl.uniform1f(fieldUniforms.uAspect, canvasWidth / canvasHeight);
    gl.uniform1f(fieldUniforms.uTime, elapsedTime);
    gl.uniform1f(fieldUniforms.uScroll, scrollPhase);
    drawField(fieldTargets[0], currentIndex);
    if (isTransitioning) drawField(fieldTargets[1], targetIndex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(inkProgram);
    gl.viewport(0, 0, canvasWidth, canvasHeight);
    bindTexture(0, from.texture, inkUniforms.uTexFrom);
    bindTexture(1, to.texture, inkUniforms.uTexTo);
    bindTexture(2, fluidTexture, inkUniforms.uFluidTex);
    bindTexture(3, fieldTargets[0].texture, inkUniforms.uFieldFrom);
    bindTexture(4, fieldTargets[1].texture, inkUniforms.uFieldTo);
    gl.uniform2fv(inkUniforms.uTileFrom, from.tileSize);
    gl.uniform2fv(inkUniforms.uTileTo, to.tileSize);
    gl.uniform3fv(inkUniforms.uStyleFrom, patternStyles[patternOrder[currentIndex]]);
    gl.uniform3fv(inkUniforms.uStyleTo, patternStyles[patternOrder[targetIndex]]);
    gl.uniform2f(inkUniforms.uResolution, canvasWidth, canvasHeight);
    gl.uniform1f(inkUniforms.uDpr, canvasDpr);
    gl.uniform1f(inkUniforms.uPhaseDrift, elapsedTime * 0.027);
    gl.uniform3fv(inkUniforms.uAccent, accent);
    gl.uniform3fv(inkUniforms.uSecondary, secondary);
    gl.uniform3fv(inkUniforms.uHighlight, highlight);
    gl.uniform1f(inkUniforms.uMix, isTransitioning ? transitionProgress : 0);
    const [originX, originY] = transitionOrigin;
    const reachX = Math.max(originX, canvasWidth / canvasDpr - originX);
    const reachY = Math.max(originY, canvasHeight / canvasDpr - originY);
    gl.uniform2f(inkUniforms.uOrigin, originX, originY);
    gl.uniform1f(inkUniforms.uReach, Math.hypot(reachX, reachY));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };

  const ensurePattern = (index) => {
    if (!patterns[index]) {
      const key = patternOrder[index];
      patterns[index] = bakeAnybgPatternTexture(stage, gl, key, patternTexSizes[key]);
    }
    return Boolean(patterns[index]);
  };

  // Baking a pattern blocks for a few frames, so the ones not on screen wait
  // for idle time.
  const bakeRemainingPatterns = () => {
    const index = patternOrder.findIndex((_, candidate) => !patterns[candidate]);
    if (index === -1 || !gl || gl.isContextLost() || !ensurePattern(index)) return;
    runWhenIdle(bakeRemainingPatterns);
  };

  function* prepareShader() {
    if (failed) return false;
    try {
      const contextOptions = {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: "low-power",
      };
      gl =
        canvas.getContext("webgl", contextOptions) ||
        canvas.getContext("experimental-webgl", contextOptions);
      if (!gl) {
        failed = true;
        return false;
      }

      if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = ANYBG_COLOR_SPACE;

      fieldProgram = createAnybgProgram(
        gl,
        ANYBG_FIELD_VERTEX_SOURCE,
        ANYBG_FIELD_FRAGMENT_SOURCE,
      );
      inkProgram = createAnybgProgram(
        gl,
        ANYBG_INK_VERTEX_SOURCE,
        ANYBG_INK_FRAGMENT_SOURCE,
      );
      fieldTargets = [createAnybgFieldTarget(gl), createAnybgFieldTarget(gl)];
      if (!fieldProgram || !inkProgram || !fieldTargets.every(Boolean)) {
        failed = true;
        return false;
      }
      fieldUniforms = readAnybgUniforms(gl, fieldProgram);
      inkUniforms = readAnybgUniforms(gl, inkProgram);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      canvasWidth = 0;
      patterns = [];
      yield;

      if (!ensurePattern(currentIndex)) {
        failed = true;
        return false;
      }
      yield;

      updateSurfaceColors();
      fluid ??= createAnybgFluidSolver(128, 64);
      for (let s = 0; s < 45; s++) {
        fluid.step(1 / 60);
      }
      fluidTexture = createAnybgFluidTexture(
        gl,
        fluid.simW,
        fluid.simH,
        fluid.bytes,
      );
      if (!fluidTexture) {
        failed = true;
        return false;
      }

      return true;
    } catch {
      failed = true;
      return false;
    }
  }

  const runWhenIdle = (callback) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => callback(), { timeout: 1200 });
    } else {
      window.setTimeout(callback, 450);
    }
  };

  const startTransition = (index) => {
    queuedIndex = null;
    if (index === currentIndex || !ensurePattern(index)) return;
    const swatch = stage.parentElement?.querySelector(
      `[data-anybg-picker] [data-anybg-pattern="${patternOrder[index]}"]`,
    );
    const stageRect = stage.getBoundingClientRect();
    const originRect = (swatch ?? stage).getBoundingClientRect();
    transitionOrigin = [
      originRect.left + originRect.width / 2 - stageRect.left,
      originRect.top + originRect.height / 2 - stageRect.top,
    ];
    targetIndex = index;
    transitionProgress = 0;
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTime = 0;
  };

  const tick = (now) => {
    rafId = 0;
    if (!isActive || prefersReducedMotion || failed) return;

    if (!lastFrameTime) lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    elapsedTime += dt / 3.6;

    const ptrDamp = 1 - Math.exp(-6.2 * dt);
    const scrollDamp = 1 - Math.exp(-5.0 * dt);
    scrollPhase += (scrollTarget - scrollPhase) * scrollDamp;
    pointerX += (pointerTargetX - pointerX) * ptrDamp;
    pointerY += (pointerTargetY - pointerY) * ptrDamp;
    pointerStrength += (pointerStrengthTarget - pointerStrength) * ptrDamp;

    const colorDamp = 1 - Math.exp(-10 * dt);
    for (let i = 0; i < 3; i++) {
      accent[i] += (accentTarget[i] - accent[i]) * colorDamp;
      secondary[i] += (secondaryTarget[i] - secondary[i]) * colorDamp;
      highlight[i] += (highlightTarget[i] - highlight[i]) * colorDamp;
    }

    if (currentIndex !== targetIndex) {
      const speed = queuedIndex === null ? 1 : QUEUED_TRANSITION_SPEED;
      transitionProgress += (dt / TRANSITION_SECONDS) * speed;
      if (transitionProgress >= 1) {
        currentIndex = targetIndex;
        transitionProgress = 0;
        if (queuedIndex !== null) startTransition(queuedIndex);
      }
    }

    if (pointerStrength > 0.04) {
      if (!hasSmoothPtr) {
        prevSmoothPtrX = pointerX;
        prevSmoothPtrY = pointerY;
        hasSmoothPtr = true;
        fluid.splat(pointerX, 1 - pointerY, 0, 0, 0.13, 0.14, 9.5);
      } else {
        const dx = pointerX - prevSmoothPtrX;
        const dy = prevSmoothPtrY - pointerY;
        const speed = Math.hypot(dx, dy);
        if (speed > 0.0004) {
          const gridDist = Math.hypot(dx * fluid.simW, dy * fluid.simH);
          const steps = clampNum(Math.ceil(gridDist / 3), 1, 4);
          const baseVx = clampNum(dx * 16, -1.0, 1.0);
          const baseVy = clampNum(dy * 11, -1.0, 1.0);
          const waveImp = clampNum(speed * 4.5, 0.04, 0.24);
          const dyeAmt = clampNum(speed * 5.0, 0.05, 0.28);
          const prevNy = 1 - prevSmoothPtrY;

          for (let s = 1; s <= steps; s++) {
            const frac = s / steps;
            fluid.splat(
              prevSmoothPtrX + dx * frac,
              prevNy + dy * frac,
              baseVx / steps,
              baseVy / steps,
              waveImp / steps,
              dyeAmt / steps,
              9.0,
            );
          }
          prevSmoothPtrX = pointerX;
          prevSmoothPtrY = pointerY;
        }
      }
    } else {
      hasSmoothPtr = false;
    }

    const impulseDrain = 1 - Math.exp(-6.0 * dt);
    if (Math.abs(pendingRailDelta) > 0.25) {
      const stepDelta = pendingRailDelta * impulseDrain;
      pendingRailDelta -= stepDelta;
      const dir = -Math.sign(stepDelta);
      const mag = clampNum(Math.abs(stepDelta) / 85, 0.04, 0.85);
      for (const nx of [0.24, 0.5, 0.76]) {
        fluid.splat(
          nx,
          0.5,
          dir * mag * 0.36,
          0,
          0.11 * mag,
          0.14 * mag,
          10.5,
        );
      }
      const enterX = stepDelta > 0 ? 0.82 : 0.18;
      for (const ny of [0.3, 0.7]) {
        fluid.splat(
          enterX,
          ny,
          dir * mag * 0.46,
          (ny < 0.5 ? -1 : 1) * 0.12 * mag,
          0.2 * mag,
          0.2 * mag,
          11,
        );
      }
    } else {
      pendingRailDelta = 0;
    }

    if (Math.abs(pendingBodyDelta) > 0.25) {
      const stepDelta = pendingBodyDelta * impulseDrain;
      pendingBodyDelta -= stepDelta;
      const vyDir = -Math.sign(stepDelta);
      const mag = clampNum(Math.abs(stepDelta) / 130, 0.04, 0.7);
      for (const nx of [0.32, 0.68]) {
        fluid.splat(
          nx,
          0.5,
          0,
          vyDir * mag * 0.28,
          0.13 * mag,
          0.14 * mag,
          11,
        );
      }
    } else {
      pendingBodyDelta = 0;
    }

    fluid.step(dt);
    uploadFluidTexture();
    drawFrame();
    rafId = requestAnimationFrame(tick);
  };

  const ensureLoop = () => {
    if (prefersReducedMotion || !warmedUp || !isActive || failed || rafId) {
      return;
    }
    lastFrameTime = 0;
    rafId = requestAnimationFrame(tick);
  };

  let preparation;
  const warmUp = ({ background = false } = {}) => {
    if (warmedUp || failed || gl?.isContextLost()) return;
    preparation ??= prepareShader();
    let step = preparation.next();
    while (!background && !step.done) step = preparation.next();
    if (!step.done) {
      queueWarmUp();
      return;
    }
    preparation = null;
    if (!step.value) {
      delete stage.dataset.anybgShaderState;
      return;
    }
    warmedUp = true;
    if (drawFrame()) {
      stage.dataset.anybgShaderState = "ready";
    }
    ensureLoop();
    runWhenIdle(bakeRemainingPatterns);
  };

  const queueWarmUp = () => {
    const advance = () => warmUp({ background: true });
    if (typeof requestIdleCallback === "function") runWhenIdle(advance);
    else requestAnimationFrame(advance);
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopLoop();
    preparation = null;
    warmedUp = false;
    delete stage.dataset.anybgShaderState;
  });

  canvas.addEventListener("webglcontextrestored", () => {
    failed = false;
    warmUp();
  });

  if (typeof IntersectionObserver === "function") {
    const scrollRoot =
      document.body && getComputedStyle(document.body).overflowY !== "visible"
        ? document.body
        : null;
    const prewarmObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          prewarmObserver.disconnect();
          queueWarmUp();
        }
      },
      { root: scrollRoot, rootMargin: "900px 0px" },
    );
    prewarmObserver.observe(stage);
  }

  observeGraphicActivity(stage, (active) => {
    isActive = active;
    if (active) {
      warmUp();
      ensureLoop();
    } else {
      stopLoop();
    }
  });

  if (typeof ResizeObserver === "function") {
    const resizeObserver = new ResizeObserver(() => {
      if (warmedUp && prefersReducedMotion) {
        drawFrame();
      }
    });
    resizeObserver.observe(stage);
  }

  if (rail) {
    // Allow initial centering rAF to settle without injecting a startup gust
    window.requestAnimationFrame(() => {
      prevRailScrollLeft = rail.scrollLeft;
      railScrollArmed = true;
    });
    rail.addEventListener(
      "scroll",
      () => {
        const nextLeft = rail.scrollLeft;
        scrollTarget = nextLeft * 0.15;
        if (railScrollArmed && !prefersReducedMotion) {
          const delta = nextLeft - prevRailScrollLeft;
          if (Math.abs(delta) > 0.5) {
            pendingRailDelta = clampNum(pendingRailDelta + delta, -480, 480);
          }
        }
        prevRailScrollLeft = nextLeft;
        if (prefersReducedMotion && warmedUp) {
          scrollPhase = scrollTarget;
          drawFrame();
        }
      },
      { passive: true },
    );
  }

  if (document.body) {
    document.body.addEventListener(
      "scroll",
      () => {
        const nextTop = document.body.scrollTop;
        const delta = nextTop - prevBodyScrollTop;
        prevBodyScrollTop = nextTop;
        if (!isActive || prefersReducedMotion || Math.abs(delta) < 0.5) return;
        pendingBodyDelta = clampNum(pendingBodyDelta + delta, -480, 480);
      },
      { passive: true },
    );
  }

  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = clampNum((event.clientX - rect.left) / rect.width, 0, 1);
    const ny = clampNum((event.clientY - rect.top) / rect.height, 0, 1);
    pointerTargetX = nx;
    pointerTargetY = 1 - ny;
    pointerStrengthTarget = 1;
  });

  stage.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    pointerStrengthTarget = 0;
  });

  motionAnimations.setAnybgPattern = (key) => {
    const nextIndex = patternOrder.indexOf(key);
    if (nextIndex === -1) return;
    warmUp();
    if (prefersReducedMotion || !warmedUp) {
      if (warmedUp && !ensurePattern(nextIndex)) return;
      currentIndex = nextIndex;
      targetIndex = nextIndex;
      if (warmedUp) drawFrame();
      return;
    }
    const isTransitioning = currentIndex !== targetIndex;
    if (isTransitioning) queuedIndex = nextIndex === targetIndex ? null : nextIndex;
    else startTransition(nextIndex);
    // Gentle sweeping wave pulse on pattern switch
    fluid.splat(0.3, 0.5, 0.32, -0.1, 0.2, 0.22, 10.5);
    fluid.splat(0.7, 0.5, 0.32, 0.1, 0.2, 0.22, 10.5);
    ensureLoop();
  };

  motionAnimations.syncAnybgSurface = () => {
    if (!warmedUp) return;
    updateSurfaceColors();
    if (prefersReducedMotion) drawFrame();
  };
}

initAnybgShader();
const SWELL_FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 resolution;
uniform vec3 accent;
uniform float progress, narrow, extent;
uniform float spacing, bend, wavelength, compression, tilt, xOffset, yOffset;
uniform float brightness, rim, rimWidth, softness, glow, tint, focus, quiet;
uniform float rate, sweep, lightRate, phase;

float gaussian(float value) {
  return exp(-value * value);
}

float grain(vec2 pixel) {
  return fract(52.982 * fract(dot(pixel, vec2(.06711056, .00583715)))) - .5;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / resolution.x, 1. - gl_FragCoord.y / resolution.y);
  float start = min(.96, quiet + .18 * narrow);
  float contrast = .17 + .8 * smoothstep(start, 1., uv.x);
  float vertical = .318 + (uv.y - yOffset - .318) / wavelength;
  float axis = .762 - .089 * bend * cos(8.28 * (vertical - .318))
    + xOffset + (uv.y - .5) * tilt * resolution.y / resolution.x;
  float pitch = (.077 - .027 * compression * cos(6.8 * (vertical - .33)))
    * mix(1., 1.66, narrow) * spacing;
  float position = (uv.x - axis) / pitch;
  float arc = (vertical - .225) * 6.15 + .20 * position;
  float travel = progress * rate + phase;
  float displacement = .5 * extent * (sin(arc + travel) - sin(arc));
  float fold = position + displacement / pitch;

  float lit = progress * lightRate + phase;
  float crest = 1.45 + 1.35 * sin(lit * .82) * sweep;
  float edgeLight = gaussian((uv.x - focus) / .38);
  float shine = .5 + .5 * cos(9.7 * (vertical - .325) + .115 * fold + lit * 1.3 * sweep);
  float light = mix(.18, 1., shine) * (.48 + .52 * edgeLight);
  float u = fract(fold);
  float pixel = max(fwidth(fold), .001);
  float lip = 1. - smoothstep(.06 * pixel * rimWidth, 1.09 * pixel * rimWidth, min(u, 1. - u));
  float side = u / softness;
  float face = exp(-4.6 * side) * .094 + exp(-18. * side) * .066 + exp(-98. * side) * .095;
  float seam = exp(-15. * (1. - u) / softness) * .025;
  float glint = gaussian((fold - crest) * .32);
  float key = .028 + light * (.26 + .74 * glint);
  float alpha = .008 + .044 * light + .054 * glint + (face + seam) * key + lip * (.043 + .255 * key) * rim;
  float colorWeight = glint * (.12 + .16 * gaussian((u - .03) / .082) + .21 * exp(-u * 3.)) * .65 * tint;
  vec4 glass = vec4(mix(vec3(1.), accent, colorWeight) * alpha, alpha);
  float haze = .065 * glow * edgeLight * gaussian(sin((vertical - .34) * 3.14159 + lit * .34 * sweep) / .98);
  glass += vec4(mix(vec3(1.), accent, .25 * tint) * haze, haze) * (1. - glass.a);
  glass *= contrast * (.88 - .10 * narrow) * brightness;
  gl_FragColor = clamp(glass + vec4(grain(gl_FragCoord.xy) * brightness / 255.), 0., 1.);
}
`;

function initSwellBackground(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
    premultipliedAlpha: true,
  });
  if (!gl) return false;

  const root = document.documentElement;
  const readColor = createAnybgColorReader();
  const degrees = Math.PI / 180;
  const preset = {
    spacing: 1.5,
    bend: 0.6,
    wavelength: 1.21,
    compression: 1.8,
    tilt: Math.tan(-30 * degrees),
    xOffset: -0.23,
    yOffset: 0.015,
    brightness: 0.84,
    rim: 0.72,
    rimWidth: 1.6,
    softness: 1.13,
    glow: 0.55,
    tint: 1.59,
    focus: 0.376,
    quiet: 0.52,
    rate: 35 * degrees,
    sweep: 1.08,
    lightRate: 29 * degrees,
    phase: -135 * degrees,
  };
  let uniforms;
  let frame = 0;
  let sizeDirty = true;

  function draw() {
    frame = 0;
    if (!uniforms || gl.isContextLost() || document.hidden) return;
    if (sizeDirty) {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(3500000 / (width * height)));
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uniforms.resolution, w, h);
      gl.uniform1f(uniforms.narrow, Math.min(1, Math.max(0, (950 - width) / 500)));
      gl.uniform1f(uniforms.extent, 39 * Math.min(1 / width, 0.03 / 34));
      const page = document.body;
      const end = Math.max(1, page.scrollHeight - page.clientHeight);
      gl.uniform1f(uniforms.progress, end / Math.max(630, page.clientHeight));
      sizeDirty = false;
    }
    gl.uniform3fv(uniforms.accent, readColor("--demo-accent-text", "#ff7761"));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function queueDraw() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function resize() {
    sizeDirty = true;
    queueDraw();
  }

  function initialize() {
    if (!gl.getExtension("OES_standard_derivatives")) return false;
    if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = ANYBG_COLOR_SPACE;
    const vertex = "attribute vec2 aPos; void main(){ gl_Position=vec4(aPos,0.,1.); }";
    const program = createAnybgProgram(gl, vertex, SWELL_FRAGMENT);
    const buffer = gl.createBuffer();
    if (!program || !buffer) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    uniforms = readAnybgUniforms(gl, program);
    for (const [name, value] of Object.entries(preset)) gl.uniform1f(uniforms[name], value);
    root.dataset.waveField = "swell";
    resize();
    return true;
  }

  if (!initialize()) return false;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    uniforms = null;
    delete root.dataset.waveField;
  });
  canvas.addEventListener("webglcontextrestored", initialize);
  motionAnimations.syncSwellSurface = queueDraw;
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", queueDraw);
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(resize).observe(document.querySelector("main"));
  }
  return true;
}

function initPageBackground() {
  const canvas = document.querySelector("[data-demo-wave-field] [data-demo-swell]");
  if (canvas && initSwellBackground(canvas)) return;
  if (!prefersReducedMotion) initWaveBackground();
}

initPageBackground();
