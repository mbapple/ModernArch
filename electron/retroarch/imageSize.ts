/**
 * Reads image dimensions from file headers (PNG IHDR / JPEG SOFn) without decoding, so layouts
 * know thumbnail aspect ratios before the renderer loads a single image.
 */
import fs from 'node:fs';

export interface Size {
  width: number;
  height: number;
}

export function pngSize(b: Buffer): Size | undefined {
  // 8-byte signature, then IHDR chunk: length(4) "IHDR"(4) width(4) height(4)
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString('ascii', 12, 16) !== 'IHDR') return undefined;
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  return width && height ? { width, height } : undefined;
}

export function jpegSize(b: Buffer): Size | undefined {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return undefined;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    // Standalone markers without length.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = b.readUInt16BE(i + 5);
      const width = b.readUInt16BE(i + 7);
      return width && height ? { width, height } : undefined;
    }
    i += 2 + len;
  }
  return undefined;
}

export function imageSizeFromBuffer(b: Buffer): Size | undefined {
  return pngSize(b) ?? jpegSize(b);
}

/** Header read: 32 bytes is enough for PNG; JPEGs may carry EXIF before SOF, so read up to 64 KiB. */
export function readImageSize(file: string): Size | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(32);
    const n = fs.readSync(fd, head, 0, 32, 0);
    const png = pngSize(head.subarray(0, n));
    if (png) return png;
    if (head[0] !== 0xff || head[1] !== 0xd8) return undefined;
    const buf = Buffer.alloc(65536);
    const m = fs.readSync(fd, buf, 0, buf.length, 0);
    return jpegSize(buf.subarray(0, m));
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/** Per-library cache of aspect ratios (width / height). */
export class AspectCache {
  private map = new Map<string, number | null>();

  get(file: string): number | undefined {
    let v = this.map.get(file);
    if (v === undefined) {
      const s = readImageSize(file);
      v = s ? s.width / s.height : null;
      this.map.set(file, v);
    }
    return v ?? undefined;
  }
}
