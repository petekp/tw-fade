const FADE_EDGE_BLUR = "blur(3px)";
const FADE_EDGE_MIN_RAMP_PX = 56;

// Moves one gradient mask across the whole changed run of text, the way fade-x
// crosses a scroller.
function sweepFadeEdge(boxes, { rects, duration, animate }, { entering, quick }) {
  const left = Math.min(...rects.map((rect) => rect.left));
  const right = Math.max(...rects.map((rect) => rect.right));
  const width = right - left + 8;
  const ramp = Math.max(FADE_EDGE_MIN_RAMP_PX, width * 0.9);
  const faded = quick ? "#0009" : "transparent";
  const [behind, ahead] = entering ? ["#000", faded] : [faded, "#000"];
  const mask = {
    maskImage: `linear-gradient(to right, ${behind} ${width}px, ${ahead} ${width + ramp}px)`,
    maskSize: `${width * 2 + ramp}px 100%`,
    maskRepeat: "no-repeat",
  };
  const timing = entering
    ? { duration, delay: quick ? 0 : duration * 0.12, easing: "cubic-bezier(0.3, 0, 0.2, 1)", fill: "backwards" }
    : { duration: duration * 0.45, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "both" };
  return boxes.map((box, index) => {
    const offset = rects[index].left - left;
    const start = { ...mask, maskPosition: `${-(width + ramp) - offset}px 0` };
    const end = { ...mask, maskPosition: `${-offset}px 0` };
    if (!quick) {
      start.filter = entering ? FADE_EDGE_BLUR : "blur(0px)";
      end.filter = entering ? "blur(0px)" : FADE_EDGE_BLUR;
    }
    return animate(box, [start, end], timing);
  });
}

function fadeEdgePlugin(quick) {
  return {
    ...window.Torph.classic(),
    name: "fade-edge",
    runs: {
      claim: () => true,
      enter: (boxes, context) => sweepFadeEdge(boxes, context, { entering: true, quick }),
      exit: quick ? () => [] : (boxes, context) => sweepFadeEdge(boxes, context, { entering: false }),
    },
  };
}

function accentGlowPlugin() {
  const enter = (box) => {
    const accent = getComputedStyle(box).getPropertyValue("--demo-accent-text").trim();
    return [
      box.animate([{ color: accent }, { color: accent, offset: 0.35 }, {}], {
        duration: 1700,
        easing: "ease-out",
      }),
    ];
  };
  return { name: "accent-glow", decorate: { "*": { enter } } };
}

function createFadeEdgeMorph(element, { quick = false } = {}) {
  const plugins = [window.Torph.tokens(), fadeEdgePlugin(quick)];
  if (!quick) plugins.push(accentGlowPlugin());
  return new window.Torph.TextMorph({
    element,
    duration: quick ? 140 : 800,
    plugins,
  });
}
