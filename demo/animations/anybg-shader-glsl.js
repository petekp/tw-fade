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
