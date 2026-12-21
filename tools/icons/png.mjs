// SixUp — a tiny, dependency-free PNG codec (node:zlib only) for the icon generator and the icon pixel tests.
//
// decodePng(buffer) → { width, height, colorType, bitDepth, hasAlpha, palette?, rgba: Uint8Array }
//   8-bit, non-interlaced PNGs of colour type 0 (grey), 2 (RGB), 3 (palette, with tRNS), 4 (grey + alpha) and
//   6 (RGBA): every image this repository ships. `rgba` is always 4 bytes per pixel (straight alpha).
// encodePng({ width, height, rgba }, { alpha }) → Buffer
//   alpha: true writes colour type 6 (RGBA), false writes colour type 2 (RGB, every pixel opaque by format).
import { deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Decode an 8-bit, non-interlaced PNG into straight-alpha RGBA bytes. */
export function decodePng(buffer) {
  const buf = Buffer.from(buffer);
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  let offset = 8;
  let header = null;
  let palette = null;
  let transparency = null;
  const idat = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (crc32(buf.subarray(offset + 4, offset + 8 + length)) !== buf.readUInt32BE(offset + 8 + length)) {
      throw new Error(`bad CRC in ${type}`);
    }
    if (type === "IHDR") {
      header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), bitDepth: data[8], colorType: data[9],
                 interlace: data[12] };
    } else if (type === "PLTE") palette = Buffer.from(data);
    else if (type === "tRNS") transparency = Buffer.from(data);
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (!header) throw new Error("no IHDR");
  const { width, height, bitDepth, colorType, interlace } = header;
  if (bitDepth !== 8 || interlace !== 0 || !(colorType in CHANNELS)) {
    throw new Error(`unsupported PNG: bit depth ${bitDepth}, colour type ${colorType}, interlace ${interlace}`);
  }
  const bpp = CHANNELS[colorType];
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length !== height * (stride + 1)) throw new Error("bad image data length");
  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? pixels[out + x - bpp] : 0;
      const b = y > 0 ? pixels[out - stride + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[out - stride + x - bpp] : 0;
      const v = line[x];
      let r;
      if (filter === 0) r = v;
      else if (filter === 1) r = v + a;
      else if (filter === 2) r = v + b;
      else if (filter === 3) r = v + ((a + b) >> 1);
      else if (filter === 4) r = v + paeth(a, b, c);
      else throw new Error(`bad filter ${filter}`);
      pixels[out + x] = r & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const p = i * bpp;
    let r; let g; let b; let a = 255;
    if (colorType === 0) { r = g = b = pixels[p]; if (transparency && transparency.readUInt16BE(0) === r) a = 0; }
    else if (colorType === 2) {
      [r, g, b] = [pixels[p], pixels[p + 1], pixels[p + 2]];
      if (transparency && transparency.readUInt16BE(0) === r && transparency.readUInt16BE(2) === g
          && transparency.readUInt16BE(4) === b) a = 0;
    } else if (colorType === 3) {
      const index = pixels[p];
      [r, g, b] = [palette[index * 3], palette[index * 3 + 1], palette[index * 3 + 2]];
      if (transparency && index < transparency.length) a = transparency[index];
    } else if (colorType === 4) { r = g = b = pixels[p]; a = pixels[p + 1]; }
    else { [r, g, b, a] = [pixels[p], pixels[p + 1], pixels[p + 2], pixels[p + 3]]; }
    rgba.set([r, g, b, a], i * 4);
  }
  return { width, height, bitDepth, colorType, hasAlpha: colorType === 4 || colorType === 6 || Boolean(transparency),
           palette: palette ?? undefined, rgba };
}

/**
 * Encode straight-alpha RGBA bytes as an 8-bit PNG (filter 4 / Paeth on every row, zlib level 9).
 * With alpha: false the alpha bytes must all be 255 (an opaque icon), and the file is written as RGB.
 */
export function encodePng({ width, height, rgba }, { alpha = true } = {}) {
  const bpp = alpha ? 4 : 3;
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  for (let i = 0; i < width * height; i += 1) {
    if (!alpha && rgba[i * 4 + 3] !== 255) throw new Error(`pixel ${i} is not opaque`);
    for (let c = 0; c < bpp; c += 1) pixels[i * bpp + c] = rgba[i * 4 + c];
  }
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 4;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? pixels[y * stride + x - bpp] : 0;
      const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[(y - 1) * stride + x - bpp] : 0;
      raw[y * (stride + 1) + 1 + x] = (pixels[y * stride + x] - paeth(a, b, c)) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([SIGNATURE, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })),
                        chunk("IEND", Buffer.alloc(0))]);
}
