function initAnybgShader() {
  const stage = document.querySelector("[data-anybg-stage]");
  const canvas = stage?.querySelector("[data-anybg-shader]");
  const rail = stage?.querySelector('[data-demo="anybg"]');
  if (!stage || !canvas) return;

  const patternOrder = [
    "shippo",
    "seigaiha",
    "strapwork",
    "contours",
  ];
  const patternTexSizes = {
    shippo: [512, 512],
    seigaiha: [512, 256],
    strapwork: [512, 512],
    contours: [1024, 1024],
  };

  // Filigree strength, fill opacity, and how far the fluid bends the lines.
  const patternStyles = {
    shippo: [0.88, 0.12, 0],
    seigaiha: [0, 0, 0],
    strapwork: [0.82, 0, 0],
    contours: [0.8, 0.08, 5.5],
  };
  const FIELD_CSS_PX = 4;

  const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  let fluid;
  let readCssColor;

  let gl = null;
  let fieldProgram = null;
  let fieldUniforms = null;
  let inkProgram = null;
  let inkUniforms = null;
  let fieldTargets = [];
  let fieldWidth = 1;
  let fieldHeight = 1;
  let patterns = [];
  let fluidTexture = null;
  let warmedUp = false;
  let failed = false;
  let isActive = false;
  let rafId = 0;
  let lastFrameTime = 0;
  let elapsedTime = prefersReducedMotion ? 4.2 : 0;

  let currentIndex = Math.max(
    0,
    patternOrder.indexOf(
      stage.parentElement
        ?.querySelector('[data-anybg-picker] [aria-checked="true"]')
        ?.getAttribute("data-anybg-pattern") || "shippo",
    ),
  );
  let targetIndex = currentIndex;
  let queuedIndex = null;
  let transitionProgress = 0;
  let transitionOrigin = [0, 0];
  const TRANSITION_SECONDS = 1.1;
  const QUEUED_TRANSITION_SPEED = 3;

  let scrollPhase = 0;
  let scrollTarget = 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  let pointerTargetX = 0.5;
  let pointerTargetY = 0.5;
  let pointerStrength = 0;
  let pointerStrengthTarget = 0;

  let hasSmoothPtr = false;
  let prevSmoothPtrX = 0.5;
  let prevSmoothPtrY = 0.5;
  let pendingRailDelta = 0;
  let pendingBodyDelta = 0;

  let prevRailScrollLeft = rail ? rail.scrollLeft : 0;
  let railScrollArmed = false;
  let prevBodyScrollTop = document.body ? document.body.scrollTop : 0;

  let accent, secondary, highlight;
  let accentTarget, secondaryTarget, highlightTarget;

  const updateSurfaceColors = () => {
    readCssColor ??= createAnybgColorReader();
    accentTarget = readCssColor("--demo-accent-text", "#ff7761");
    secondaryTarget = readCssColor("--demo-warning-text", "#fde68a");
    highlightTarget = readCssColor("--demo-accent-text-strong", "#ffd3ca");
    if (!warmedUp || prefersReducedMotion) {
      accent = accentTarget.slice();
      secondary = secondaryTarget.slice();
      highlight = highlightTarget.slice();
    }
  };

  let canvasWidth = 0;
  let canvasHeight = 0;
  let canvasDpr = 1;

  const updateCanvasSize = () => {
    const rect = stage.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (
      width !== canvasWidth ||
      height !== canvasHeight ||
      dpr !== canvasDpr
    ) {
      canvasWidth = width;
      canvasHeight = height;
      canvasDpr = dpr;
      canvas.width = width;
      canvas.height = height;
      fieldWidth = Math.max(1, Math.round(rect.width / FIELD_CSS_PX));
      fieldHeight = Math.max(1, Math.round(rect.height / FIELD_CSS_PX));
      for (const target of fieldTargets) target.resize(fieldWidth, fieldHeight);
    }
  };

  const uploadFluidTexture = () => {
    if (!gl || !fluidTexture || gl.isContextLost()) return;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, fluidTexture);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      fluid.simW,
      fluid.simH,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      fluid.bytes,
    );
  };

  const bindTexture = (unit, texture, location) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(location, unit);
  };

  const drawField = (target, patternIndex) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.uniform1i(fieldUniforms.uEffect, patternIndex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const drawFrame = () => {
    const from = patterns[currentIndex];
    const to = patterns[targetIndex];
    if (!gl || !from || !to || gl.isContextLost()) return false;
    const isTransitioning = currentIndex !== targetIndex;

    updateCanvasSize();

    gl.useProgram(fieldProgram);
    gl.viewport(0, 0, fieldWidth, fieldHeight);
    bindTexture(2, fluidTexture, fieldUniforms.uFluidTex);
    gl.uniform2f(fieldUniforms.uFieldSize, fieldWidth, fieldHeight);
    gl.uniform1f(fieldUniforms.uAspect, canvasWidth / canvasHeight);
    gl.uniform1f(fieldUniforms.uTime, elapsedTime);
    gl.uniform1f(fieldUniforms.uScroll, scrollPhase);
    drawField(fieldTargets[0], currentIndex);
    if (isTransitioning) drawField(fieldTargets[1], targetIndex);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(inkProgram);
    gl.viewport(0, 0, canvasWidth, canvasHeight);
    bindTexture(0, from.texture, inkUniforms.uTexFrom);
    bindTexture(1, to.texture, inkUniforms.uTexTo);
    bindTexture(2, fluidTexture, inkUniforms.uFluidTex);
    bindTexture(3, fieldTargets[0].texture, inkUniforms.uFieldFrom);
    bindTexture(4, fieldTargets[1].texture, inkUniforms.uFieldTo);
    gl.uniform2fv(inkUniforms.uTileFrom, from.tileSize);
    gl.uniform2fv(inkUniforms.uTileTo, to.tileSize);
    gl.uniform3fv(inkUniforms.uStyleFrom, patternStyles[patternOrder[currentIndex]]);
    gl.uniform3fv(inkUniforms.uStyleTo, patternStyles[patternOrder[targetIndex]]);
    gl.uniform2f(inkUniforms.uResolution, canvasWidth, canvasHeight);
    gl.uniform1f(inkUniforms.uDpr, canvasDpr);
    gl.uniform1f(inkUniforms.uPhaseDrift, elapsedTime * 0.027);
    gl.uniform3fv(inkUniforms.uAccent, accent);
    gl.uniform3fv(inkUniforms.uSecondary, secondary);
    gl.uniform3fv(inkUniforms.uHighlight, highlight);
    gl.uniform1f(inkUniforms.uMix, isTransitioning ? transitionProgress : 0);
    const [originX, originY] = transitionOrigin;
    const reachX = Math.max(originX, canvasWidth / canvasDpr - originX);
    const reachY = Math.max(originY, canvasHeight / canvasDpr - originY);
    gl.uniform2f(inkUniforms.uOrigin, originX, originY);
    gl.uniform1f(inkUniforms.uReach, Math.hypot(reachX, reachY));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };

  const ensurePattern = (index) => {
    if (!patterns[index]) {
      const key = patternOrder[index];
      patterns[index] = bakeAnybgPatternTexture(stage, gl, key, patternTexSizes[key]);
    }
    return Boolean(patterns[index]);
  };

  // Baking a pattern blocks for a few frames, so the ones not on screen wait
  // for idle time.
  const bakeRemainingPatterns = () => {
    const index = patternOrder.findIndex((_, candidate) => !patterns[candidate]);
    if (index === -1 || !gl || gl.isContextLost() || !ensurePattern(index)) return;
    runWhenIdle(bakeRemainingPatterns);
  };

  function* prepareShader() {
    if (failed) return false;
    try {
      const contextOptions = {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: true,
        powerPreference: "low-power",
      };
      gl =
        canvas.getContext("webgl", contextOptions) ||
        canvas.getContext("experimental-webgl", contextOptions);
      if (!gl) {
        failed = true;
        return false;
      }

      if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = ANYBG_COLOR_SPACE;

      fieldProgram = createAnybgProgram(
        gl,
        ANYBG_FIELD_VERTEX_SOURCE,
        ANYBG_FIELD_FRAGMENT_SOURCE,
      );
      inkProgram = createAnybgProgram(
        gl,
        ANYBG_INK_VERTEX_SOURCE,
        ANYBG_INK_FRAGMENT_SOURCE,
      );
      fieldTargets = [createAnybgFieldTarget(gl), createAnybgFieldTarget(gl)];
      if (!fieldProgram || !inkProgram || !fieldTargets.every(Boolean)) {
        failed = true;
        return false;
      }
      fieldUniforms = readAnybgUniforms(gl, fieldProgram);
      inkUniforms = readAnybgUniforms(gl, inkProgram);

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      canvasWidth = 0;
      patterns = [];
      yield;

      if (!ensurePattern(currentIndex)) {
        failed = true;
        return false;
      }
      yield;

      updateSurfaceColors();
      fluid ??= createAnybgFluidSolver(128, 64);
      for (let s = 0; s < 45; s++) {
        fluid.step(1 / 60);
      }
      fluidTexture = createAnybgFluidTexture(
        gl,
        fluid.simW,
        fluid.simH,
        fluid.bytes,
      );
      if (!fluidTexture) {
        failed = true;
        return false;
      }

      return true;
    } catch {
      failed = true;
      return false;
    }
  }

  const runWhenIdle = (callback) => {
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => callback(), { timeout: 1200 });
    } else {
      window.setTimeout(callback, 450);
    }
  };

  const startTransition = (index) => {
    queuedIndex = null;
    if (index === currentIndex || !ensurePattern(index)) return;
    const swatch = stage.parentElement?.querySelector(
      `[data-anybg-picker] [data-anybg-pattern="${patternOrder[index]}"]`,
    );
    const stageRect = stage.getBoundingClientRect();
    const originRect = (swatch ?? stage).getBoundingClientRect();
    transitionOrigin = [
      originRect.left + originRect.width / 2 - stageRect.left,
      originRect.top + originRect.height / 2 - stageRect.top,
    ];
    targetIndex = index;
    transitionProgress = 0;
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTime = 0;
  };

  const tick = (now) => {
    rafId = 0;
    if (!isActive || prefersReducedMotion || failed) return;

    if (!lastFrameTime) lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    elapsedTime += dt / 3.6;

    const ptrDamp = 1 - Math.exp(-6.2 * dt);
    const scrollDamp = 1 - Math.exp(-5.0 * dt);
    scrollPhase += (scrollTarget - scrollPhase) * scrollDamp;
    pointerX += (pointerTargetX - pointerX) * ptrDamp;
    pointerY += (pointerTargetY - pointerY) * ptrDamp;
    pointerStrength += (pointerStrengthTarget - pointerStrength) * ptrDamp;

    const colorDamp = 1 - Math.exp(-10 * dt);
    for (let i = 0; i < 3; i++) {
      accent[i] += (accentTarget[i] - accent[i]) * colorDamp;
      secondary[i] += (secondaryTarget[i] - secondary[i]) * colorDamp;
      highlight[i] += (highlightTarget[i] - highlight[i]) * colorDamp;
    }

    if (currentIndex !== targetIndex) {
      const speed = queuedIndex === null ? 1 : QUEUED_TRANSITION_SPEED;
      transitionProgress += (dt / TRANSITION_SECONDS) * speed;
      if (transitionProgress >= 1) {
        currentIndex = targetIndex;
        transitionProgress = 0;
        if (queuedIndex !== null) startTransition(queuedIndex);
      }
    }

    if (pointerStrength > 0.04) {
      if (!hasSmoothPtr) {
        prevSmoothPtrX = pointerX;
        prevSmoothPtrY = pointerY;
        hasSmoothPtr = true;
        fluid.splat(pointerX, 1 - pointerY, 0, 0, 0.13, 0.14, 9.5);
      } else {
        const dx = pointerX - prevSmoothPtrX;
        const dy = prevSmoothPtrY - pointerY;
        const speed = Math.hypot(dx, dy);
        if (speed > 0.0004) {
          const gridDist = Math.hypot(dx * fluid.simW, dy * fluid.simH);
          const steps = clampNum(Math.ceil(gridDist / 3), 1, 4);
          const baseVx = clampNum(dx * 16, -1.0, 1.0);
          const baseVy = clampNum(dy * 11, -1.0, 1.0);
          const waveImp = clampNum(speed * 4.5, 0.04, 0.24);
          const dyeAmt = clampNum(speed * 5.0, 0.05, 0.28);
          const prevNy = 1 - prevSmoothPtrY;

          for (let s = 1; s <= steps; s++) {
            const frac = s / steps;
            fluid.splat(
              prevSmoothPtrX + dx * frac,
              prevNy + dy * frac,
              baseVx / steps,
              baseVy / steps,
              waveImp / steps,
              dyeAmt / steps,
              9.0,
            );
          }
          prevSmoothPtrX = pointerX;
          prevSmoothPtrY = pointerY;
        }
      }
    } else {
      hasSmoothPtr = false;
    }

    const impulseDrain = 1 - Math.exp(-6.0 * dt);
    if (Math.abs(pendingRailDelta) > 0.25) {
      const stepDelta = pendingRailDelta * impulseDrain;
      pendingRailDelta -= stepDelta;
      const dir = -Math.sign(stepDelta);
      const mag = clampNum(Math.abs(stepDelta) / 85, 0.04, 0.85);
      for (const nx of [0.24, 0.5, 0.76]) {
        fluid.splat(
          nx,
          0.5,
          dir * mag * 0.36,
          0,
          0.11 * mag,
          0.14 * mag,
          10.5,
        );
      }
      const enterX = stepDelta > 0 ? 0.82 : 0.18;
      for (const ny of [0.3, 0.7]) {
        fluid.splat(
          enterX,
          ny,
          dir * mag * 0.46,
          (ny < 0.5 ? -1 : 1) * 0.12 * mag,
          0.2 * mag,
          0.2 * mag,
          11,
        );
      }
    } else {
      pendingRailDelta = 0;
    }

    if (Math.abs(pendingBodyDelta) > 0.25) {
      const stepDelta = pendingBodyDelta * impulseDrain;
      pendingBodyDelta -= stepDelta;
      const vyDir = -Math.sign(stepDelta);
      const mag = clampNum(Math.abs(stepDelta) / 130, 0.04, 0.7);
      for (const nx of [0.32, 0.68]) {
        fluid.splat(
          nx,
          0.5,
          0,
          vyDir * mag * 0.28,
          0.13 * mag,
          0.14 * mag,
          11,
        );
      }
    } else {
      pendingBodyDelta = 0;
    }

    fluid.step(dt);
    uploadFluidTexture();
    drawFrame();
    rafId = requestAnimationFrame(tick);
  };

  const ensureLoop = () => {
    if (prefersReducedMotion || !warmedUp || !isActive || failed || rafId) {
      return;
    }
    lastFrameTime = 0;
    rafId = requestAnimationFrame(tick);
  };

  let preparation;
  const warmUp = ({ background = false } = {}) => {
    if (warmedUp || failed || gl?.isContextLost()) return;
    preparation ??= prepareShader();
    let step = preparation.next();
    while (!background && !step.done) step = preparation.next();
    if (!step.done) {
      queueWarmUp();
      return;
    }
    preparation = null;
    if (!step.value) {
      delete stage.dataset.anybgShaderState;
      return;
    }
    warmedUp = true;
    if (drawFrame()) {
      stage.dataset.anybgShaderState = "ready";
    }
    ensureLoop();
    runWhenIdle(bakeRemainingPatterns);
  };

  const queueWarmUp = () => {
    const advance = () => warmUp({ background: true });
    if (typeof requestIdleCallback === "function") runWhenIdle(advance);
    else requestAnimationFrame(advance);
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopLoop();
    preparation = null;
    warmedUp = false;
    delete stage.dataset.anybgShaderState;
  });

  canvas.addEventListener("webglcontextrestored", () => {
    failed = false;
    warmUp();
  });

  if (typeof IntersectionObserver === "function") {
    const scrollRoot =
      document.body && getComputedStyle(document.body).overflowY !== "visible"
        ? document.body
        : null;
    const prewarmObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          prewarmObserver.disconnect();
          queueWarmUp();
        }
      },
      { root: scrollRoot, rootMargin: "900px 0px" },
    );
    prewarmObserver.observe(stage);
  }

  observeGraphicActivity(stage, (active) => {
    isActive = active;
    if (active) {
      warmUp();
      ensureLoop();
    } else {
      stopLoop();
    }
  });

  if (typeof ResizeObserver === "function") {
    const resizeObserver = new ResizeObserver(() => {
      if (warmedUp && prefersReducedMotion) {
        drawFrame();
      }
    });
    resizeObserver.observe(stage);
  }

  if (rail) {
    // Allow initial centering rAF to settle without injecting a startup gust
    window.requestAnimationFrame(() => {
      prevRailScrollLeft = rail.scrollLeft;
      railScrollArmed = true;
    });
    rail.addEventListener(
      "scroll",
      () => {
        const nextLeft = rail.scrollLeft;
        scrollTarget = nextLeft * 0.15;
        if (railScrollArmed && !prefersReducedMotion) {
          const delta = nextLeft - prevRailScrollLeft;
          if (Math.abs(delta) > 0.5) {
            pendingRailDelta = clampNum(pendingRailDelta + delta, -480, 480);
          }
        }
        prevRailScrollLeft = nextLeft;
        if (prefersReducedMotion && warmedUp) {
          scrollPhase = scrollTarget;
          drawFrame();
        }
      },
      { passive: true },
    );
  }

  if (document.body) {
    document.body.addEventListener(
      "scroll",
      () => {
        const nextTop = document.body.scrollTop;
        const delta = nextTop - prevBodyScrollTop;
        prevBodyScrollTop = nextTop;
        if (!isActive || prefersReducedMotion || Math.abs(delta) < 0.5) return;
        pendingBodyDelta = clampNum(pendingBodyDelta + delta, -480, 480);
      },
      { passive: true },
    );
  }

  stage.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = clampNum((event.clientX - rect.left) / rect.width, 0, 1);
    const ny = clampNum((event.clientY - rect.top) / rect.height, 0, 1);
    pointerTargetX = nx;
    pointerTargetY = 1 - ny;
    pointerStrengthTarget = 1;
  });

  stage.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    pointerStrengthTarget = 0;
  });

  motionAnimations.setAnybgPattern = (key) => {
    const nextIndex = patternOrder.indexOf(key);
    if (nextIndex === -1) return;
    warmUp();
    if (prefersReducedMotion || !warmedUp) {
      if (warmedUp && !ensurePattern(nextIndex)) return;
      currentIndex = nextIndex;
      targetIndex = nextIndex;
      if (warmedUp) drawFrame();
      return;
    }
    const isTransitioning = currentIndex !== targetIndex;
    if (isTransitioning) queuedIndex = nextIndex === targetIndex ? null : nextIndex;
    else startTransition(nextIndex);
    // Gentle sweeping wave pulse on pattern switch
    fluid.splat(0.3, 0.5, 0.32, -0.1, 0.2, 0.22, 10.5);
    fluid.splat(0.7, 0.5, 0.32, 0.1, 0.2, 0.22, 10.5);
    ensureLoop();
  };

  motionAnimations.syncAnybgSurface = () => {
    if (!warmedUp) return;
    updateSurfaceColors();
    if (prefersReducedMotion) drawFrame();
  };
}

initAnybgShader();
