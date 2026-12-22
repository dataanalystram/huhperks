/**
 * Hotfix 22 Dec 2026: the D1 artwork cache (google_art, migration 0020) has a TOTAL bound, not only a per-image one.
 * Drives d1ArtStore against the real D1 schema with a small bound and checks, after every put, that the table stays
 * within it, that the newest artwork is kept whole, that the oldest go first, and that no artwork is left half-evicted.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { ART_KEEP_MS, ART_PART_BYTES, ART_TOTAL_BYTES, d1ArtStore } from '../../src/worker/wallet/google-art-store';
import { runMaintenance } from '../../src/worker/index';

const DB = () => (env as unknown as { DB: D1Database }).DB;
const png = (n: number, seed: number) => new Uint8Array(n).map((_, i) => (i * 31 + seed) % 251);
const total = async () => (await DB().prepare(`SELECT COALESCE(SUM(length(bytes)), 0) AS b FROM google_art`).first<{ b: number }>())!.b;
const keys = async () => (await DB().prepare(`SELECT art_key, COUNT(*) AS n, MAX(parts) AS parts FROM google_art GROUP BY art_key ORDER BY art_key`).all<{ art_key: string; n: number; parts: number }>()).results;

describe('google_art total storage bound', () => {
  beforeEach(async () => { await DB().prepare(`DELETE FROM google_art`).run(); });

  it('the default bound is 50 MB (10% of a D1 Free database)', () => {
    expect(ART_TOTAL_BYTES).toBe(50_000_000);
  });

  it('stays within the bound on every put, evicting whole artworks oldest first', async () => {
    const BOUND = 450_000;
    const store = d1ArtStore(DB(), BOUND);
    const size = ART_PART_BYTES + 10_000; // 2 parts each (a real 1032 px PNG is ~310 KB, also 2 parts)
    for (let i = 0; i < 6; i++) {
      const key = `google-v1/test/art-${String(i).padStart(2, '0')}`;
      await store.put(key, png(size, i), 1_000 + i * 1_000);
      expect(await total()).toBeLessThanOrEqual(BOUND);
      // the artwork just stored is always kept, and reads back exactly
      expect(await store.get(key)).toEqual(png(size, i));
      // no half-evicted artwork: every stored key still has all its parts
      for (const k of await keys()) expect(k.n).toBe(k.parts);
    }
    // 2 × 210 KB fit in 450 KB: exactly the two newest remain
    expect((await keys()).map((k) => k.art_key)).toEqual(['google-v1/test/art-04', 'google-v1/test/art-05']);
    expect(await store.get('google-v1/test/art-00')).toBeNull();
  });

  it('re-storing an old artwork keeps it and evicts the next oldest instead', async () => {
    const store = d1ArtStore(DB(), 70_000);
    const size = 30_000;
    await store.put('a', png(size, 1), 1_000);
    await store.put('b', png(size, 2), 2_000);
    await store.put('a', png(size, 1), 3_000); // drawn again (e.g. after eviction elsewhere): now the newest
    await store.put('c', png(size, 3), 4_000);
    expect((await keys()).map((k) => k.art_key)).toEqual(['a', 'c']);
    expect(await total()).toBeLessThanOrEqual(70_000);
  });

  it('the 90-day cron prune (runMaintenance) still works alongside the bound', async () => {
    const now = Date.now();
    const store = d1ArtStore(DB());
    await store.put('old', png(1_000, 1), now - ART_KEEP_MS - 1_000);
    await store.put('new', png(1_000, 2), now);
    await runMaintenance(env as never, now);
    expect((await keys()).map((k) => k.art_key)).toEqual(['new']);
  });
});
