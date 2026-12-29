const SWELL_FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 resolution;
uniform vec3 accent;
uniform float progress, narrow, extent;
uniform float spacing, bend, wavelength, compression, tilt, xOffset, yOffset;
uniform float brightness, rim, rimWidth, softness, glow, tint, focus, quiet;
uniform float rate, sweep, lightRate, phase;

float gaussian(float value) {
  return exp(-value * value);
}

float grain(vec2 pixel) {
  return fract(52.982 * fract(dot(pixel, vec2(.06711056, .00583715)))) - .5;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / resolution.x, 1. - gl_FragCoord.y / resolution.y);
  float start = min(.96, quiet + .18 * narrow);
  float contrast = .17 + .8 * smoothstep(start, 1., uv.x);
  float vertical = .318 + (uv.y - yOffset - .318) / wavelength;
  float axis = .762 - .089 * bend * cos(8.28 * (vertical - .318))
    + xOffset + (uv.y - .5) * tilt * resolution.y / resolution.x;
  float pitch = (.077 - .027 * compression * cos(6.8 * (vertical - .33)))
    * mix(1., 1.66, narrow) * spacing;
  float position = (uv.x - axis) / pitch;
  float arc = (vertical - .225) * 6.15 + .20 * position;
  float travel = progress * rate + phase;
  float displacement = .5 * extent * (sin(arc + travel) - sin(arc));
  float fold = position + displacement / pitch;

  float lit = progress * lightRate + phase;
  float crest = 1.45 + 1.35 * sin(lit * .82) * sweep;
  float edgeLight = gaussian((uv.x - focus) / .38);
  float shine = .5 + .5 * cos(9.7 * (vertical - .325) + .115 * fold + lit * 1.3 * sweep);
  float light = mix(.18, 1., shine) * (.48 + .52 * edgeLight);
  float u = fract(fold);
  float pixel = max(fwidth(fold), .001);
  float lip = 1. - smoothstep(.06 * pixel * rimWidth, 1.09 * pixel * rimWidth, min(u, 1. - u));
  float side = u / softness;
  float face = exp(-4.6 * side) * .094 + exp(-18. * side) * .066 + exp(-98. * side) * .095;
  float seam = exp(-15. * (1. - u) / softness) * .025;
  float glint = gaussian((fold - crest) * .32);
  float key = .028 + light * (.26 + .74 * glint);
  float alpha = .008 + .044 * light + .054 * glint + (face + seam) * key + lip * (.043 + .255 * key) * rim;
  float colorWeight = glint * (.12 + .16 * gaussian((u - .03) / .082) + .21 * exp(-u * 3.)) * .65 * tint;
  vec4 glass = vec4(mix(vec3(1.), accent, colorWeight) * alpha, alpha);
  float haze = .065 * glow * edgeLight * gaussian(sin((vertical - .34) * 3.14159 + lit * .34 * sweep) / .98);
  glass += vec4(mix(vec3(1.), accent, .25 * tint) * haze, haze) * (1. - glass.a);
  glass *= contrast * (.88 - .10 * narrow) * brightness;
  gl_FragColor = clamp(glass + vec4(grain(gl_FragCoord.xy) * brightness / 255.), 0., 1.);
}
`;

function initSwellBackground(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
    premultipliedAlpha: true,
  });
  if (!gl) return false;

  const root = document.documentElement;
  const readColor = createAnybgColorReader();
  const degrees = Math.PI / 180;
  const preset = {
    spacing: 1.5,
    bend: 0.6,
    wavelength: 1.21,
    compression: 1.8,
    tilt: Math.tan(-30 * degrees),
    xOffset: -0.23,
    yOffset: 0.015,
    brightness: 0.84,
    rim: 0.72,
    rimWidth: 1.6,
    softness: 1.13,
    glow: 0.55,
    tint: 1.59,
    focus: 0.376,
    quiet: 0.52,
    rate: 35 * degrees,
    sweep: 1.08,
    lightRate: 29 * degrees,
    phase: -135 * degrees,
  };
  let uniforms;
  let frame = 0;
  let sizeDirty = true;

  function draw() {
    frame = 0;
    if (!uniforms || gl.isContextLost() || document.hidden) return;
    if (sizeDirty) {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(3500000 / (width * height)));
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uniforms.resolution, w, h);
      gl.uniform1f(uniforms.narrow, Math.min(1, Math.max(0, (950 - width) / 500)));
      gl.uniform1f(uniforms.extent, 39 * Math.min(1 / width, 0.03 / 34));
      const page = document.body;
      const end = Math.max(1, page.scrollHeight - page.clientHeight);
      gl.uniform1f(uniforms.progress, end / Math.max(630, page.clientHeight));
      sizeDirty = false;
    }
    gl.uniform3fv(uniforms.accent, readColor("--demo-accent-text", "#ff7761"));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (root.dataset.waveField !== "swell") root.dataset.waveField = "swell";
  }

  function queueDraw() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function resize() {
    sizeDirty = true;
    queueDraw();
  }

  function initialize() {
    if (!gl.getExtension("OES_standard_derivatives")) return false;
    if ("drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = ANYBG_COLOR_SPACE;
    const vertex = "attribute vec2 aPos; void main(){ gl_Position=vec4(aPos,0.,1.); }";
    const program = createAnybgProgram(gl, vertex, SWELL_FRAGMENT);
    const buffer = gl.createBuffer();
    if (!program || !buffer) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    uniforms = readAnybgUniforms(gl, program);
    for (const [name, value] of Object.entries(preset)) gl.uniform1f(uniforms[name], value);
    delete root.dataset.waveField;
    resize();
    return true;
  }

  if (!initialize()) return false;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    uniforms = null;
    root.dataset.waveField = "static";
  });
  canvas.addEventListener("webglcontextrestored", initialize);
  motionAnimations.syncSwellSurface = queueDraw;
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", queueDraw);
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(resize).observe(document.querySelector("main"));
  }
  return true;
}

function initPageBackground() {
  const canvas = document.querySelector("[data-demo-wave-field] [data-demo-swell]");
  if (canvas && initSwellBackground(canvas)) return;
  if (prefersReducedMotion) document.documentElement.dataset.waveField = "static";
  else initWaveBackground();
}

initPageBackground();
