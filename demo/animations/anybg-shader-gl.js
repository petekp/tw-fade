// Normalize arbitrary CSS color strings (including oklch / display-p3) to [0..1] sRGB.
function createAnybgColorReader() {
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = 1;
  colorCanvas.height = 1;
  const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true });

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
    const data = colorCtx.getImageData(0, 0, 1, 1).data;
    return [data[0] / 255, data[1] / 255, data[2] / 255];
  };
}

function parseAnybgTransformScale(transform) {
  const match = transform?.match(/scale\(\s*([0-9.+-eE]+)/);
  return match ? Number(match[1]) || 1 : 1;
}

function bakeAnybgPatternTexture(stage, gl, key, texSize) {
  const patternEl = stage.querySelector(`#anybg-${key}`);
  const pathEl = patternEl?.querySelector("path");
  const d = pathEl?.getAttribute("d");
  if (!patternEl || !d || typeof Path2D !== "function") return null;

  const rawW = Number(patternEl.getAttribute("width")) || 64;
  const rawH = Number(patternEl.getAttribute("height")) || 64;
  const scale = parseAnybgTransformScale(
    patternEl.getAttribute("patternTransform"),
  );
  const tileSize = [rawW * scale, rawH * scale];

  // Step 1: Draw the path once onto an exact-aspect offscreen canvas to match SVG clipping.
  const aspectScale = 512 / Math.max(rawW, rawH);
  const aspectW = Math.max(1, Math.round(rawW * aspectScale));
  const aspectH = Math.max(1, Math.round(rawH * aspectScale));
  const aspectCanvas = document.createElement("canvas");
  aspectCanvas.width = aspectW;
  aspectCanvas.height = aspectH;
  const aspectCtx = aspectCanvas.getContext("2d");
  if (!aspectCtx) return null;

  aspectCtx.scale(aspectW / rawW, aspectH / rawH);
  aspectCtx.strokeStyle = "#ffffff";
  aspectCtx.lineWidth = 1.45 / scale;
  aspectCtx.lineCap = "round";
  aspectCtx.lineJoin = "round";
  aspectCtx.stroke(new Path2D(d));

  // Step 2: Resample to power-of-two dimensions for WebGL1 REPEAT + mipmaps.
  const [texW, texH] = texSize || [512, 512];
  const potCanvas = document.createElement("canvas");
  potCanvas.width = texW;
  potCanvas.height = texH;
  const potCtx = potCanvas.getContext("2d");
  if (!potCtx) return null;
  potCtx.drawImage(aspectCanvas, 0, 0, texW, texH);

  const pixels = potCtx.getImageData(0, 0, texW, texH).data;
  const count = texW * texH;
  const packed = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const idx = i * 4;
    const a = pixels[idx + 3];
    packed[idx] = a;
    packed[idx + 1] = a;
    packed[idx + 2] = a;
    packed[idx + 3] = 255;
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
