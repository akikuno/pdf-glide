import { crc32, constants, deflateSync } from "node:zlib";
import { PNG } from "pngjs";

// The renderer provides 8-bit RGBA. Fuse PNG's RGB conversion (white alpha
// compositing) and Sub filtering into one pass instead of allocating a second
// full raster. Keep pngjs's previous compression parameters and pixel values.
export function encodeLosslessPng(data: Buffer, width: number, height: number): Buffer {
  // crc32 was added in Node 22.2. Keep the original encoder on earlier 22.x.
  if (typeof crc32 !== "function") {
    return PNG.sync.write({ width, height, data } as PNG, { colorType: 2, deflateLevel: 1, filterType: 1 });
  }
  return encodeRgb(data,width,height,{crc32, deflateSync, constants});
}

// Serialized into the worker together with the PDFium entry point.
export function encodeRgb(data: Buffer, width: number, height: number,
  {crc32, deflateSync, constants}: Pick<typeof import("node:zlib"), "crc32"|"deflateSync"|"constants">): Buffer {
  // Opaque grayscale pages need only one channel. Check every pixel:
  // even a single colored annotation must keep the original RGB path.
  let gray = true;
  for (let i = 0; i < width * height * 4; i += 4) {
    if (data[i] !== data[i+1] || data[i] !== data[i+2] || data[i+3] !== 255) {
      gray = false;
      break;
    }
  }
  const rows = Buffer.allocUnsafe((width * (gray ? 1 : 3) + 1) * height);
  let src = 0, dst = 0;
  for (let y = 0; y < height; y++) {
    rows[dst++] = 1; // Sub filter: difference from previous pixel in this row.
    if (gray) {
      let prev = 0;
      for (let x = 0; x < width; x++, src += 4) {
        const value = data[src];
        rows[dst++] = value - prev;
        prev = value;
      }
      continue;
    }
    let prevR = 0, prevG = 0, prevB = 0;
    for (let x = 0; x < width; x++, src += 4) {
      let r = data[src], g = data[src + 1], b = data[src + 2];
      if (data[src + 3] !== 255) {
        const alpha = data[src + 3] / 255;
        const white = (1 - alpha) * 255;
        r = Math.round(white + alpha * r);
        g = Math.round(white + alpha * g);
        b = Math.round(white + alpha * b);
      }
      rows[dst++] = r - prevR;
      rows[dst++] = g - prevG;
      rows[dst++] = b - prevB;
      prevR = r; prevG = g; prevB = b;
    }
  }
  const compressed = deflateSync(rows, { level: 1, strategy: constants.Z_RLE, chunkSize: 32 * 1024 });
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = gray ? 0 : 2; // 8-bit grayscale or RGB
  function chunk(type: string, body: Buffer) {
    const result = Buffer.allocUnsafe(body.length + 12);
    result.writeUInt32BE(body.length, 0);
    result.write(type, 4, 4, "ascii");
    body.copy(result, 8);
    result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
    return result;
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
