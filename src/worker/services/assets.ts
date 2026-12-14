/**
 * Logo validation: PNG/JPEG/WebP only (no SVG: scriptable), <= 256 KB, magic bytes must match the
 * declared type, dimensions parsed from the header and bounded. Stored in D1 (no R2 needed for pilot).
 */
import { ApiError } from '../lib/errors';
import { id as newId, sha256Hex } from '../lib/crypto';

export const MAX_LOGO_BYTES = 262_144;
type Mime = 'image/png' | 'image/jpeg' | 'image/webp';

export function sniff(b: Uint8Array): Mime | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

export function dimensions(b: Uint8Array, mime: Mime): { w: number; h: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (mime === 'image/png') return { w: dv.getUint32(16), h: dv.getUint32(20) };
    if (mime === 'image/webp') {
      const fourcc = String.fromCharCode(...b.slice(12, 16));
      if (fourcc === 'VP8X') return { w: 1 + (b[24]! | (b[25]! << 8) | (b[26]! << 16)), h: 1 + (b[27]! | (b[28]! << 8) | (b[29]! << 16)) };
      if (fourcc === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
      if (fourcc === 'VP8L') {
        const bits = dv.getUint32(21, true);
        return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
      }
      return null;
    }
    // JPEG: walk segments to the first SOFn
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      const len = dv.getUint16(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
      }
      i += 2 + len;
    }
    return null;
  } catch {
    return null;
  }
}

export async function storeLogo(db: D1Database, tenantId: string, declared: string, bytes: Uint8Array): Promise<{ id: string; mime: Mime }> {
  if (bytes.byteLength === 0) throw new ApiError(400, 'BAD_REQUEST', 'Empty upload');
  if (bytes.byteLength > MAX_LOGO_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Logo must be 256 KB or smaller');
  const mime = sniff(bytes);
  if (!mime || mime !== declared) throw new ApiError(415, 'UNSUPPORTED_MEDIA', 'Upload a real PNG, JPEG or WebP image');
  const d = dimensions(bytes, mime);
  if (!d || d.w < 64 || d.h < 64 || d.w > 2048 || d.h > 2048) {
    throw new ApiError(400, 'VALIDATION_FAILED', 'Logo must be between 64 and 2048 pixels on each side');
  }
  const sha = await sha256Hex(bytes);
  const existing = await db.prepare(`SELECT id FROM assets WHERE tenant_id = ? AND sha256 = ?`).bind(tenantId, sha).first<{ id: string }>();
  if (existing) return { id: existing.id, mime };
  const id = newId('ast');
  await db
    .prepare(`INSERT INTO assets (id, tenant_id, sha256, mime, size, width, height, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, tenantId, sha, mime, bytes.byteLength, d.w, d.h, bytes, Date.now())
    .run();
  return { id, mime };
}
