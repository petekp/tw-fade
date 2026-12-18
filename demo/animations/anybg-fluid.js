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
