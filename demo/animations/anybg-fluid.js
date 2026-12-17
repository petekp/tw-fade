function createAnybgFluidSolver(simW = 128, simH = 64) {
  const simCount = simW * simH;
  let hCurr = new Float32Array(simCount);
  let hPrev = new Float32Array(simCount);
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
        const w = Math.exp((-d2 / r2) * 2.5);
        const idx = row + x;
        hCurr[idx] = clampNum(hCurr[idx] + waveImpulse * w, -1.5, 1.5);
        vx[idx] = clampNum(vx[idx] + fx * w, -2.5, 2.5);
        vy[idx] = clampNum(vy[idx] + fy * w, -2.5, 2.5);
        dye[idx] = clampNum(dye[idx] + dyeAmount * w, 0, 1.5);
      }
    }
  };

  let ambientPhase = 0;

  const step = (dt) => {
    ambientPhase += dt * 0.18;
    // Subtle drifting ambient currents so the fluid horizon breathes continuously
    const ax1 = 0.24 + 0.16 * Math.sin(ambientPhase * 0.71);
    const ay1 = 0.48 + 0.14 * Math.cos(ambientPhase * 0.93);
    splat(
      ax1,
      ay1,
      Math.cos(ambientPhase) * 0.02,
      Math.sin(ambientPhase * 0.8) * 0.02,
      Math.sin(ambientPhase * 2.1) * 0.012,
      0.012,
      6.5,
    );
    const ax2 = 0.76 + 0.16 * Math.cos(ambientPhase * 0.63);
    const ay2 = 0.52 + 0.14 * Math.sin(ambientPhase * 0.87);
    splat(
      ax2,
      ay2,
      -Math.sin(ambientPhase * 0.9) * 0.02,
      Math.cos(ambientPhase * 0.7) * 0.02,
      Math.cos(ambientPhase * 1.9) * 0.012,
      0.012,
      6.5,
    );

    // 1. 2D Shallow-water wave PDE coupled slightly with fluid velocity
    const c2 = 0.032;
    const waveDamp = 0.992;
    for (let y = 1; y < simH - 1; y++) {
      const row = y * simW;
      for (let x = 1; x < simW - 1; x++) {
        const i = row + x;
        const lap =
          hCurr[i - 1] +
          hCurr[i + 1] +
          hCurr[i - simW] +
          hCurr[i + simW] -
          4 * hCurr[i];
        const advH = sampleBilinear(hCurr, x - vx[i] * 0.18, y - vy[i] * 0.18);
        const hBlend = hCurr[i] * 0.88 + advH * 0.12;
        hNext[i] = clampNum(
          (2 * hBlend - hPrev[i] + c2 * lap) * waveDamp,
          -1.5,
          1.5,
        );
      }
    }

    // Soft absorbing boundary damping
    for (let x = 0; x < simW; x++) {
      hNext[x] = hCurr[simW + x] * 0.88;
      hNext[(simH - 1) * simW + x] = hCurr[(simH - 2) * simW + x] * 0.88;
    }
    for (let y = 0; y < simH; y++) {
      const row = y * simW;
      hNext[row] = hCurr[row + 1] * 0.88;
      hNext[row + simW - 1] = hCurr[row + simW - 2] * 0.88;
    }

    // 2. Semi-Lagrangian advection + soft viscous diffusion for velocity & dye
    for (let y = 1; y < simH - 1; y++) {
      const row = y * simW;
      for (let x = 1; x < simW - 1; x++) {
        const i = row + x;
        const sx = clampNum(x - vx[i] * 0.48, 0, simW - 1.001);
        const sy = clampNum(y - vy[i] * 0.48, 0, simH - 1.001);

        const advVx = sampleBilinear(vx, sx, sy);
        const advVy = sampleBilinear(vy, sx, sy);
        const advDye = sampleBilinear(dye, sx, sy);

        const avgVx =
          0.25 * (vx[i - 1] + vx[i + 1] + vx[i - simW] + vx[i + simW]);
        const avgVy =
          0.25 * (vy[i - 1] + vy[i + 1] + vy[i - simW] + vy[i + simW]);
        const avgDye =
          0.25 * (dye[i - 1] + dye[i + 1] + dye[i - simW] + dye[i + simW]);

        vxNext[i] = clampNum((advVx * 0.96 + avgVx * 0.04) * 0.985, -2.5, 2.5);
        vyNext[i] = clampNum((advVy * 0.96 + avgVy * 0.04) * 0.985, -2.5, 2.5);
        dyeNext[i] = clampNum((advDye * 0.96 + avgDye * 0.04) * 0.988, 0, 1.5);
      }
    }

    // Swap ping-pong buffers without allocation
    const tmpH = hPrev;
    hPrev = hCurr;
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
