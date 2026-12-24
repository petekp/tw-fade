const ANYBG_COLOR_SPACE =
  "drawingBufferColorSpace" in (globalThis.WebGLRenderingContext?.prototype ?? {})
    ? "display-p3"
    : "srgb";

// Returns CSS colors as [0..1] channels in ANYBG_COLOR_SPACE.
function createAnybgColorReader() {
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = 1;
  colorCanvas.height = 1;
  const colorCtx = colorCanvas.getContext("2d", {
    willReadFrequently: true,
    colorSpace: ANYBG_COLOR_SPACE,
  });

  return (property, fallback) => {
    if (!colorCtx) return [0.5, 0.5, 0.5];
    const value =
      getComputedStyle(document.documentElement)
        .getPropertyValue(property)
        .trim() || fallback;
    colorCtx.clearRect(0, 0, 1, 1);
    colorCtx.fillStyle = fallback;
    colorCtx.fillStyle = value;
    colorCtx.fillRect(0, 0, 1, 1);
    const data = colorCtx.getImageData(0, 0, 1, 1, { colorSpace: ANYBG_COLOR_SPACE })
      .data;
    return [data[0] / 255, data[1] / 255, data[2] / 255];
  };
}

function parseAnybgTransformScale(transform) {
  const match = transform?.match(/scale\(\s*([0-9.+-eE]+)/);
  return match ? Number(match[1]) || 1 : 1;
}

const ANYBG_STROKE_STEPS = 28;

// Records how far along its stroke each point sits, as a gray level, so the
// shader can draw the lines in. Each stroke is painted as short dashes that get
// lighter: first wide, to give the line's soft edge a value too, then exact.
function paintAnybgStrokeProgress(context, paths, scale) {
  const strokes = paths.flatMap(({ d, width }) =>
    d.split(/(?=M)/).filter((part) => part.trim()).map((part) => {
      const element = document.createElementNS("http://www.w3.org/2000/svg", "path");
      element.setAttribute("d", part);
      return { path: new Path2D(part), length: element.getTotalLength(), width };
    }),
  );
  context.lineCap = "butt";
  for (const margin of [1.4, 0]) {
    for (const { path, length, width } of strokes) {
      const dash = length / ANYBG_STROKE_STEPS;
      context.lineWidth = (width + margin) / scale;
      // The extra length hides the seam between neighboring dashes.
      context.setLineDash([dash * 1.1, length * 2]);
      for (let step = 0; step < ANYBG_STROKE_STEPS; step++) {
        const level = Math.round(((step + 0.5) / ANYBG_STROKE_STEPS) * 255);
        context.strokeStyle = `rgb(${level} ${level} ${level})`;
        context.lineDashOffset = -step * dash;
        context.stroke(path);
      }
    }
  }
}

function bakeAnybgPatternTexture(stage, gl, key, texSize) {
  const patternEl = stage.querySelector(`#anybg-${key}`);
  const pathEls = patternEl
    ? Array.from(patternEl.querySelectorAll("path")).filter((el) =>
        el.getAttribute("d"),
      )
    : [];
  if (!patternEl || pathEls.length === 0 || typeof Path2D !== "function") {
    return null;
  }

  const rawW = Number(patternEl.getAttribute("width")) || 64;
  const rawH = Number(patternEl.getAttribute("height")) || 64;
  const scale = parseAnybgTransformScale(
    patternEl.getAttribute("patternTransform"),
  );
  const tileSize = [rawW * scale, rawH * scale];
  const [texW, texH] = texSize || [512, 512];

  // Step 1: Oversample each layer onto an exact-aspect offscreen canvas so
  // strokes stay crisp across non-square tiles and anti-aliasing survives mipmaps.
  const targetRes = Math.max(512, texW, texH);
  const aspectScale = Math.min(targetRes, 1536) / Math.max(rawW, rawH);
  const aspectW = Math.max(1, Math.min(1536, Math.round(rawW * aspectScale)));
  const aspectH = Math.max(1, Math.min(1536, Math.round(rawH * aspectScale)));

  const strokeWidthOf = (el, layerName) =>
    Number(el.dataset.bakeWidth) || (layerName === "filigree" ? 0.9 : 1.45);

  const bakeLayer = (paint) => {
    const aspectCanvas = document.createElement("canvas");
    aspectCanvas.width = aspectW;
    aspectCanvas.height = aspectH;
    const potCanvas = document.createElement("canvas");
    potCanvas.width = texW;
    potCanvas.height = texH;
    const aspectCtx = aspectCanvas.getContext("2d", { willReadFrequently: true });
    const potCtx = potCanvas.getContext("2d", { willReadFrequently: true });
    if (!aspectCtx || !potCtx) return null;

    aspectCtx.scale(aspectW / rawW, aspectH / rawH);
    aspectCtx.lineCap = "round";
    aspectCtx.lineJoin = "round";
    paint(aspectCtx);
    potCtx.drawImage(aspectCanvas, 0, 0, texW, texH);
    return potCtx.getImageData(0, 0, texW, texH).data;
  };

  const bakeCoverage = (layerName) => {
    const matching = pathEls.filter(
      (el) => (el.dataset.layer || "primary") === layerName,
    );
    if (matching.length === 0) return null;
    return bakeLayer((context) => {
      for (const el of matching) {
        const path2d = new Path2D(el.getAttribute("d"));
        if (layerName === "fill") {
          context.fill(path2d, el.getAttribute("fill-rule") || "nonzero");
        } else {
          context.lineWidth = strokeWidthOf(el, layerName) / scale;
          context.stroke(path2d);
        }
      }
    });
  };

  const primaryPixels = bakeCoverage("primary");
  const filigreePixels = bakeCoverage("filigree");
  const fillPixels = bakeCoverage("fill");
  if (!primaryPixels && !filigreePixels && !fillPixels) return null;

  const strokeProgress = bakeLayer((context) => {
    const paths = ["filigree", "primary"].flatMap((layerName) =>
      pathEls
        .filter((el) => (el.dataset.layer || "primary") === layerName)
        .map((el) => ({ d: el.getAttribute("d"), width: strokeWidthOf(el, layerName) })),
    );
    paintAnybgStrokeProgress(context, paths, scale);
  });

  const count = texW * texH;
  const packed = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const idx = i * 4;
    packed[idx] = primaryPixels ? primaryPixels[idx + 3] : 0;
    packed[idx + 1] = filigreePixels ? filigreePixels[idx + 3] : 0;
    packed[idx + 2] = fillPixels ? fillPixels[idx + 3] : 0;
    packed[idx + 3] = strokeProgress ? strokeProgress[idx] : 0;
  }

  const texture = gl.createTexture();
  if (!texture) return null;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    texW,
    texH,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    packed,
  );
  gl.generateMipmap(gl.TEXTURE_2D);

  return { texture, tileSize };
}

function compileAnybgShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createAnybgProgram(gl, vsSource, fsSource) {
  const vs = compileAnybgShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileAnybgShader(gl, gl.FRAGMENT_SHADER, fsSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, "aPos");
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function createAnybgFluidTexture(gl, simW, simH, bytes) {
  const texture = gl.createTexture();
  if (!texture) return null;
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    simW,
    simH,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    bytes,
  );
  return texture;
}

function readAnybgUniforms(gl, program) {
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return uniforms;
}

// Half-float targets keep the stretched colors free of banding. 8-bit works
// where they are missing.
function createAnybgFieldTarget(gl) {
  const halfFloat = gl.getExtension("OES_texture_half_float");
  const canUseHalfFloat =
    halfFloat &&
    gl.getExtension("OES_texture_half_float_linear") &&
    gl.getExtension("EXT_color_buffer_half_float");
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) return null;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);

  let type = canUseHalfFloat ? halfFloat.HALF_FLOAT_OES : gl.UNSIGNED_BYTE;
  const resize = (width, height) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, type, null);
  };
  resize(1, 1);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    type = gl.UNSIGNED_BYTE;
    resize(1, 1);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { texture, framebuffer, resize };
}
