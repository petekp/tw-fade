const colorSlider = document.querySelector("[data-color-slider]");
const colorSliderInput = colorSlider?.querySelector("input");
const colorSliderThumb = colorSlider?.querySelector("[data-color-slider-thumb]");
const COLOR_STOPS = [
  { surface: "graphite", accent: "coral" },
  { surface: "cobalt", accent: "amber" },
  { surface: "berry", accent: "cyan" },
  { surface: "pine", accent: "rose" },
];
const PALETTE_NAMES = [
  [0, "Lava Field"],
  [25, "Campfire"],
  [50, "Meteor Shower"],
  [75, "Harvest Moon"],
  [115, "Foxfire"],
  [140, "Aurora"],
  [165, "Sea Glass"],
  [190, "Moon Jelly"],
  [210, "Kingfisher"],
  [250, "Wild Iris"],
  [270, "Foxglove"],
  [290, "Camellia"],
  [315, "Salmon Run"],
  [345, "Sunbreak"],
];
const COLOR_STOP_GAP = 100;
const COLOR_SNAP_DISTANCE = 10;
const COLOR_TRACK_LIGHTNESS = 68;
const COLOR_TOKENS = [
  "--demo-swatch",
  "--demo-page-bg",
  "--demo-panel-bg",
  "--demo-panel-strong",
  "--demo-panel-soft",
  "--demo-control-bg",
  "--demo-control-active",
  "--demo-border",
  "--demo-border-strong",
  "--demo-focus",
  "--demo-text-strong",
  "--demo-text-primary",
  "--demo-text-muted",
  "--demo-text-subtle",
  "--demo-accent-text",
  "--demo-accent-text-strong",
  "--demo-selection-bg",
  "--demo-selection-text",
  "--demo-warning-text",
  "--demo-warning-text-strong",
];
const SURFACE_NAMES = [
  [20, "Garnet"], [50, "Umber"], [80, "Bronze"], [110, "Olive"], [140, "Moss"], [170, "Pine"],
  [200, "Teal"], [235, "Navy"], [265, "Cobalt"], [300, "Violet"], [325, "Plum"], [350, "Berry"],
];
const ACCENT_NAMES = [
  [13, "rose"], [33, "coral"], [58, "orange"], [91, "amber"], [125, "lime"], [150, "green"],
  [178, "mint"], [207, "cyan"], [240, "sky"], [268, "periwinkle"], [300, "violet"], [335, "pink"],
];
const colorPresets = colorSlider ? readColorPresets() : null;
let isDraggingColor = false;
let colorFaviconTimer = 0;

function parseOklch(value) {
  const match = value.match(/^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/);
  if (!match) return null;
  const [lightness, chroma, hue, alpha = 1] = match.slice(1).map((part) => part && Number(part));
  return { lightness, chroma, hue, alpha };
}

// theme.css owns the preset colors. Returns null where the browser falls back
// to its rgb() values; the slider then steps between the presets.
function readColorPresets() {
  const probe = document.createElement("div");
  probe.hidden = true;
  document.body.append(probe);
  const presets = COLOR_STOPS.map(({ surface }) => {
    probe.dataset.surface = surface;
    const styles = getComputedStyle(probe);
    return Object.fromEntries(
      COLOR_TOKENS.map((token) => [token, parseOklch(styles.getPropertyValue(token).trim())]),
    );
  });
  probe.remove();
  return presets.every((preset) => Object.values(preset).every(Boolean)) ? presets : null;
}

function isInDisplayP3({ lightness, chroma, hue }) {
  const angle = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(angle);
  const b = chroma * Math.sin(angle);
  const l = (lightness / 100 + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness / 100 - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness / 100 - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    3.1277689 * l - 2.2571358 * m + 0.1293669 * s,
    -1.0910090 * l + 2.4133317 * m - 0.3223227 * s,
    -0.0260108 * l - 0.5080414 * m + 1.5340522 * s,
  ].every((channel) => channel >= -0.0005 && channel <= 1.0005);
}

// Browsers clip a color that is too vivid for the screen, which shifts its hue.
// Lowering the chroma instead keeps the hue and lightness.
function fitToDisplayP3(color) {
  if (isInDisplayP3(color)) return color;
  let inside = 0;
  let outside = color.chroma;
  for (let step = 0; step < 12; step++) {
    const chroma = (inside + outside) / 2;
    if (isInDisplayP3({ ...color, chroma })) inside = chroma;
    else outside = chroma;
  }
  return { ...color, chroma: inside };
}

// Hue always turns the same way, so the page color and the accent travel round
// the wheel together and stay far apart.
function mixOklch(from, to, amount) {
  const mix = (a, b) => a + (b - a) * amount;
  const fromHue = from.chroma === 0 ? to.hue : from.hue;
  const turn = (to.hue - fromHue + 360) % 360;
  return {
    lightness: mix(from.lightness, to.lightness),
    chroma: mix(from.chroma, to.chroma),
    hue: (fromHue + turn * amount) % 360,
    alpha: mix(from.alpha, to.alpha),
  };
}

function formatOklch({ lightness, chroma, hue, alpha }) {
  return `oklch(${lightness.toFixed(3)}% ${chroma.toFixed(4)} ${hue.toFixed(2)} / ${alpha.toFixed(3)})`;
}

function colorAt(position, token) {
  const index = Math.floor(position / COLOR_STOP_GAP);
  const from = colorPresets[index];
  // Past pine, the colors head back towards cobalt.
  const to = colorPresets[index + 1] ?? colorPresets[1];
  const mixed = mixOklch(from[token], to[token], (position % COLOR_STOP_GAP) / COLOR_STOP_GAP);
  return fitToDisplayP3(mixed);
}

function nearestColorStop(position) {
  const index = Math.min(COLOR_STOPS.length - 1, Math.round(position / COLOR_STOP_GAP));
  return { ...COLOR_STOPS[index], position: index * COLOR_STOP_GAP };
}

function paletteName(position) {
  const [, name] = PALETTE_NAMES.findLast(([start]) => start <= position);
  return name;
}

function nameHue(hue, names) {
  const distance = (other) => Math.abs(((hue - other + 540) % 360) - 180);
  return names.reduce((best, entry) => (distance(entry[0]) < distance(best[0]) ? entry : best))[1];
}

function colorPairName(position) {
  if (!colorPresets) {
    const { surface, accent } = nearestColorStop(position);
    return `${surface} and ${accent}`;
  }
  const page = colorAt(position, "--demo-page-bg");
  const accent = colorAt(position, "--demo-accent-text");
  const surfaceName = page.chroma < 0.012 ? "Graphite" : nameHue(page.hue, SURFACE_NAMES);
  return `${surfaceName} and ${nameHue(accent.hue, ACCENT_NAMES)}`;
}

function updatePaletteLabel(position) {
  const name = paletteName(position);
  const colors = colorPairName(position).toLowerCase();
  colorSliderInput.setAttribute("aria-valuetext", `${name}, ${colors}`);
  return name;
}

function setColorPosition(position) {
  const root = document.documentElement;
  const stop = nearestColorStop(position);
  const isPreset = !colorPresets || stop.position === position;
  root.dataset.surface = stop.surface;
  for (const token of COLOR_TOKENS) {
    if (isPreset) root.style.removeProperty(token);
    else root.style.setProperty(token, formatOklch(colorAt(position, token)));
  }
  const name = updatePaletteLabel(position);
  colorSlider.style.setProperty("--color-progress", String(position / Number(colorSliderInput.max)));
  window.demoAnimations?.syncAnybgSurface?.();
  window.demoAnimations?.syncSwellSurface?.();
  clearTimeout(colorFaviconTimer);
  colorFaviconTimer = setTimeout(updateThemeFavicon, 120);
  return name;
}

function paintColorTrack() {
  const hues = [];
  for (let position = 0; position <= Number(colorSliderInput.max); position += 10) {
    const color = { ...colorAt(position, "--demo-swatch"), lightness: COLOR_TRACK_LIGHTNESS };
    hues.push(formatOklch(fitToDisplayP3(color)));
  }
  colorSlider.style.setProperty("--color-track-hues", hues.join(", "));
}

function updateColorSlider(position, snap) {
  const stop = nearestColorStop(position);
  const nearPreset = Math.abs(stop.position - position) <= COLOR_SNAP_DISTANCE;
  const previous = colorSliderInput.valueAsNumber;
  colorSliderInput.valueAsNumber = snap && nearPreset ? stop.position : position;
  const value = colorSliderInput.valueAsNumber;
  colorSlider.toggleAttribute("data-preset", value === stop.position);
  if (value === previous && colorSlider.hasAttribute("data-adjusting")) return;
  showPaletteCaption(colorSliderThumb, setColorPosition(value));
}

if (colorSlider) {
  const spacing = (100 * COLOR_STOP_GAP) / Number(colorSliderInput.max);
  colorSlider.style.setProperty("--color-stop-spacing", `${spacing}%`);
  if (colorPresets) paintColorTrack();
  else colorSliderInput.step = String(COLOR_STOP_GAP);
  updatePaletteLabel(colorSliderInput.valueAsNumber);

  colorSliderInput.addEventListener("pointerdown", () => {
    isDraggingColor = true;
  });
  for (const type of ["pointerup", "pointercancel", "change"]) {
    colorSliderInput.addEventListener(type, () => {
      isDraggingColor = false;
    });
  }
  colorSliderInput.addEventListener("input", () => {
    updateColorSlider(colorSliderInput.valueAsNumber, isDraggingColor);
  });
}
