const ANYBG_EFFECTS_GLSL = `
    // 0: Seigaiha — Fluid-Advected Bioluminescent Tidal Caustics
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

    // 1: Asanoha — Fluid-Refracted 6-Fold Prism Interference
    vec4 evalAsanoha(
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
      float t = uTime * 0.27;
      vec2 sp = p * 1.10 + vec2(uScroll * 0.00065, 0.0) - vel * 0.20 + gradH * 0.21;

      vec2 d0 = vec2(1.0, 0.0);
      vec2 d1 = vec2(0.5, 0.8660254);
      vec2 d2 = vec2(-0.5, 0.8660254);

      float w0 = sin(dot(sp, d0) * 6.2 - t * 1.45 + 0.65 * sin(sp.y * 2.2 + t) + h * 1.65);
      float w1 = sin(dot(sp, d1) * 6.2 + t * 1.20 + 0.65 * cos(sp.x * 2.2 - t) - h * 1.40);
      float w2 = sin(dot(sp, d2) * 6.2 - t * 1.35 + dot(vel, d2) * 1.45);
      float latticeWave = (w0 + w1 + w2) / 3.0;

      vec2 prismA = vec2(cos(t * 0.62), sin(t * 0.48) * 0.48) * 0.64;
      vec2 prismB = vec2(-cos(t * 0.45), -sin(t * 0.58) * 0.48) * 0.60;
      float rA = length(p - prismA);
      float rB = length(p - prismB);
      float facet = 0.5 + 0.5 * sin(rA * 8.5 - rB * 7.0 + latticeWave * 2.6 - t * 1.5 + h * 1.75);

      float slopeGlow = clamp(length(gradH) * 1.05, 0.0, 1.0);
      float beam = 0.5 + 0.5 * latticeWave;
      float wake = clamp(dye * 0.56 + abs(h) * 0.36 + slopeGlow * 0.46, 0.0, 1.0);
      float energy = pow(clamp(beam * 0.58 + facet * 0.42, 0.0, 1.0), 1.55) * 0.76 + wake * 0.54;
      float phase = 0.36 * latticeWave + 0.40 * facet + 0.11 * t + 0.17 * dye + 0.14 * h;

      return chiaroscuroStroke(
        mask,
        phase,
        energy,
        (w0 - w2) + dot(gradH, d1) * 1.30,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    // 2: Star8cross — Fluid-Swirled 8-Fold Zellige Mandala Spirals
    vec4 evalStar8cross(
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
      float t = uTime * 0.26;
      vec2 sp = p * 0.92 + vec2(uScroll * 0.0006, 0.0) - vel * 0.18;

      vec2 poleA = vec2(sin(t * 0.42) * 0.34, cos(t * 0.35) * 0.16);
      vec2 poleB = vec2(-sin(t * 0.38) * 0.32, -cos(t * 0.44) * 0.14);
      vec2 dA = sp - poleA;
      vec2 dB = sp - poleB;
      float radA = length(dA);
      float radB = length(dB);
      float angA = atan(dA.y, dA.x) + h * 0.23;
      float angB = atan(dB.y, dB.x) - h * 0.20;

      float spiralA = sin(8.0 * angA + radA * 11.0 - t * 2.0);
      float spiralB = sin(8.0 * angB - radB * 9.5 + t * 1.75);
      float rings = sin((radA + radB) * 12.5 - t * 2.2 + h * 2.15);
      float mandala = 0.5 + 0.5 * sin((spiralA + spiralB) * 1.25 + rings * 0.85);

      float slopeGlow = clamp(length(gradH) * 1.05, 0.0, 1.0);
      float wake = clamp(dye * 0.56 + abs(h) * 0.36 + slopeGlow * 0.46, 0.0, 1.0);
      float energy = pow(clamp(mandala, 0.0, 1.0), 1.55) * 0.76 + 0.12 * (0.5 + 0.5 * rings) + wake * 0.54;
      float phase = 0.42 * mandala + 0.26 * (0.5 + 0.5 * rings) + 0.11 * t + 0.12 * (angA / TAU) + 0.17 * dye;

      return chiaroscuroStroke(
        mask,
        phase,
        energy,
        (spiralA - spiralB) + length(vel) * 0.85,
        p,
        cDeep,
        cMidA,
        cPrimary,
        cSecond,
        cSpecular
      );
    }

    // 3: Hexweave — Fluid-Driven Serpentine Mercury Oil-Film Ribbons
    vec4 evalHexweave(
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

      return chiaroscuroStroke(
        mask,
        phase,
        energy,
        (n1 - n2) + (vel.x + vel.y) * 0.80,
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
      if (id == 0) return evalSeigaiha(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      if (id == 1) return evalAsanoha(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      if (id == 2) return evalStar8cross(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
      return evalHexweave(tex, tileSize, cssPos, uv, p, h, vel, dye, gradH, cDeep, cMidA, cPrimary, cSecond, cSpecular);
    }
`;
