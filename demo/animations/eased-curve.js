function initEasedCurveGraphic() {
  const curve = document.querySelector(".eased-curve-active");
  if (!curve) return;

  // Samples used to discretise the path. 220 is plenty for a smooth
  // velocity profile while keeping each rebuild cheap during drift.
  const sampleCount = 220;
  const config = {
    lapDuration: 3200,
    downhillBoost: 0.9,
    uphillDrag: 0.6,
    minSpeed: 0.35,
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const springStep = (value) => {
    const t = clamp(value, 0, 1);
    const tension = 7;
    const response = 1 - Math.exp(-tension * t) * (1 + tension * t);
    const responseMax = 1 - Math.exp(-tension) * (1 + tension);
    return response / responseMax;
  };
  const smoothValues = (values, passes = 3) => {
    let next = values;
    for (let pass = 0; pass < passes; pass += 1) {
      next = next.map((value, index) => {
        const previous = next[index - 1] ?? value;
        const following = next[index + 1] ?? value;
        return (previous + value * 2 + following) / 4;
      });
    }
    return next;
  };

  // Discretise the path into a phase->distance lookup so the dash advances
  // linearly in normalised phase and couples velocity to local slope without
  // per-frame velocity accumulation drift.
  const measureCurveGeometry = () => {
    const length = curve.getTotalLength();
    if (!length) return null;
    const dashLength = Math.min(76, length * 0.2);

    const points = new Array(sampleCount + 1);
    for (let index = 0; index <= sampleCount; index += 1) {
      points[index] = curve.getPointAtLength((length * index) / sampleCount);
    }

    // Signed-slope model: SVG y grows downward, so slope = dy / chordLength > 0
    // is downhill and < 0 is uphill. Keying on slope rather than absolute y
    // makes every climb slow down and every descent speed up.
    const slopes = points.map((_, index) => {
      const previous = points[Math.max(0, index - 1)];
      const following = points[Math.min(sampleCount, index + 1)];
      const dx = following.x - previous.x;
      const dy = following.y - previous.y;
      const chord = Math.hypot(dx, dy) || 1;
      return dy / chord;
    });

    const speeds = smoothValues(
      slopes.map((slope) => {
        const gain = slope >= 0 ? config.downhillBoost : config.uphillDrag;
        return Math.max(config.minSpeed, 1 + gain * slope);
      }),
    );

    const sliceLength = length / sampleCount;
    const cumulativeTime = new Array(sampleCount + 1);
    cumulativeTime[0] = 0;
    for (let index = 1; index <= sampleCount; index += 1) {
      const averageSpeed = (speeds[index - 1] + speeds[index]) / 2;
      cumulativeTime[index] =
        cumulativeTime[index - 1] + sliceLength / averageSpeed;
    }

    const gapLength = Math.max(0, length - dashLength);
    curve.style.strokeDasharray = `${dashLength.toFixed(3)} ${gapLength.toFixed(3)}`;

    return {
      length,
      cumulativeTime,
      totalTime: cumulativeTime[sampleCount] || 1,
    };
  };

  const distanceAtPhase = (geometry, phase) => {
    const table = geometry.cumulativeTime;
    const targetTime = phase * geometry.totalTime;
    let low = 0;
    let high = sampleCount;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (table[mid] < targetTime) low = mid + 1;
      else high = mid;
    }
    const index = Math.max(1, low);
    const previousTime = table[index - 1];
    const span = table[index] - previousTime || 1;
    const fraction = clamp((targetTime - previousTime) / span, 0, 1);
    return (index - 1 + fraction) * (geometry.length / sampleCount);
  };

  let curveGeometry = measureCurveGeometry();
  let curveGeometryDirty = false;
  let lastCurveMeasure = 0;
  let lastCurveFrame = 0;
  let lastDriftFrame = 0;
  let dashFrame = 0;
  let isActive = false;
  let resumeDrift = null;
  let phase = 0;

  const markCurveGeometryDirty = () => {
    curveGeometryDirty = true;
  };
  const animateCurveDash = (now) => {
    dashFrame = 0;
    if (!isActive) return;
    if (!lastCurveFrame) lastCurveFrame = now;
    const dt = Math.min(40, Math.max(0, now - lastCurveFrame));
    lastCurveFrame = now;

    if (curveGeometryDirty && now - lastCurveMeasure > 90) {
      const fresh = measureCurveGeometry();
      if (fresh) curveGeometry = fresh;
      curveGeometryDirty = false;
      lastCurveMeasure = now;
    }

    if (curveGeometry) {
      phase = (phase + dt / config.lapDuration) % 1;
      const distance = distanceAtPhase(curveGeometry, phase);
      curve.style.strokeDashoffset = `${(-distance).toFixed(3)}px`;
    }

    dashFrame = requestAnimationFrame(animateCurveDash);
  };
  const waitUntilActive = () => {
    if (isActive) return Promise.resolve();
    return new Promise((resolve) => {
      resumeDrift = resolve;
    });
  };

  const handleLine = document.querySelector(".eased-handle-line");
  curve.style.strokeDashoffset = "0px";
  observeGraphicActivity(curve.closest("svg") ?? curve, (active) => {
    isActive = active;
    if (handleLine) handleLine.style.animationPlayState = active ? "" : "paused";
    lastDriftFrame = 0;
    if (active) {
      lastCurveFrame = 0;
      if (!dashFrame) dashFrame = requestAnimationFrame(animateCurveDash);
      if (resumeDrift) {
        const resolve = resumeDrift;
        resumeDrift = null;
        resolve();
      }
    } else if (dashFrame) {
      cancelAnimationFrame(dashFrame);
      dashFrame = 0;
    }
  });

  mountEasedCurveTuner(curve, config, markCurveGeometryDirty);

  const curves = Array.from(
    document.querySelectorAll(".eased-curve-base, .eased-curve-active"),
  );
  const handlePoints = Array.from(
    document.querySelectorAll(".eased-handle-point"),
  ).sort(
    (a, b) => Number(a.dataset.easedHandle) - Number(b.dataset.easedHandle),
  );
  if (!handleLine || curves.length < 2 || handlePoints.length !== 4) return;

  const anchors = [
    { x: 34, y: 174 },
    { x: 156, y: 116 },
    { x: 288, y: 70 },
  ];
  const variants = [
    [
      { x: 72, y: 44 },
      { x: 118, y: 44 },
      { x: 200, y: 188 },
      { x: 244, y: 188 },
    ],
    [
      { x: 68, y: 50 },
      { x: 125, y: 41 },
      { x: 196, y: 184 },
      { x: 251, y: 181 },
    ],
    [
      { x: 76, y: 42 },
      { x: 112, y: 50 },
      { x: 206, y: 193 },
      { x: 238, y: 190 },
    ],
    [
      { x: 70, y: 47 },
      { x: 122, y: 46 },
      { x: 202, y: 186 },
      { x: 247, y: 185 },
    ],
  ];
  const point = ({ x, y }) => `${x.toFixed(3)} ${y.toFixed(3)}`;
  const setHandles = (handles) => {
    handleLine.setAttribute(
      "d",
      `M${point(anchors[0])}L${point(handles[0])}M${point(anchors[1])}L${point(handles[1])}M${point(anchors[1])}L${point(handles[2])}M${point(anchors[2])}L${point(handles[3])}`,
    );
    const curveD = `M${point(anchors[0])}C${point(handles[0])} ${point(handles[1])} ${point(anchors[1])}C${point(handles[2])} ${point(handles[3])} ${point(anchors[2])}`;
    for (const curvePath of curves) {
      curvePath.setAttribute("d", curveD);
    }
    markCurveGeometryDirty();
    handles.forEach((handle, index) => {
      handlePoints[index].setAttribute("cx", handle.x.toFixed(3));
      handlePoints[index].setAttribute("cy", handle.y.toFixed(3));
    });
  };
  const mixHandles = (from, to, amount) =>
    from.map((handle, index) => ({
      x: handle.x + (to[index].x - handle.x) * amount,
      y: handle.y + (to[index].y - handle.y) * amount,
    }));
  const driftHandles = (from, to, duration) =>
    new Promise((resolve) => {
      let elapsed = 0;
      lastDriftFrame = 0;
      const step = async (now) => {
        if (!isActive) {
          await waitUntilActive();
          lastDriftFrame = 0;
          requestAnimationFrame(step);
          return;
        }
        if (lastDriftFrame) elapsed += Math.max(0, now - lastDriftFrame);
        lastDriftFrame = now;
        const progress = Math.min(1, elapsed / duration);
        setHandles(mixHandles(from, to, springStep(progress)));
        if (progress < 1) {
          requestAnimationFrame(step);
          return;
        }
        resolve();
      };
      requestAnimationFrame(step);
    });

  setHandles(variants[0]);
  void (async () => {
    let index = 0;
    await sleep(1800);
    while (true) {
      await waitUntilActive();
      const next = (index + 1) % variants.length;
      await driftHandles(variants[index], variants[next], 4200);
      index = next;
      await sleep(index === 0 ? 5200 : 3600);
    }
  })();
}

if (!prefersReducedMotion) {
  initEasedCurveGraphic();
}
