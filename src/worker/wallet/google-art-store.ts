/**
 * QA 21 Dec 2026 (P0): the Google-only compact artwork (google-art-render.ts) is rasterised at most once per design
 * and balance, and never twice at the same time in one isolate.
 *
 * Why: on a cold cache a 1920 px resvg render cost ~1 s of CPU and ~110 MB and took the isolate past the Free plan
 * limits (Cloudflare 1102). Google answered "Image cannot be loaded", every class/object push failed, and the
 * isolate's other requests (counter stamps, joins) died with it.
 *   - `d1ArtStore` keeps the finished PNG in D1 (decision D5: no blob above 200 KB, so a larger PNG is split into
 *     parts), keyed by the artwork path, which carries design + balance only (never a customer). A render then
 *     happens once globally instead of once per colo and per edge-cache eviction.
 *   - `oneAtATime` runs one render per isolate; a request that waited re-reads the store first.
 */
export const ART_PART_BYTES = 200_000; // D5: no D1 blob above 200 KB
export const ART_MAX_BYTES = 1_000_000; // a bigger PNG is served but not stored
export const ART_KEEP_MS = 90 * 24 * 3600_000; // pruned by the cron; a pruned artwork is drawn again on demand
/**
 * Total bound on the whole google_art table (22 Dec 2026). D1 Free caps a database at 500 MB (5 GB per account), and
 * this table shares the shop's one database with members, visits and the ledger, so the artwork cache may use at most
 * 10% of it. At ~0.3 MB per 1032 px PNG that is ~160 stored variants; anything evicted is drawn again on demand.
 * Every put evicts whole artworks, oldest first (created_at), until the table fits. Oldest-first instead of LRU:
 * tracking last use would turn every cached read into a D1 write.
 */
export const ART_TOTAL_BYTES = 50_000_000;

export interface ArtStore {
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, png: Uint8Array, now?: number): Promise<void>;
}

export function splitParts(bytes: Uint8Array, size = ART_PART_BYTES): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let o = 0; o < bytes.length; o += size) out.push(bytes.subarray(o, Math.min(bytes.length, o + size)));
  return out.length ? out : [new Uint8Array()];
}

export function joinParts(rows: { part: number; parts: number; bytes: ArrayBuffer | Uint8Array }[]): Uint8Array | null {
  if (!rows.length) return null;
  const parts = rows[0]!.parts;
  // A write that only half landed never serves a truncated PNG.
  if (rows.length !== parts || rows.some((r, i) => r.part !== i || r.parts !== parts)) return null;
  const chunks = rows.map(r => (r.bytes instanceof Uint8Array ? r.bytes : new Uint8Array(r.bytes)));
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** D1 store (migration 0020 google_art). Every failure is swallowed: the store only ever saves work. */
export function d1ArtStore(db: D1Database, totalBytes = ART_TOTAL_BYTES): ArtStore {
  return {
    async get(key) {
      try {
        const r = await db.prepare(`SELECT part, parts, bytes FROM google_art WHERE art_key = ? ORDER BY part`).bind(key)
          .all<{ part: number; parts: number; bytes: ArrayBuffer }>();
        return joinParts(r.results);
      } catch {
        return null; // table missing (migration not applied yet) or D1 busy: draw instead
      }
    },
    async put(key, png, now = Date.now()) {
      if (png.length > ART_MAX_BYTES) return;
      const parts = splitParts(png);
      try {
        await db.batch([
          db.prepare(`DELETE FROM google_art WHERE art_key = ?`).bind(key),
          ...parts.map((p, i) => db.prepare(`INSERT INTO google_art (art_key, part, parts, bytes, created_at) VALUES (?, ?, ?, ?, ?)`)
            .bind(key, i, parts.length, p, now)),
          // Total bound: keep the newest artworks (this one first) whose running size fits, delete every other whole
          // artwork. Runs in the same batch, so the table never stays over the bound after a put.
          db.prepare(
            `DELETE FROM google_art WHERE art_key IN (
               SELECT art_key FROM (
                 SELECT art_key, SUM(SUM(length(bytes))) OVER (ORDER BY art_key = ? DESC, MAX(created_at) DESC, art_key DESC ROWS UNBOUNDED PRECEDING) AS running
                 FROM google_art GROUP BY art_key
               ) WHERE running > ?
             )`,
          ).bind(key, totalBytes),
        ]);
      } catch {
        /* not stored: the next cold request draws it again */
      }
    },
  };
}

let lane: Promise<unknown> = Promise.resolve();
/** Run `fn` after every earlier render in this isolate has finished (renders never overlap in one isolate). */
export function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = lane.then(fn, fn);
  lane = run.catch(() => undefined);
  return run;
}
