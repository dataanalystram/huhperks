/**
 * Own-photo uploads (D5, 14 Dec 2026): free tier, data in the EU.
 * The browser resizes/compresses first (src/web/lib/image.ts); the server re-validates everything:
 * magic-byte MIME (PNG/JPEG/WebP, never SVG), <= 200 KB, dimensions 16..2048 px parsed from the header.
 * Stored in EU-jurisdiction D1 as BLOB chunks (each row far below D1's 1 MB row cap), keyed by shop.
 * `MediaStore` is the seam for another backend later (for example R2 in an EU bucket, if Ram ever approves it).
 */
import { ApiError } from '../lib/errors';
import { id as newId, sha256Hex } from '../lib/crypto';
import { dimensions, sniff } from './assets';

export const MEDIA_MAX_BYTES = 204_800;
export const MEDIA_CHUNK_BYTES = 131_072;
export const MEDIA_MIN_PX = 16;
export const MEDIA_MAX_PX = 2048;
export const MEDIA_PURPOSES = ['photo', 'background', 'logo'] as const;
export type MediaPurpose = (typeof MEDIA_PURPOSES)[number];

export interface StoredMedia { id: string; mime: string; byteLength: number; width: number; height: number; sha256: string; purpose: MediaPurpose; createdAt: number }

export interface MediaStore {
  readonly backend: string;
  put(a: { tenantId: string; userId: string; bytes: Uint8Array; declaredMime: string; purpose: MediaPurpose }): Promise<StoredMedia>;
  get(tenantId: string, id: string): Promise<{ meta: StoredMedia; bytes: Uint8Array } | null>;
  remove(tenantId: string, id: string): Promise<boolean>;
  list(tenantId: string, limit?: number): Promise<StoredMedia[]>;
}

export function validateImage(bytes: Uint8Array, declaredMime: string) {
  if (bytes.byteLength === 0) throw new ApiError(400, 'BAD_REQUEST', 'Empty upload');
  if (bytes.byteLength > MEDIA_MAX_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Photos must be 200 KB or smaller (HuhPerks shrinks them for you in the browser)');
  const mime = sniff(bytes);
  if (!mime || mime !== declaredMime) throw new ApiError(415, 'UNSUPPORTED_MEDIA', 'Upload a real PNG, JPEG or WebP image');
  const d = dimensions(bytes, mime);
  if (!d || d.w < MEDIA_MIN_PX || d.h < MEDIA_MIN_PX || d.w > MEDIA_MAX_PX || d.h > MEDIA_MAX_PX) {
    throw new ApiError(400, 'VALIDATION_FAILED', `Photos must be between ${MEDIA_MIN_PX} and ${MEDIA_MAX_PX} pixels on each side`);
  }
  return { mime, w: d.w, h: d.h };
}

type Row = { id: string; mime: string; byte_length: number; width: number; height: number; sha256: string; purpose: MediaPurpose; created_at: number; chunk_count: number };
const meta = (r: Row): StoredMedia => ({ id: r.id, mime: r.mime, byteLength: r.byte_length, width: r.width, height: r.height, sha256: r.sha256, purpose: r.purpose, createdAt: r.created_at });

export class D1MediaStore implements MediaStore {
  readonly backend = 'd1-eu';
  constructor(private db: D1Database) {}
  async put(a: { tenantId: string; userId: string; bytes: Uint8Array; declaredMime: string; purpose: MediaPurpose }): Promise<StoredMedia> {
    const v = validateImage(a.bytes, a.declaredMime);
    const sha = await sha256Hex(a.bytes);
    const dup = await this.db.prepare(`SELECT * FROM media WHERE tenant_id = ? AND sha256 = ? AND deleted_at IS NULL`).bind(a.tenantId, sha).first<Row>();
    if (dup) return meta(dup);
    const id = newId('med');
    const now = Date.now();
    const chunks: Uint8Array[] = [];
    for (let o = 0; o < a.bytes.length; o += MEDIA_CHUNK_BYTES) chunks.push(a.bytes.subarray(o, o + MEDIA_CHUNK_BYTES));
    // A deleted copy of the same picture keeps its UNIQUE(tenant_id, sha256) slot: free it first.
    await this.db.prepare(`DELETE FROM media_chunks WHERE tenant_id = ? AND media_id IN (SELECT id FROM media WHERE tenant_id = ? AND sha256 = ? AND deleted_at IS NOT NULL)`).bind(a.tenantId, a.tenantId, sha).run();
    await this.db.prepare(`DELETE FROM media WHERE tenant_id = ? AND sha256 = ? AND deleted_at IS NOT NULL`).bind(a.tenantId, sha).run();
    await this.db.batch([
      this.db.prepare(`INSERT INTO media (id, tenant_id, sha256, mime, byte_length, width, height, purpose, chunk_count, storage, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'd1', ?, ?)`)
        .bind(id, a.tenantId, sha, v.mime, a.bytes.byteLength, v.w, v.h, a.purpose, chunks.length, a.userId, now),
      ...chunks.map((ch, i) => this.db.prepare(`INSERT INTO media_chunks (media_id, tenant_id, idx, bytes) VALUES (?, ?, ?, ?)`).bind(id, a.tenantId, i, ch)),
    ]);
    return { id, mime: v.mime, byteLength: a.bytes.byteLength, width: v.w, height: v.h, sha256: sha, purpose: a.purpose, createdAt: now };
  }
  async get(tenantId: string, id: string) {
    const r = await this.db.prepare(`SELECT * FROM media WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`).bind(id, tenantId).first<Row>();
    if (!r) return null;
    const parts = await this.db.prepare(`SELECT bytes FROM media_chunks WHERE media_id = ? AND tenant_id = ? ORDER BY idx`).bind(id, tenantId).all<{ bytes: ArrayBuffer }>();
    const out = new Uint8Array(r.byte_length);
    let o = 0;
    for (const p of parts.results) { const b = new Uint8Array(p.bytes); out.set(b, o); o += b.length; }
    if (o !== r.byte_length) return null;
    return { meta: meta(r), bytes: out };
  }
  async remove(tenantId: string, id: string) {
    const r = await this.db.prepare(`UPDATE media SET deleted_at = ? WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL`).bind(Date.now(), id, tenantId).run();
    if (r.meta.changes) await this.db.prepare(`DELETE FROM media_chunks WHERE media_id = ? AND tenant_id = ?`).bind(id, tenantId).run();
    return r.meta.changes > 0;
  }
  async list(tenantId: string, limit = 50) {
    return (await this.db.prepare(`SELECT * FROM media WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT ?`).bind(tenantId, limit).all<Row>()).results.map(meta);
  }
}
