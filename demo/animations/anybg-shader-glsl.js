const ANYBG_VERTEX_SOURCE = `
    attribute vec2 aPos;
    void main() {
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

const ANYBG_FRAGMENT_SOURCE = `
    precision highp float;

    uniform vec2 uResolution;
    uniform float uDpr;
    uniform float uTime;
    uniform float uScroll;
    uniform vec2 uPointer;
    uniform float uPointerStrength;
    uniform vec3 uAccent;
    uniform vec3 uSecondary;
    uniform vec3 uHighlight;
    uniform int uEffectFrom;
    uniform int uEffectTo;
    uniform float uMix;
    uniform sampler2D uTexFrom;
    uniform sampler2D uTexTo;
    uniform sampler2D uFluidTex;
    uniform vec2 uTileFrom;
    uniform vec2 uTileTo;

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

    float samplePatternMask(sampler2D tex, vec2 cssPos, vec2 tileSize) {
      vec2 tileUV = cssPos / tileSize;
      float rawMask = texture2D(tex, tileUV).r;
      return smoothstep(0.05, 0.72, rawMask);
    }

    vec3 samplePatternLayers(sampler2D tex, vec2 cssPos, vec2 tileSize) {
      vec2 tileUV = cssPos / tileSize;
      vec3 raw = texture2D(tex, tileUV).rgb;
      return vec3(
        smoothstep(0.05, 0.72, raw.r),
        smoothstep(0.04, 0.68, raw.g),
        clamp(raw.b, 0.0, 1.0)
      );
    }

    vec3 sampleIridescentPalette(
      float phase,
      float iridescence,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond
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

    vec4 chiaroscuroStroke(
      float mask,
      float phase,
      float energy,
      float iridescence,
      vec2 p,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      float e = clamp(energy, 0.0, 1.0);
      vec3 iridescent = sampleIridescentPalette(phase, iridescence, cMidA, cPrimary, cSecond);

      vec3 col = mix(cDeep, iridescent, smoothstep(0.04, 0.60, e));
      col = mix(col, cSpecular, pow(e, 2.75) * 0.76);

      // Gentle optical quietening behind the bold centerpiece word
      float centerQuiet = 1.0 - 0.14 * exp(-pow(p.y * 3.4, 2.0)) * exp(-pow(p.x * 1.4, 2.0));
      float strokeAlpha = mix(0.24, 0.98, smoothstep(0.02, 0.84, e)) * centerQuiet;
      return vec4(col, mask * strokeAlpha);
    }

    vec4 chiaroscuroLayered(
      vec3 layers,
      float phase,
      float energy,
      float iridescence,
      float filigreeBoost,
      float fillOpacity,
      vec2 p,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      float e = clamp(energy, 0.0, 1.0);
      float centerQuiet = 1.0 - 0.14 * exp(-pow(p.y * 3.4, 2.0)) * exp(-pow(p.x * 1.4, 2.0));
      float fillCenterQuiet = 1.0 - 0.35 * exp(-pow(p.y * 3.0, 2.0)) * exp(-pow(p.x * 1.3, 2.0));

      // Layer 1: subtle translucent jewel/enamel fill (B channel)
      vec3 fillIridescent = sampleIridescentPalette(phase + 0.32, iridescence * 0.75, cMidA, cPrimary, cSecond);
      vec3 fillCol = mix(cDeep, fillIridescent, smoothstep(0.10, 0.85, e) * 0.72);
      float fillA = layers.b * fillOpacity * mix(0.35, 1.0, e) * fillCenterQuiet;

      // Layer 2: secondary filigree engraving (G channel, phase-shifted & softer specular)
      vec3 filIridescent = sampleIridescentPalette(phase + 0.17, iridescence * 0.9, cMidA, cPrimary, cSecond);
      vec3 filCol = mix(cDeep, filIridescent, smoothstep(0.05, 0.64, e));
      filCol = mix(filCol, cSpecular, pow(e, 3.0) * 0.45);
      float filA = layers.g * mix(0.16, 0.78, smoothstep(0.04, 0.86, e)) * filigreeBoost * centerQuiet;

      // Layer 3: primary structural ribs (R channel, full chiaroscuro & crisp specular)
      vec3 priIridescent = sampleIridescentPalette(phase, iridescence, cMidA, cPrimary, cSecond);
      vec3 priCol = mix(cDeep, priIridescent, smoothstep(0.04, 0.60, e));
      priCol = mix(priCol, cSpecular, pow(e, 2.75) * 0.78);
      float priA = layers.r * mix(0.26, 0.98, smoothstep(0.02, 0.84, e)) * centerQuiet;

      // Source-over composite in premultiplied space: fill -> filigree -> primary
      vec3 accumRgb = fillCol * fillA;
      float accumA = fillA;

      accumRgb = filCol * filA + accumRgb * (1.0 - filA);
      accumA = filA + accumA * (1.0 - filA);

      accumRgb = priCol * priA + accumRgb * (1.0 - priA);
      accumA = priA + accumA * (1.0 - priA);

      vec3 straightRgb = accumRgb / max(accumA, 0.0001);
      return vec4(clamp(straightRgb, 0.0, 1.0), clamp(accumA, 0.0, 1.0));
    }

${ANYBG_EFFECTS_GLSL}

    void main() {
      vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
      vec2 cssPos = vec2(gl_FragCoord.x / uDpr, (uResolution.y - gl_FragCoord.y) / uDpr);
      float aspect = uResolution.x / max(1.0, uResolution.y);
      vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

      // Sample real-time fluid heightfield, advected velocity, dye, and wave slope
      vec2 fluidUV = vec2(uv.x, 1.0 - uv.y);
      vec2 texel = vec2(1.0 / 128.0, 1.0 / 64.0);
      vec4 fluid = texture2D(uFluidTex, fluidUV);
      float h = (fluid.r - 0.5) * 2.0;
      vec2 vel = (fluid.gb - 0.5) / 0.35;
      float dye = fluid.a;
      float hL = (texture2D(uFluidTex, fluidUV - vec2(texel.x, 0.0)).r - 0.5) * 2.0;
      float hR = (texture2D(uFluidTex, fluidUV + vec2(texel.x, 0.0)).r - 0.5) * 2.0;
      float hU = (texture2D(uFluidTex, fluidUV - vec2(0.0, texel.y)).r - 0.5) * 2.0;
      float hD = (texture2D(uFluidTex, fluidUV + vec2(0.0, texel.y)).r - 0.5) * 2.0;
      vec2 gradH = vec2(hR - hL, hD - hU);

      vec3 cDeep = boostChroma(hueShift(uAccent, -0.40), 1.15) * 0.42;
      vec3 cMidA = boostChroma(hueShift(uAccent, -0.58), 1.32);
      vec3 cPrimary = boostChroma(uAccent, 1.25);
      vec3 cSecond = boostChroma(uSecondary, 1.32);
      vec3 cSpecular = mix(uHighlight, vec3(1.0), 0.35);

      vec4 outCol;
      if (uMix <= 0.001) {
        outCol = evalEffect(uEffectFrom, uTexFrom, uTileFrom, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      } else if (uMix >= 0.999) {
        outCol = evalEffect(uEffectTo, uTexTo, uTileTo, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      } else {
        vec4 fromCol = evalEffect(uEffectFrom, uTexFrom, uTileFrom, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
        vec4 toCol = evalEffect(uEffectTo, uTexTo, uTileTo, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);

        float waveNoise = fbm(p * 3.0 + vec2(uTime * 0.28, -uTime * 0.22) + vel * 0.40) * 0.26;
        float diag = (uv.x * 0.72 + (1.0 - uv.y) * 0.28) + waveNoise;
        float edgePos = mix(-0.28, 1.42, uMix);
        float blend = smoothstep(edgePos - 0.22, edgePos + 0.08, diag);
        float frontier = exp(-pow((diag - edgePos) * 7.5, 2.0)) * sin(uMix * 3.14159265);
        vec3 seamCol = mix(
          mix(cMidA, cPrimary, 0.5 + 0.5 * sin(diag * 5.0 + uTime * 1.4)),
          mix(cSecond, cSpecular, 0.6),
          0.5 + 0.5 * cos(diag * 4.0 - uTime)
        );
        float strokePresence = max(fromCol.a, toCol.a);
        outCol = mix(toCol, fromCol, blend);
        outCol.rgb += seamCol * frontier * 0.55 * strokePresence;
      }

      // Full-panoramic fluid-modulated vertical horizon spread (no circular cutout)
      float yDist = abs(uv.y - 0.5) * 2.0;
      float fluidReach = dye * 0.19 + abs(h) * 0.11 + length(vel) * 0.07 + (fbm(vec2(p.x * 1.15 + uTime * 0.035, uTime * 0.042)) - 0.5) * 0.17;
      float vSpread = 1.0 - smoothstep(0.16 + fluidReach, 0.98, yDist);
      vSpread = pow(clamp(vSpread, 0.0, 1.0), 1.35);

      outCol.rgb = clamp(outCol.rgb, 0.0, 1.0);
      outCol.a = clamp(outCol.a * vSpread, 0.0, 1.0);
      gl_FragColor = vec4(outCol.rgb * outCol.a, outCol.a);
    }
  `;
