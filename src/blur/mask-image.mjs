import { deflateSync } from "node:zlib";

const images = new Map();
const maximumCachedImages = 64;
function chunk(type, data) {
  const name = Buffer.from(type),
    payload = Buffer.concat([name, data]);
  let crc = 0xffffffff;
  for (const byte of payload) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length, 0);
  payload.copy(result, 4);
  result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, result.length - 4);
  return result;
}
export function maskImage(axis, trailing, band, easing, extent = 1) {
  const key = JSON.stringify([axis, trailing, band, easing, extent]);
  if (images.has(key)) {
    const cached = images.get(key);
    images.delete(key);
    images.set(key, cached);
    return cached;
  }
  const size = 4096 * extent,
    width = axis === "x" ? size : 1,
    height = axis === "y" ? size : 1,
    stride = width * 4 + 1,
    scanlines = Buffer.alloc(height * stride);
  for (let index = 0; index < size; index++) {
    const distance = (index / (size - 1)) * extent;
    const position = trailing ? 1 - distance : distance;
    const remaining = Math.max(0, Math.min(1, 1 - position / band));
    const weight =
      easing === "linear"
        ? remaining
        : remaining * remaining * (3 - 2 * remaining);
    const offset = axis === "x" ? 1 + index * 4 : index * stride + 1;
    scanlines[offset] = 255;
    scanlines[offset + 1] = 255;
    scanlines[offset + 2] = 255;
    scanlines[offset + 3] = Math.round(weight * 255);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(scanlines)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  const result = "data:image/png;base64," + png.toString("base64");
  images.set(key, result);
  if (images.size > maximumCachedImages)
    images.delete(images.keys().next().value);
  return result;
}
