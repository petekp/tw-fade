const ANYBG_EFFECTS_GLSL = `
    // 1: Seigaiha — Fluid-Advected Bioluminescent Tidal Caustics
    vec4 evalSeigaiha(
      sampler2D tex,
      vec2 tileSize,
      vec2 cssPos,
      vec2 uv,
      vec2 p,
      float h,
      vec2 vel,
      float dye,
      vec2 gradH,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      float mask = samplePatternMask(tex, cssPos, tileSize);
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
      float phase = 0.44 * r.x + 0.32 * caustic + 0.10 * t + 0.17 * h + 0.16 * dye;

      return chiaroscuroStroke(
        mask,
        phase,
        energy,
        (c1 - c2) + (vel.x - vel.y) * 0.95,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    // 2: Guilloché — Engine-Turned Silver Chatoyance
    vec4 evalGuilloche(
      sampler2D tex,
      vec2 tileSize,
      vec2 cssPos,
      vec2 uv,
      vec2 p,
      float h,
      vec2 vel,
      float dye,
      vec2 gradH,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      vec3 layers = samplePatternLayers(tex, cssPos + gradH * 2.4, tileSize);
      float t = uTime * 0.25;
      vec2 sp = p * 1.06 + vec2(uScroll * 0.00065, 0.0) - vel * 0.18;

      float aniso = sin(sp.x * 5.0 + gradH.x * 4.5 + sin(sp.y * 3.2 - t * 1.2) * 1.4 - t * 1.45);
      float sweep = cos(sp.x * 3.1 - sp.y * 6.4 + h * 1.8 + t * 1.15);
      float glint = 0.5 + 0.5 * sin((aniso * 1.35 + sweep * 1.15) * 1.25);
      float satin = 0.5 + 0.5 * cos(sp.y * 9.5 + aniso * 1.8 - t * 0.9);

      float slopeGlow = clamp(length(gradH) * 1.1, 0.0, 1.0);
      float wake = clamp(dye * 0.56 + abs(h) * 0.36 + slopeGlow * 0.48, 0.0, 1.0);
      float energy = pow(clamp(glint * 0.68 + satin * 0.32, 0.0, 1.0), 1.42) * 0.78 + wake * 0.54;
      float phase = 0.44 * glint + 0.26 * satin + 0.10 * t + 0.16 * dye + 0.14 * h;

      return chiaroscuroLayered(
        layers,
        phase,
        energy,
        (aniso - sweep) + (vel.x - vel.y) * 0.9,
        0.92,
        0.0,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    // 3: Strapwork — Woven Bronze Damascus Oil-Film Ribbons
    vec4 evalStrapwork(
      sampler2D tex,
      vec2 tileSize,
      vec2 cssPos,
      vec2 uv,
      vec2 p,
      float h,
      vec2 vel,
      float dye,
      vec2 gradH,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      vec3 layers = samplePatternLayers(tex, cssPos, tileSize);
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
      float phase = 0.50 * film + 0.26 * n2 + 0.11 * t + 0.17 * dye + 0.13 * h;

      return chiaroscuroLayered(
        layers,
        phase,
        energy,
        (n1 - n2) + (vel.x + vel.y) * 0.80,
        0.82,
        0.0,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    // 0: Shippō — Cloisonné Enamel & 4-Fold Crystalline Prism Interference
    vec4 evalShippo(
      sampler2D tex,
      vec2 tileSize,
      vec2 cssPos,
      vec2 uv,
      vec2 p,
      float h,
      vec2 vel,
      float dye,
      vec2 gradH,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      vec3 layers = samplePatternLayers(tex, cssPos, tileSize);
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
      float phase = 0.36 * latticeWave + 0.40 * facet + 0.11 * t + 0.17 * dye + 0.14 * h;

      return chiaroscuroLayered(
        layers,
        phase,
        energy,
        (w2 - w3) + dot(gradH, d0 + d1) * 1.15,
        0.88,
        0.12,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    // 4: Contours — Liquid Cartographic Isobars
    vec4 evalContours(
      sampler2D tex,
      vec2 tileSize,
      vec2 cssPos,
      vec2 uv,
      vec2 p,
      float h,
      vec2 vel,
      float dye,
      vec2 gradH,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      vec3 layers = samplePatternLayers(tex, cssPos + gradH * 5.5, tileSize);
      float t = uTime * 0.24;
      vec2 sp = p * 1.02 + vec2(uScroll * 0.00062, 0.0) - vel * 0.22;

      float ridgeA = fbm(sp * 1.45 + vec2(t * 0.18, -t * 0.14) + vel * 0.25);
      float ridgeB = fbm(sp * 1.85 + ridgeA * 1.6 + vec2(-t * 0.16, t * 0.20) + gradH * 0.45);
      float isobarWave = 0.5 + 0.5 * sin(ridgeB * 10.5 - t * 1.45 + h * 2.1);
      float crest = 0.5 + 0.5 * cos((sp.x * 2.4 - sp.y * 2.9) + ridgeA * 4.2 + t * 0.85);

      float slopeGlow = clamp(length(gradH) * 1.1, 0.0, 1.0);
      float wake = clamp(dye * 0.58 + abs(h) * 0.38 + slopeGlow * 0.48, 0.0, 1.0);
      float energy = pow(clamp(isobarWave * 0.62 + crest * 0.38, 0.0, 1.0), 1.46) * 0.76 + wake * 0.56;
      float phase = 0.46 * ridgeB + 0.28 * isobarWave + 0.10 * t + 0.16 * dye + 0.15 * h;

      return chiaroscuroLayered(
        layers,
        phase,
        energy,
        (ridgeA - ridgeB) + (vel.x - vel.y) * 0.9,
        0.80,
        0.08,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    vec4 evalEffect(
      int id,
      sampler2D tex,
      vec2 tileSize,
      vec2 cssPos,
      vec2 uv,
      vec2 p,
      float h,
      vec2 vel,
      float dye,
      vec2 gradH,
      vec3 cDeep,
      vec3 cMidA,
      vec3 cPrimary,
      vec3 cSecond,
      vec3 cSpecular
    ) {
      if (id == 0) return evalShippo(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      if (id == 1) return evalSeigaiha(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      if (id == 2) return evalGuilloche(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      if (id == 3) return evalStrapwork(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      return evalContours(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
    }
`;
