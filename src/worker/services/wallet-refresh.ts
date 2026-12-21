/**
 * Publish -> saved passes (card-section fix 1, 19 Dec 2026). Publishing a card change used to re-sync only the Wallet
 * CLASS; each saved pass's OBJECT (hero picture, balance line, title) stayed stale until that customer's next stamp.
 *
 * Now a publish that changes what a pass object shows starts a per-shop refresh, stored as the internal tenant_settings
 * section `wallet_refresh` ({ revisionId, cursor, total, queued, startedAt }). Each step:
 *   1. claims the next REFRESH_BATCH saved passes after `cursor` (keyset on members.id, so it resumes exactly where
 *      the last step stopped, even after a crash), with an optimistic check on the stored cursor so two runs never
 *      enqueue the same slice;
 *   2. bumps those members' `version` and inserts one normal `wallet_sync` outbox job per member at the new version.
 * The existing outbox then pushes them (versioned: it always reads the member's CURRENT state under the per-member
 * lease and only moves wallet_synced_version upwards, so a refresh can never overwrite a newer balance).
 *
 * Free plan budget: the 5-minute cron enqueues at most REFRESH_RUN_CAP jobs per run, minus jobs already due, and the
 * outbox processes 20 per run (each push is 1-3 Google subrequests). The publish request itself pushes the first few.
 * A new publish restarts the refresh from the beginning (passes must end on the newest revision); re-pushing the
 * same state is harmless (idempotent upsert).
 */
import { id as newId } from '../lib/crypto';
import type { ProgramSnapshot, WalletProvider } from '../wallet/provider';
import { processOutbox } from './outbox';

export const REFRESH_SECTION = 'wallet_refresh';
export const REFRESH_BATCH = 15;
export const REFRESH_RUN_CAP = 20;

export interface RefreshState { revisionId: string; cursor: string | null; total: number; queued: number; startedAt: number }

/**
 * The parts of a program snapshot that a pass OBJECT shows (google.ts objectBody: hero, balance, labels). A publish
 * whose signature is unchanged (e.g. only the terms text) needs the class re-sync only, not one push per pass.
 */
export function objectSignature(p: ProgramSnapshot | null): string {
  if (!p) return '';
  const w = p.wallet;
  return JSON.stringify([
    p.stampsRequired, p.logoUrl, p.shopName, p.accent,
    // roadmap3: heroBand = stamp edge, halfway gift, Original artwork, photo crop/tint: all drawn into the v5 hero
    w ? [w.kind, w.cardName, w.cardColor, w.stampColor, w.heroColor ?? null, w.heroPattern ?? null, w.heroFace ?? null, w.symbol ?? null, w.heroImageUrl, w.challenge ?? null, w.heroBand ?? null, w.googleArt ?? null] : null,
  ]);
}

async function readState(db: D1Database, tenantId: string): Promise<RefreshState | null> {
  const r = await db.prepare(`SELECT json FROM tenant_settings WHERE tenant_id = ? AND section = ?`).bind(tenantId, REFRESH_SECTION).first<{ json: string }>();
  if (!r) return null;
  try {
    const s = JSON.parse(r.json) as RefreshState;
    return typeof s.revisionId === 'string' ? s : null;
  } catch {
    return null;
  }
}

const savedPassesSql = (extra: string) =>
  `FROM members m JOIN wallet_refs w ON w.member_id = m.id AND w.tenant_id = m.tenant_id
   WHERE m.tenant_id = ? AND m.status = 'active' AND (? IS NULL OR w.provider = ?)${extra}`;

/** Start (or restart) the refresh of every saved pass of this shop. Returns how many passes it will update. */
export async function startWalletRefresh(db: D1Database, a: { tenantId: string; revisionId: string; providerMode: string | null; now?: number }): Promise<{ total: number }> {
  const now = a.now ?? Date.now();
  const mode = a.providerMode;
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: savedPassesSql only adds constant SQL; every value is a ? binding
  const total = (await db.prepare(`SELECT COUNT(*) AS n ${savedPassesSql('')}`).bind(a.tenantId, mode, mode).first<{ n: number }>())?.n ?? 0;
  if (total === 0) {
    await db.prepare(`DELETE FROM tenant_settings WHERE tenant_id = ? AND section = ?`).bind(a.tenantId, REFRESH_SECTION).run();
    return { total: 0 };
  }
  const state: RefreshState = { revisionId: a.revisionId, cursor: null, total, queued: 0, startedAt: now };
  await db
    .prepare(
      `INSERT INTO tenant_settings (tenant_id, section, json, updated_by, updated_at) VALUES (?, ?, ?, NULL, ?)
       ON CONFLICT(tenant_id, section) DO UPDATE SET json = excluded.json, version = version + 1, updated_by = NULL, updated_at = excluded.updated_at`,
    )
    .bind(a.tenantId, REFRESH_SECTION, JSON.stringify(state), now)
    .run();
  return { total };
}

/** Enqueue the next slice (at most `max` passes) of this shop's refresh. Returns the member ids queued. */
export async function stepWalletRefresh(db: D1Database, a: { tenantId: string; max: number; providerMode: string | null; now?: number }): Promise<{ memberIds: string[]; done: boolean }> {
  const now = a.now ?? Date.now();
  const st = await readState(db, a.tenantId);
  if (!st) return { memberIds: [], done: true };
  const max = Math.max(1, Math.min(REFRESH_BATCH, a.max));
  const mode = a.providerMode;
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: savedPassesSql only adds constant SQL; every value is a ? binding
  const rows = await db.prepare(`SELECT m.id ${savedPassesSql(' AND (? IS NULL OR m.id > ?)')} ORDER BY m.id LIMIT ?`)
    .bind(a.tenantId, mode, mode, st.cursor, st.cursor, max).all<{ id: string }>();
  const ids = rows.results.map((r) => r.id);
  const done = ids.length < max;
  const next: RefreshState = { ...st, cursor: ids.at(-1) ?? st.cursor, queued: st.queued + ids.length };
  // Claim the slice: only if nobody moved the cursor (or restarted the refresh) since we read it.
  const claim = done
    ? db.prepare(`DELETE FROM tenant_settings WHERE tenant_id = ? AND section = ? AND json_extract(json, '$.revisionId') = ? AND json_extract(json, '$.cursor') IS ?`)
        .bind(a.tenantId, REFRESH_SECTION, st.revisionId, st.cursor)
    : db.prepare(`UPDATE tenant_settings SET json = ?, updated_at = ? WHERE tenant_id = ? AND section = ? AND json_extract(json, '$.revisionId') = ? AND json_extract(json, '$.cursor') IS ?`)
        .bind(JSON.stringify(next), now, a.tenantId, REFRESH_SECTION, st.revisionId, st.cursor);
  const claimed = await claim.run();
  if ((claimed.meta.changes ?? 0) === 0 || ids.length === 0) return { memberIds: [], done: (claimed.meta.changes ?? 0) > 0 && done };
  const marks = ids.map(() => '?').join(', ');
  await db.batch([
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only "?, ?, ..." placeholders are interpolated; every value is a ? binding
    db.prepare(`UPDATE members SET version = version + 1 WHERE tenant_id = ? AND status = 'active' AND id IN (${marks})`).bind(a.tenantId, ...ids),
    ...ids.map((id) =>
      db.prepare(
        `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
         SELECT ?, tenant_id, id, 'wallet_sync', version, 'pending', 0, ?, ?, ? FROM members WHERE id = ? AND tenant_id = ? AND status = 'active'`,
      ).bind(newId('obx'), now, now, now, id, a.tenantId),
    ),
  ]);
  return { memberIds: ids, done };
}

/** Cron: advance pending refreshes within this run's budget (cap minus outbox jobs already due). */
export async function runWalletRefresh(db: D1Database, providerMode: string | null, now = Date.now(), cap = REFRESH_RUN_CAP): Promise<{ tenants: number; queued: number }> {
  const due = (await db.prepare(`SELECT COUNT(*) AS n FROM outbox WHERE status = 'pending' AND next_attempt_at <= ?`).bind(now).first<{ n: number }>())?.n ?? 0;
  let budget = cap - due;
  const out = { tenants: 0, queued: 0 };
  if (budget <= 0) return out;
  const shops = await db.prepare(`SELECT tenant_id FROM tenant_settings WHERE section = ? ORDER BY updated_at LIMIT 5`).bind(REFRESH_SECTION).all<{ tenant_id: string }>();
  for (const { tenant_id } of shops.results) {
    if (budget <= 0) break;
    const r = await stepWalletRefresh(db, { tenantId: tenant_id, max: budget, providerMode, now });
    out.tenants++;
    out.queued += r.memberIds.length;
    budget -= r.memberIds.length;
  }
  return out;
}

/** Owner-facing progress of the current refresh (null when nothing is pending). */
export async function walletRefreshStatus(db: D1Database, tenantId: string): Promise<{ total: number; queued: number; startedAt: string } | null> {
  const st = await readState(db, tenantId);
  return st ? { total: st.total, queued: st.queued, startedAt: new Date(st.startedAt).toISOString() } : null;
}

/** Right after a publish (waitUntil): queue and push the first few passes so a small shop sees the change at once. */
export const KICK_PASSES = 5;
export async function kickWalletRefresh(db: D1Database, provider: WalletProvider, origin: string, tenantId: string): Promise<number> {
  const r = await stepWalletRefresh(db, { tenantId, max: KICK_PASSES, providerMode: provider.mode });
  for (const memberId of r.memberIds) await processOutbox(db, provider, origin, { memberId, limit: 1 }).catch(() => undefined);
  return r.memberIds.length;
}
