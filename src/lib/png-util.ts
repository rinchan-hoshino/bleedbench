/**
 * Minimal pure-TypeScript RGBA -> PNG encoder using uncompressed DEFLATE blocks (stored blocks).
 * Works identically in Node (Vitest) and browsers without Canvas or Node zlib dependencies.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(buf: Uint8Array, offset: number, val: number) {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeU32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function zlibStore(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  let pos = 0;
  // zlib header: CMF=0x78 (deflate, 32K window), FLG=0x01 (no dict, check bits)
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  let offset = 0;
  while (offset < raw.length || offset === 0) {
    const remaining = raw.length - offset;
    const len = Math.min(maxBlock, remaining);
    const isFinal = offset + len >= raw.length ? 1 : 0;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    if (len > 0) {
      out.set(raw.subarray(offset, offset + len), pos);
      pos += len;
    }
    offset += len;
    if (raw.length === 0) break;
  }

  writeU32BE(out, pos, adler32(raw));
  return out;
}

/** Encode an RGBA Uint8Array into a valid PNG byte buffer. */
export function encodeRgbaToPng(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const ihdr = new Uint8Array(13);
  writeU32BE(ihdr, 0, width);
  writeU32BE(ihdr, 4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', zlibStore(raw));
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const total = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length
  );
  let p = 0;
  total.set(signature, p); p += signature.length;
  total.set(ihdrChunk, p); p += ihdrChunk.length;
  total.set(idatChunk, p); p += idatChunk.length;
  total.set(iendChunk, p);
  return total;
}

/** Generate a 90x60 raster illustration pattern for the defective sample PDF. */
export function createLowResAuthorPhotoPng(width = 90, height = 60): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const border = x < 3 || y < 3 || x >= width - 3 || y >= height - 3;
      const checker = ((Math.floor(x / 6) + Math.floor(y / 6)) % 2) === 0;
      if (border) {
        rgba[idx] = 217;
        rgba[idx + 1] = 45;
        rgba[idx + 2] = 32;
        rgba[idx + 3] = 255;
      } else {
        // Warm muted photo-like tone with diagonal bands so it visibly looks like a raster thumbnail
        const grad = Math.floor((x / width) * 60 + (y / height) * 40);
        rgba[idx] = checker ? 68 + grad : 52 + grad;
        rgba[idx + 1] = checker ? 94 + Math.floor(grad * 0.7) : 78 + Math.floor(grad * 0.7);
        rgba[idx + 2] = checker ? 132 + Math.floor(grad * 0.5) : 114 + Math.floor(grad * 0.5);
        rgba[idx + 3] = 255;
      }
    }
  }
  return encodeRgbaToPng(rgba, width, height);
}
