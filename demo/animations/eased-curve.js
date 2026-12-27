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
