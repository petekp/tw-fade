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
  const scroller = document.body;
  if (!field || !pattern || !path || !scroller) return;

  // The OG card renders this wave statically and overrides the scroll-morph
  // geometry via window.__demoWaveParams (set before this script runs); the
  // live page leaves it unset and uses these defaults.
  const params = {
    amplitudeTop: 60,
    amplitudeBottom: 28,
    wavelengthTop: 543,
    wavelengthBottom: 402,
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
  const currentScrollProgress = () => {
    const max = scroller.scrollHeight - scroller.clientHeight;
    return max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 0;
  };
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

  // Field pixel size only changes on resize, so cache it (avoids a layout
  // read every scroll frame).
  let fieldWidth = 0;
  let fieldHeight = 0;
  const measureField = () => {
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    fieldWidth = Math.round(rect.width);
    fieldHeight = Math.round(rect.height);
  };

  let lastKey = "";
  let lastStripsKey = "";
  const render = () => {
    const progress = currentScrollProgress();
    const amplitude = lerp(
      params.amplitudeTop,
      params.amplitudeBottom,
      progress,
    );
    const wavelength = Math.round(
      lerp(params.wavelengthTop, params.wavelengthBottom, progress),
    );
    const wave = buildWave(amplitude, wavelength);
    const key = `${wave.tileWidth}:${wave.tileHeight}:${wave.d}`;
    if (key !== lastKey) {
      pattern.setAttribute("width", String(wave.tileWidth));
      pattern.setAttribute("height", String(wave.tileHeight));
      path.setAttribute("d", wave.d);
      lastKey = key;
    }

    if (strips) {
      const stripsKey = `${fieldWidth}:${fieldHeight}:${round(amplitude)}:${wavelength}`;
      if (stripsKey !== lastStripsKey) {
        buildStrips(amplitude, wavelength, fieldWidth, fieldHeight);
        lastStripsKey = stripsKey;
      }
    }
  };

  let pending = false;
  const queueRender = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      render();
    });
  };

  // Reveal the SVG field first so it has a layout box; measuring before the
  // display flip would read 0×0 and emit no strips until the first scroll.
  document.documentElement.dataset.waveField = "svg";
  measureField();
  render();
  scroller.addEventListener("scroll", queueRender, {
    passive: true,
  });
  if (typeof ResizeObserver === "function" && svg) {
    const observer = new ResizeObserver(() => {
      measureField();
      queueRender();
    });
    observer.observe(svg);
  } else {
    window.addEventListener(
      "resize",
      () => {
        measureField();
        queueRender();
      },
      { passive: true },
    );
  }
}

if (!prefersReducedMotion) {
  initCopySweep();
  initWaveBackground();
}
