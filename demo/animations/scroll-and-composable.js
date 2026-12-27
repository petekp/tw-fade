function observeFeatureMotion(element, onChange) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let visible = false;
  const update = () => onChange(visible && !reduced.matches, reduced.matches);
  observeGraphicActivity(element, (active) => {
    visible = active;
    update();
  });
  reduced.addEventListener("change", update);
}

function runFeatureTimeline(selector, createAnimations) {
  const svg = document.querySelector(selector);
  if (!svg) return;
  let animations;
  observeFeatureMotion(svg, (active, reduced) => {
    if (active) animations ??= createAnimations(svg);
    for (const animation of animations ?? []) {
      if (reduced) animation.cancel();
      else if (active) animation.play();
      else animation.pause();
    }
  });
}

function featureEase(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function springResponse(time, decay, frequency) {
  const phase = frequency * time;
  return 1 - Math.exp(-decay * time) *
    (Math.cos(phase) + (decay / frequency) * Math.sin(phase));
}

function scrollAwareAnimations(svg) {
  const rows = svg.querySelector(".scroll-aware-rows");
  const thumb = svg.querySelector(".scroll-aware-thumb");
  const viewport = svg.querySelector("mask");
  const padding = rows.firstElementChild.y.baseVal.value - viewport.y.baseVal.value;
  const last = rows.lastElementChild;
  const contentEnd = last.y.baseVal.value + last.height.baseVal.value + padding;
  const travel = contentEnd - viewport.y.baseVal.value - viewport.height.baseVal.value;
  const track = svg.querySelector(".scroll-aware-scrollbar-track");
  const thumbTravel = track.height.baseVal.value - thumb.height.baseVal.value;
  const poses = [{ offset: 0, y: 0, pressure: 0 }];
  const spring = (t) => springResponse(t, 6.2, 5.4);
  const springEnd = spring(1);

  function flick(start, end, from, to) {
    const steps = Math.round((end - start) * 200);
    const stops = [0, padding, travel - padding, travel];
    if (to < from) stops.reverse();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const offset = start + (end - start) * t;
      const y = from + (to - from) * (spring(t) / springEnd);
      const pressure = featureEase(t / 0.14) * (1 - featureEase((t - 0.19) / 0.64));
      const previous = poses.at(-1);
      for (const stop of stops) {
        if ((previous.y - stop) * (y - stop) >= 0) continue;
        const fraction = (stop - previous.y) / (y - previous.y);
        poses.push({
          offset: previous.offset + fraction * (offset - previous.offset),
          y: stop,
          pressure: previous.pressure + fraction * (pressure - previous.pressure),
        });
      }
      poses.push({ offset, y, pressure });
    }
  }

  flick(0.08, 0.52, 0, travel);
  flick(0.60, 0.99, travel, 0);
  poses.push({ offset: 1, y: 0, pressure: 0 });
  const animatePoses = (element, keyframe) =>
    element.animate(poses.map((pose) => ({ offset: pose.offset, ...keyframe(pose) })), {
      duration: 8200,
      iterations: Infinity,
    });
  return [
    animatePoses(rows, ({ y }) => ({ transform: `translateY(${-y}px)` })),
    animatePoses(thumb, ({ y, pressure }) => {
      const progress = Math.max(0, Math.min(1, y / travel));
      return { transform: `translateY(${thumbTravel * progress}px) scaleX(${1 + pressure * 0.26})` };
    }),
    animatePoses(svg.querySelector(".scroll-aware-reveal-top"), ({ y }) => ({
      opacity: 1 - featureEase(y / padding),
    })),
    animatePoses(svg.querySelector(".scroll-aware-reveal-bottom"), ({ y }) => ({
      opacity: 1 - featureEase((travel - y) / padding),
    })),
  ];
}

function composableAnimations(svg) {
  const [first, second] = svg.querySelectorAll(".kin-line");
  const duration = 9100;
  const animations = [];
  const play = (element, frames, start = 0) => {
    const keyframes = frames.map(({ time, ...style }) => ({ offset: time / duration, ...style }));
    animations.push(element.animate(keyframes, { duration, iterations: Infinity, delay: start - duration }));
  };
  const arrive = (t) => 1 - (1 - t) ** 4 * (1 + 4 * t);
  const sample = (start, length, frame) => Array.from({ length: 25 }, (_, index) => {
    const t = index / 24;
    return { time: start + length * t, ...frame(t) };
  });
  const translate = (y) => `translateY(${y}px)`;
  const showTop = 1150;
  const addLine = 2560;
  const showTravel = 4440;
  const showX = 6300;
  const showSize = showX + 75;
  const removeLine = 8260;
  const lineGone = removeLine + 260;

  for (const [line, idle, paired] of [[first, 95, 78], [second, 125, 112]]) {
    const position = (t) => ({ transform: translate(idle + (paired - idle) * t) });
    play(line, [
      { time: 0, ...position(0) },
      ...sample(addLine, 500, (t) => position(arrive(t))),
      ...sample(removeLine, 430, (t) => position(1 - arrive(t))),
      { time: duration, ...position(0) },
    ]);
  }
  play(second, [
    { time: 0, opacity: 0 }, { time: addLine + 60, opacity: 0 },
    { time: addLine + 255, opacity: 1 }, { time: removeLine, opacity: 1 },
    { time: lineGone, opacity: 0 }, { time: duration, opacity: 0 },
  ]);

  const lettersIn = sample(0, 350, (t) => ({
    opacity: arrive(Math.min(1, t * 1.2)),
    transform: translate(t === 1 ? 0 : 10 * (1 - springResponse(t, 6.3, 5.2))),
  }));
  function cascade(word, startTime, endTime, firstLetterDelay = 80) {
    const text = word.firstElementChild;
    const x = text.x.baseVal.getItem(0).value;
    const letters = Array.from(text.textContent, (value, i) => {
      const letter = text.cloneNode(false);
      letter.textContent = value;
      letter.setAttribute("x", x + 14.2 * i);
      return letter;
    });
    word.replaceChildren(...letters);
    const exit = endTime - startTime;
    play(word, [
      { time: 0, opacity: 1, transform: translate(0) },
      { time: exit, opacity: 1, transform: translate(0) },
      { time: exit + 115, opacity: 0, transform: translate(-6) },
      { time: duration, opacity: 0, transform: translate(-6) },
    ], startTime);
    letters.forEach((letter, i) => {
      const delay = firstLetterDelay + i * 17;
      play(letter, [
        { time: 0, opacity: 0, transform: translate(10) },
        ...lettersIn.map((frame) => ({ ...frame, time: delay + frame.time })),
        { time: duration, opacity: 1, transform: translate(0) },
      ], startTime);
    });
  }
  const [y, top, end, x] = first.querySelectorAll(".kin-tok");
  const [start, travel, size] = second.querySelectorAll(".kin-tok");
  cascade(y, removeLine, duration + showTop);
  cascade(top, showTop, addLine);
  cascade(end, addLine, showX);
  cascade(x, showX, removeLine);
  cascade(start, addLine + 75, showTravel, 15);
  cascade(travel, showTravel, showSize);
  cascade(size, showSize, lineGone);
  return animations;
}

const blurGraphic = document.querySelector(".feature-graphic-blur");
if (blurGraphic) {
  observeGraphicActivity(blurGraphic, (active) => {
    blurGraphic.style.setProperty("--ring-play-state", active ? "running" : "paused");
  });
}

runFeatureTimeline(".feature-graphic-scroll svg", scrollAwareAnimations);
runFeatureTimeline(".feature-graphic-compose svg", composableAnimations);
