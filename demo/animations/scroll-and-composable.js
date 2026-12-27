function initScrollAwareGraphic() {
  const rows = document.querySelector(".scroll-aware-rows");
  const topFade = document.querySelector(".scroll-aware-top-fade");
  const bottomFade = document.querySelector(".scroll-aware-bottom-fade");
  const thumb = document.querySelector(".scroll-aware-thumb");
  if (!rows || !topFade || !bottomFade || !thumb) return;

  const duration = 8200;
  const sampleCount = 96;
  const holdStart = 0.08;
  const travelEnd = 0.66;
  const holdEnd = 0.78;
  const smoothstep = (value) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
  };
  const scrollProgressAt = (time) => {
    if (time < holdStart) return 0;
    if (time < travelEnd)
      return smoothstep((time - holdStart) / (travelEnd - holdStart));
    if (time < holdEnd) return 1;
    return 1 - smoothstep((time - holdEnd) / (1 - holdEnd));
  };
  const frames = Array.from({ length: sampleCount + 1 }, (_, index) => {
    const offset = index / sampleCount;
    const progress = scrollProgressAt(offset);
    return {
      offset,
      rowsY: -78 * progress,
      thumbY: 82 * progress,
      topFade: smoothstep(progress / 0.22),
      bottomFade: 1 - 0.75 * smoothstep(Math.max(0, progress - 0.74) / 0.26),
    };
  });
  const animateProgress = (element, keyframes) =>
    element.animate(keyframes, {
      duration,
      easing: "linear",
      iterations: Infinity,
    });

  const animations = [
    animateProgress(
      rows,
      frames.map((frame) => ({
        offset: frame.offset,
        transform: `translate3d(0, ${frame.rowsY.toFixed(3)}px, 0)`,
      })),
    ),
    animateProgress(
      thumb,
      frames.map((frame) => ({
        offset: frame.offset,
        transform: `translate3d(0, ${frame.thumbY.toFixed(3)}px, 0)`,
      })),
    ),
    animateProgress(
      topFade,
      frames.map((frame) => ({
        offset: frame.offset,
        opacity: frame.topFade.toFixed(3),
      })),
    ),
    animateProgress(
      bottomFade,
      frames.map((frame) => ({
        offset: frame.offset,
        opacity: frame.bottomFade.toFixed(3),
      })),
    ),
  ];

  observeGraphicActivity(rows.closest("svg") ?? rows, (active) => {
    for (const animation of animations) {
      if (active) animation.play();
      else animation.pause();
    }
  });
}

function initComposableGraphic() {
  const tokens = {
    l2p: document.querySelector(".kin-l2p"),
    range: document.querySelector(".kin-s-range"),
    r: document.querySelector(".kin-s-r"),
    size: document.querySelector(".kin-s-size"),
    t: document.querySelector(".kin-s-t"),
    x: document.querySelector(".kin-s-x"),
    xy: document.querySelector(".kin-s-xy"),
    y: document.querySelector(".kin-s-y"),
  };
  if (Object.values(tokens).some((token) => !token)) return;

  const setToken = (token, opacity, y, blur) => {
    token.style.opacity = String(opacity);
    token.style.transform = `translate3d(0, ${y}px, 0)`;
    setNumber(token, "--kin-blur", blur);
  };
  const show = (token, fromY = 11) => {
    setToken(token, 0, fromY, 6);
    return finish(
      animate(token, { opacity: 1, y: 0, "--kin-blur": 0 }, spring.token),
    );
  };
  const hide = (token, toY = -11) =>
    finish(
      animate(token, { opacity: 0, y: toY, "--kin-blur": 6 }, spring.token),
    );
  const together = (actions) => Promise.all(actions);

  for (const token of Object.values(tokens)) {
    setToken(token, 0, 11, 6);
  }
  setToken(tokens.y, 1, 0, 0);

  let isActive = true;
  let resumeGate = null;
  observeGraphicActivity(
    tokens.y.closest(".feature-graphic-composable") ?? tokens.y,
    (active) => {
      isActive = active;
      if (active && resumeGate) {
        const resolve = resumeGate;
        resumeGate = null;
        resolve();
      }
    },
  );
  const waitUntilActive = () => {
    if (isActive) return Promise.resolve();
    return new Promise((resolve) => {
      resumeGate = resolve;
    });
  };
  const pauseAwareStep = async (delayMs, run) => {
    await waitUntilActive();
    await sleep(delayMs);
    await waitUntilActive();
    await run();
  };

  const loop = async () => {
    while (true) {
      await pauseAwareStep(1100, () =>
        together([hide(tokens.y), show(tokens.xy)]),
      );
      await pauseAwareStep(950, () =>
        together([
          hide(tokens.xy),
          show(tokens.t),
          show(tokens.l2p, 14),
          show(tokens.r, 14),
        ]),
      );
      await pauseAwareStep(1100, () =>
        together([hide(tokens.r), show(tokens.range)]),
      );
      await pauseAwareStep(950, () =>
        together([
          hide(tokens.t),
          show(tokens.x),
          hide(tokens.range),
          show(tokens.size),
        ]),
      );
      await pauseAwareStep(1150, () =>
        together([
          hide(tokens.x),
          show(tokens.y),
          hide(tokens.l2p, 14),
          hide(tokens.size, 14),
        ]),
      );
    }
  };
  void loop();
}

const blurGraphic = document.querySelector(".feature-graphic-blur");
if (blurGraphic) {
  observeGraphicActivity(blurGraphic, (active) => {
    blurGraphic.style.setProperty("--ring-play-state", active ? "running" : "paused");
  });
}

if (!prefersReducedMotion) {
  initScrollAwareGraphic();
  initComposableGraphic();
}
