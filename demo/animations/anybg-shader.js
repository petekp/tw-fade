function initAnybgShader() {
  const stage = document.querySelector("[data-anybg-stage]");
  const canvas = stage?.querySelector("[data-anybg-shader]");
  const rail = stage?.querySelector('[data-demo="anybg"]');
  if (!stage || !canvas) return;

  const patternOrder = ["seigaiha", "asanoha", "star8cross", "hexweave"];
  const patternTexSizes = {
    seigaiha: [512, 256],
    asanoha: [256, 512],
    star8cross: [512, 512],
    hexweave: [256, 512],
  };

  const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const fluid = createAnybgFluidSolver(128, 64);
  const readCssColor = createAnybgColorReader();

  let gl = null;
  let program = null;
  let uniforms = null;
  let vertexBuffer = null;
  let textures = [];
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
        ?.getAttribute("data-anybg-pattern") || "seigaiha",
    ),
  );
  let targetIndex = currentIndex;
  let transitionProgress = 0;
  let transitionStart = 0;
  const transitionDuration = 560;

  let scrollPhase = 0;
  let scrollTarget = 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  let pointerTargetX = 0.5;
  let pointerTargetY = 0.5;
  let pointerStrength = 0;
  let pointerStrengthTarget = 0;

  let hasPrevPointer = false;
  let prevPtrNx = 0.5;
  let prevPtrNy = 0.5;
  let swirlParity = 1;

  let prevRailScrollLeft = rail ? rail.scrollLeft : 0;
  let railScrollArmed = false;
  let prevBodyScrollTop = document.body ? document.body.scrollTop : 0;

  let accent = readCssColor("--demo-accent-text", "#ff7761");
  let accentTarget = accent.slice();
  let secondary = readCssColor("--demo-warning-text", "#fde68a");
  let secondaryTarget = secondary.slice();
  let highlight = readCssColor("--demo-accent-text-strong", "#ffd3ca");
  let highlightTarget = highlight.slice();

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
    }
  };

  const easeInOutCubic = (x) =>
    x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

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

  const drawFrame = () => {
    if (
      !gl ||
      !program ||
      !fluidTexture ||
      gl.isContextLost() ||
      textures.length !== patternOrder.length
    ) {
      return false;
    }

    updateCanvasSize();
    gl.viewport(0, 0, canvasWidth, canvasHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);

    const fromAsset = textures[currentIndex];
    const toAsset = textures[targetIndex];
    const easedMix =
      currentIndex === targetIndex ? 0 : easeInOutCubic(transitionProgress);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fromAsset.texture);
    gl.uniform1i(uniforms.uTexFrom, 0);
    gl.uniform2f(
      uniforms.uTileFrom,
      fromAsset.tileSize[0],
      fromAsset.tileSize[1],
    );

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, toAsset.texture);
    gl.uniform1i(uniforms.uTexTo, 1);
    gl.uniform2f(uniforms.uTileTo, toAsset.tileSize[0], toAsset.tileSize[1]);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, fluidTexture);
    gl.uniform1i(uniforms.uFluidTex, 2);

    gl.uniform2f(uniforms.uResolution, canvasWidth, canvasHeight);
    gl.uniform1f(uniforms.uDpr, canvasDpr);
    gl.uniform1f(uniforms.uTime, elapsedTime);
    gl.uniform1f(uniforms.uScroll, scrollPhase);
    gl.uniform2f(uniforms.uPointer, pointerX, pointerY);
    gl.uniform1f(uniforms.uPointerStrength, pointerStrength);
    gl.uniform3f(uniforms.uAccent, accent[0], accent[1], accent[2]);
    gl.uniform3f(uniforms.uSecondary, secondary[0], secondary[1], secondary[2]);
    gl.uniform3f(uniforms.uHighlight, highlight[0], highlight[1], highlight[2]);
    gl.uniform1i(uniforms.uEffectFrom, currentIndex);
    gl.uniform1i(uniforms.uEffectTo, targetIndex);
    gl.uniform1f(uniforms.uMix, easedMix);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };

  const initContext = () => {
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

      program = createAnybgProgram(
        gl,
        ANYBG_VERTEX_SOURCE,
        ANYBG_FRAGMENT_SOURCE,
      );
      if (!program) {
        failed = true;
        return false;
      }

      vertexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 3, -1, -1, 3]),
        gl.STATIC_DRAW,
      );
      const posLoc = gl.getAttribLocation(program, "aPos");
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      uniforms = {
        uResolution: gl.getUniformLocation(program, "uResolution"),
        uDpr: gl.getUniformLocation(program, "uDpr"),
        uTime: gl.getUniformLocation(program, "uTime"),
        uScroll: gl.getUniformLocation(program, "uScroll"),
        uPointer: gl.getUniformLocation(program, "uPointer"),
        uPointerStrength: gl.getUniformLocation(program, "uPointerStrength"),
        uAccent: gl.getUniformLocation(program, "uAccent"),
        uSecondary: gl.getUniformLocation(program, "uSecondary"),
        uHighlight: gl.getUniformLocation(program, "uHighlight"),
        uEffectFrom: gl.getUniformLocation(program, "uEffectFrom"),
        uEffectTo: gl.getUniformLocation(program, "uEffectTo"),
        uMix: gl.getUniformLocation(program, "uMix"),
        uTexFrom: gl.getUniformLocation(program, "uTexFrom"),
        uTexTo: gl.getUniformLocation(program, "uTexTo"),
        uFluidTex: gl.getUniformLocation(program, "uFluidTex"),
        uTileFrom: gl.getUniformLocation(program, "uTileFrom"),
        uTileTo: gl.getUniformLocation(program, "uTileTo"),
      };

      textures = [];
      for (const key of patternOrder) {
        const baked = bakeAnybgPatternTexture(
          stage,
          gl,
          key,
          patternTexSizes[key],
        );
        if (!baked) {
          failed = true;
          return false;
        }
        textures.push(baked);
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

      // Seed an expressive initial fluid field before the first frame
      for (let s = 0; s < 45; s++) {
        fluid.step(1 / 60);
      }
      uploadFluidTexture();

      return true;
    } catch {
      failed = true;
      return false;
    }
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
    elapsedTime += dt / 3;

    const damp = 1 - Math.exp(-8 * dt);
    scrollPhase += (scrollTarget - scrollPhase) * damp;
    pointerX += (pointerTargetX - pointerX) * damp;
    pointerY += (pointerTargetY - pointerY) * damp;
    pointerStrength += (pointerStrengthTarget - pointerStrength) * damp;

    const colorDamp = 1 - Math.exp(-10 * dt);
    for (let i = 0; i < 3; i++) {
      accent[i] += (accentTarget[i] - accent[i]) * colorDamp;
      secondary[i] += (secondaryTarget[i] - secondary[i]) * colorDamp;
      highlight[i] += (highlightTarget[i] - highlight[i]) * colorDamp;
    }

    if (currentIndex !== targetIndex) {
      if (!transitionStart) transitionStart = now;
      transitionProgress = Math.min(
        1,
        (now - transitionStart) / transitionDuration,
      );
      if (transitionProgress >= 1) {
        currentIndex = targetIndex;
        transitionProgress = 0;
        transitionStart = 0;
      }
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

  const warmUp = () => {
    if (warmedUp || failed) return;
    if (!initContext()) {
      delete stage.dataset.anybgShaderState;
      return;
    }
    warmedUp = true;
    if (drawFrame()) {
      stage.dataset.anybgShaderState = "ready";
    }
    ensureLoop();
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopLoop();
    warmedUp = false;
    delete stage.dataset.anybgShaderState;
  });

  canvas.addEventListener("webglcontextrestored", () => {
    failed = false;
    warmUp();
  });

  // Seamless pre-warming: pre-viewport observer, idle callback, or immediate interaction.
  if (typeof IntersectionObserver === "function") {
    const scrollRoot =
      document.body && getComputedStyle(document.body).overflowY !== "visible"
        ? document.body
        : null;
    const prewarmObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          prewarmObserver.disconnect();
          warmUp();
        }
      },
      { root: scrollRoot, rootMargin: "900px 0px" },
    );
    prewarmObserver.observe(stage);
  }

  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => warmUp(), { timeout: 1200 });
  } else {
    window.setTimeout(() => warmUp(), 450);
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
        scrollTarget = nextLeft * 0.22;
        if (railScrollArmed && !prefersReducedMotion) {
          const delta = nextLeft - prevRailScrollLeft;
          if (Math.abs(delta) > 0.5) {
            const dir = -Math.sign(delta);
            const mag = clampNum(Math.abs(delta) / 85, 0.08, 1.25);
            // Horizontal shear across the main band
            for (const nx of [0.22, 0.42, 0.62, 0.82]) {
              fluid.splat(
                nx,
                0.5,
                dir * mag * 0.48,
                0,
                0.18 * mag,
                0.2 * mag,
                6.5,
              );
            }
            // Entering traveling wave crests & eddies above/below the words
            const enterX = delta > 0 ? 0.86 : 0.14;
            for (const ny of [0.28, 0.72]) {
              fluid.splat(
                enterX,
                ny,
                dir * mag * 0.75,
                (ny < 0.5 ? -1 : 1) * 0.22 * mag,
                0.48 * mag,
                0.39 * mag,
                7.5,
              );
            }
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
        const mag = clampNum(Math.abs(delta) / 130, 0.06, 0.95);
        const vyDir = -Math.sign(delta);
        for (const nx of [0.32, 0.68]) {
          fluid.splat(
            nx,
            0.5,
            0,
            vyDir * mag * 0.36,
            0.22 * mag,
            0.2 * mag,
            7,
          );
        }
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

    if (!prefersReducedMotion) {
      if (!hasPrevPointer) {
        hasPrevPointer = true;
        prevPtrNx = nx;
        prevPtrNy = ny;
        fluid.splat(nx, ny, 0, 0, 0.28, 0.22, 5.5);
      } else {
        const dx = nx - prevPtrNx;
        const dy = ny - prevPtrNy;
        const gridDist = Math.hypot(dx * fluid.simW, dy * fluid.simH);
        const steps = clampNum(Math.ceil(gridDist / 2), 1, 6);
        const speed = Math.hypot(dx, dy);
        const baseVx = clampNum(dx * 28, -1.9, 1.9);
        const baseVy = clampNum(dy * 18, -1.9, 1.9);
        swirlParity *= -1;
        const swirlVx = -baseVy * 0.28 * swirlParity;
        const swirlVy = baseVx * 0.28 * swirlParity;
        const waveImp = clampNum(speed * 11, 0.16, 0.68);
        const dyeAmt = clampNum(speed * 10, 0.17, 0.62);

        for (let s = 1; s <= steps; s++) {
          const frac = s / steps;
          fluid.splat(
            prevPtrNx + dx * frac,
            prevPtrNy + dy * frac,
            baseVx + swirlVx,
            baseVy + swirlVy,
            waveImp / steps,
            dyeAmt / steps,
            5.5,
          );
        }
        prevPtrNx = nx;
        prevPtrNy = ny;
      }
    }
  });

  stage.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    pointerStrengthTarget = 0;
    hasPrevPointer = false;
  });

  motionAnimations.setAnybgPattern = (key) => {
    const nextIndex = patternOrder.indexOf(key);
    if (nextIndex === -1) return;
    warmUp();
    if (prefersReducedMotion) {
      currentIndex = nextIndex;
      targetIndex = nextIndex;
      transitionProgress = 0;
      transitionStart = 0;
      if (warmedUp) drawFrame();
      return;
    }
    if (nextIndex === targetIndex) return;
    if (currentIndex !== targetIndex && transitionProgress > 0.35) {
      currentIndex = targetIndex;
    }
    targetIndex = nextIndex;
    transitionProgress = 0;
    transitionStart = 0;
    // Gentle sweeping wave pulse on pattern switch
    fluid.splat(0.28, 0.5, 0.45, -0.15, 0.36, 0.32, 8);
    fluid.splat(0.72, 0.5, 0.45, 0.15, 0.36, 0.32, 8);
    ensureLoop();
  };

  motionAnimations.syncAnybgSurface = () => {
    accentTarget = readCssColor("--demo-accent-text", "#ff7761");
    secondaryTarget = readCssColor("--demo-warning-text", "#fde68a");
    highlightTarget = readCssColor("--demo-accent-text-strong", "#ffd3ca");
    if (prefersReducedMotion && warmedUp) {
      accent = accentTarget.slice();
      secondary = secondaryTarget.slice();
      highlight = highlightTarget.slice();
      drawFrame();
    }
  };
}

initAnybgShader();
