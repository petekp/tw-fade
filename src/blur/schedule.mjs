const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const fmt = (value, digits = 4) => {
  const text = Number(value).toFixed(digits);
  return text.replace(/\.?0+$/, "") || "0";
};

export const STAGGER_DELAYS = {
  2: [0, 0.25],
  5: [0, 0.08, 0.18, 0.3, 0.45],
};

export const SMOOTHSTEP_EASING =
  "linear(0, 0.028, 0.104, 0.216, 0.352, 0.5, 0.648, 0.784, 0.896, 0.972, 1)";

const scheduleCache = new Map();

/**
 * Solve the minimax MTF-optimal progressive Gaussian cascade (tie-broken by
 * least-squares contrast error across 41 log-spaced spatial frequencies in
 * [1/64, 0.5] cycles/CSS px) for exact 1.000x cumulative peak blur strength.
 *
 * Returns tiers ordered weakest (k=1) to strongest (k=count), with spatial
 * positions normalized to [0 = clip edge, 1 = inner band boundary].
 */
export function solveProgressiveSchedule(strength, count) {
  if (!Number.isFinite(strength) || strength <= 0 || count <= 0) return [];
  if (count === 1) {
    return [
      {
        k: 1,
        sigma: strength,
        cum: strength,
        solid: 0.5,
        extent: 1,
        stops: [
          { pos: 0.5, alpha: 1 },
          { pos: 1, alpha: 0 },
        ],
      },
    ];
  }

  const cacheKey = `${strength}:${count}`;
  if (scheduleCache.has(cacheKey)) return scheduleCache.get(cacheKey);

  const M = 120;
  const nF = 41;
  const fMin = 1 / 64;
  const fMax = 0.5;
  const freqs = Array.from(
    { length: nF },
    (_, i) => fMin * (fMax / fMin) ** (i / (nF - 1)),
  );
  const sigmas = Array.from({ length: M + 1 }, (_, i) => (strength * i) / M);
  const H = sigmas.map((r) =>
    freqs.map((f) => Math.exp(-2 * Math.PI * Math.PI * r * r * f * f)),
  );

  const segMax = Array.from({ length: M + 1 }, () => new Float64Array(M + 1));
  const segSSE = Array.from({ length: M + 1 }, () => new Float64Array(M + 1));

  for (let a = 0; a < M; a++) {
    const Ha = H[a];
    for (let b = a + 1; b <= M; b++) {
      const Hb = H[b];
      let denom = 0;
      for (let fi = 0; fi < nF; fi++) {
        const d = Hb[fi] - Ha[fi];
        denom += d * d;
      }
      let maxE = 0;
      let sse = 0;
      for (let s = a + 1; s <= b; s++) {
        const Hs = H[s];
        let num = 0;
        for (let fi = 0; fi < nF; fi++) {
          num += (Hs[fi] - Ha[fi]) * (Hb[fi] - Ha[fi]);
        }
        const m = denom > 1e-18 ? clamp(num / denom, 0, 1) : 1;
        for (let fi = 0; fi < nF; fi++) {
          const pred = Ha[fi] + m * (Hb[fi] - Ha[fi]);
          const err = Math.abs(pred - Hs[fi]);
          if (err > maxE) maxE = err;
          sse += err * err;
        }
      }
      segMax[a][b] = maxE;
      segSSE[a][b] = sse;
    }
  }

  const INF = 1e18;
  const dpMax = Array.from({ length: count + 1 }, () =>
    new Float64Array(M + 1).fill(INF),
  );
  const dpSSE = Array.from({ length: count + 1 }, () =>
    new Float64Array(M + 1).fill(INF),
  );
  const dpPrev = Array.from({ length: count + 1 }, () =>
    new Int16Array(M + 1).fill(-1),
  );
  dpMax[0][0] = 0;
  dpSSE[0][0] = 0;

  for (let k = 1; k <= count; k++) {
    for (let b = k; b <= M; b++) {
      for (let a = k - 1; a < b; a++) {
        const candMax = Math.max(dpMax[k - 1][a], segMax[a][b]);
        const candSSE = dpSSE[k - 1][a] + segSSE[a][b];
        const better =
          candMax < dpMax[k][b] - 1e-9 ||
          (Math.abs(candMax - dpMax[k][b]) <= 1e-9 && candSSE < dpSSE[k][b]);
        if (better) {
          dpMax[k][b] = candMax;
          dpSSE[k][b] = candSSE;
          dpPrev[k][b] = a;
        }
      }
    }
  }

  const idxs = new Array(count + 1);
  idxs[count] = M;
  for (let k = count; k >= 1; k--) {
    idxs[k - 1] = dpPrev[k][idxs[k]];
  }

  const optimalMask = (a, b, sVal) => {
    const Ha = H[a];
    const Hb = H[b];
    let num = 0;
    let denom = 0;
    for (let fi = 0; fi < nF; fi++) {
      const f = freqs[fi];
      const hs = Math.exp(-2 * Math.PI * Math.PI * sVal * sVal * f * f);
      const d = Hb[fi] - Ha[fi];
      num += (hs - Ha[fi]) * d;
      denom += d * d;
    }
    return denom > 1e-18 ? clamp(num / denom, 0, 1) : 1;
  };

  const rawTiers = [];
  for (let k = 1; k <= count; k++) {
    const aIdx = idxs[k - 1];
    const bIdx = idxs[k];
    const prevCum = sigmas[aIdx];
    const cum = sigmas[bIdx];
    const sigma = Math.sqrt(Math.max(0, cum * cum - prevCum * prevCum));
    const xHi = 1 - cum / strength;
    const xLo = 1 - prevCum / strength;
    rawTiers.push({ k, aIdx, bIdx, prevCum, cum, sigma, xHi, xLo, width: xLo - xHi });
  }

  const tiers = rawTiers.map((t, i) => {
    const leftJoin =
      i < count - 1 ? 0.1 * Math.min(t.width, rawTiers[i + 1].width) : 0;
    const rightJoin =
      i > 0 ? 0.1 * Math.min(t.width, rawTiers[i - 1].width) : 0;

    const xSolid = Math.max(0, t.xHi - leftJoin);
    const xEnd = Math.min(1, t.xLo + rightJoin);

    const rawM = (x) => {
      if (x <= t.xHi) return 1;
      if (x >= t.xLo) return 0;
      return optimalMask(t.aIdx, t.bIdx, strength * (1 - x));
    };

    const smoothM = (x) => {
      if (x <= xSolid) return 1;
      if (x >= xEnd) return 0;
      let val = rawM(x);
      if (leftJoin > 0 && x >= t.xHi - leftJoin && x <= t.xHi + leftJoin) {
        const u = (x - (t.xHi - leftJoin)) / (2 * leftJoin);
        const edgeVal = rawM(t.xHi + leftJoin);
        val = 1 - (1 - edgeVal) * u * u;
      }
      if (rightJoin > 0 && x >= t.xLo - rightJoin && x <= t.xLo + rightJoin) {
        const u = (x - (t.xLo - rightJoin)) / (2 * rightJoin);
        const edgeVal = rawM(t.xLo - rightJoin);
        val = edgeVal * (1 - u) * (1 - u);
      }
      return clamp(val, 0, 1);
    };

    const samples = 8;
    const stops = [{ pos: xSolid, alpha: 1 }];
    for (let s = 1; s < samples; s++) {
      const x = xSolid + ((xEnd - xSolid) * s) / samples;
      stops.push({ pos: x, alpha: smoothM(x) });
    }
    stops.push({ pos: xEnd, alpha: 0 });

    return {
      k: t.k,
      sigma: t.sigma,
      cum: t.cum,
      solid: xSolid,
      extent: xEnd,
      stops,
    };
  });

  scheduleCache.set(cacheKey, tiers);
  return tiers;
}

export function formatMaskStops(stops, bandExpr, alphaExpr, scale = 1) {
  return stops
    .map(({ pos, alpha }) => {
      const scaled = pos * scale;
      const pExpr =
        scaled <= 1e-6 ? "0px" : `calc(${bandExpr}*${fmt(scaled, 5)})`;
      if (alpha >= 0.9999) return `rgb(0 0 0/${alphaExpr}) ${pExpr}`;
      if (alpha <= 0.0001) return `transparent ${pExpr}`;
      return `rgb(0 0 0/calc(${alphaExpr}*${fmt(alpha, 4)})) ${pExpr}`;
    })
    .join(",");
}
