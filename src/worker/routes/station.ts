/**
 * Counter tablet (v3.2): customers stamp their own card.
 *  - POST /api/t/:tid/stations            owner/manager: make THIS device the counter tablet -> one-time device token
 *  - GET  /api/t/:tid/stations            owner/manager: list tablets;  POST /api/t/:tid/stations/:id/revoke
 *  - GET  /api/station/code               tablet (x-station-token): the current 20-second code + the join link
 *  - POST /api/public/station/stamp       customer phone: { code, cardTokens[] } -> one stamp on the card of this shop
 * Anti-cheat (what the Counter tablet page promises): the code is an HMAC of the station's server-side secret and
 * the 20-second window, so a photo stops working after ~40 s (current + previous window accepted); the tablet never
 * overrides the cooldown; one stamp per card per visit (cooldown, at least STATION_MIN_GAP_MS); every stamp is a
 * normal visit with the tablet recorded in the audit detail.
 */
import { Hono } from 'hono';
import type { AppEnv } from '../http/types';
import { ApiError, notFound } from '../lib/errors';
import { b64url, id as newId, sha256Hex, timingSafeEqual, token } from '../lib/crypto';
import { requireRole } from '../http/session';
import { LIMITS, edgeLimit, ipKey, rateLimit } from '../http/ratelimit';
import { readJson, str } from '../http/security';
import { recordVisit, audit } from '../services/ledger';
import { memberByToken } from '../services/programs';
import { settleReferral } from '../services/referrals';
import { settleGift } from '../services/gifts';
import { joinPath } from '../services/join-links';
import { earnFor, kickOutbox } from './merchant';
import { cardView } from '../../shared/rules';
import { loadSettings } from './v2';
import { effectiveCooldownMinutes } from '../../shared/schemas/v5';

export const STATION_WINDOW_MS = 20_000;
/** Even with no cooldown set, the tablet gives one stamp per card per hour ("scanning again does nothing"). */
export const STATION_MIN_GAP_MS = 3600_000;
const CODE_RE = /^(stn_[A-Za-z0-9_-]{22})\.(\d{1,12})\.([A-Za-z0-9_-]{16})$/;

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg))).slice(0, 16);
}
export async function stationCode(stationId: string, secret: string, now: number): Promise<{ code: string; window: number; expiresAt: number }> {
  const w = Math.floor(now / STATION_WINDOW_MS);
  return { code: `${stationId}.${w}.${await hmac(secret, `${stationId}.${w}`)}`, window: w, expiresAt: (w + 1) * STATION_WINDOW_MS };
}

const actor = (c: { get: (k: 'actor') => AppEnv['Variables']['actor'] }) => c.get('actor')!;

export const stationAdminRoutes = new Hono<AppEnv>()
  .post('/stations', requireRole('owner'), async (c) => {
    const a = actor(c);
    const b = await readJson(c.req.raw);
    const label = str(b.label, 'label', { max: 40, optional: true }) || null;
    const loc = await c.env.DB.prepare(`SELECT id FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY position, created_at LIMIT 1`).bind(a.tenantId).first<{ id: string }>();
    if (!loc) throw new ApiError(409, 'CONFLICT', 'Add a location first.');
    const t = token();
    const id = newId('stn');
    await c.env.DB.prepare(`INSERT INTO stations (id, tenant_id, location_id, token_hash, secret, label, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, a.tenantId, loc.id, await sha256Hex(t), token(32), label, a.userId, Date.now()).run();
    await audit(c.env.DB, { tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: 'station.created', subjectType: 'station', subjectId: id });
    // The device token is shown once, to the device that asked; only its hash is stored.
    return c.json({ id, stationToken: t }, 201);
  })
  .get('/stations', requireRole('owner'), async (c) => {
    const rows = await c.env.DB.prepare(`SELECT id, label, created_at, last_seen_at, revoked_at FROM stations WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`).bind(actor(c).tenantId).all();
    return c.json({ stations: rows.results });
  })
  .post('/stations/:id/revoke', requireRole('owner'), async (c) => {
    const r = await c.env.DB.prepare(`UPDATE stations SET revoked_at = ? WHERE id = ? AND tenant_id = ? AND revoked_at IS NULL`).bind(Date.now(), c.req.param('id'), actor(c).tenantId).run();
    if (r.meta.changes === 0) throw notFound('Tablet not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'station.revoked', subjectType: 'station', subjectId: c.req.param('id') });
    return c.json({ ok: true });
  });

interface StationRow { id: string; tenant_id: string; location_id: string; secret: string; created_by: string; revoked_at: number | null }

export const stationDeviceRoutes = new Hono<AppEnv>()
  .get('/code', rateLimit(LIMITS.publicCard), async (c) => {
    const t = c.req.header('x-station-token') ?? '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(t)) throw new ApiError(401, 'UNAUTHENTICATED', 'This tablet is not set up. Open Counter tablet in the app.');
    const s = await c.env.DB.prepare(`SELECT id, tenant_id, location_id, secret, created_by, revoked_at FROM stations WHERE token_hash = ?`).bind(await sha256Hex(t)).first<StationRow>();
    if (!s || s.revoked_at) throw new ApiError(401, 'UNAUTHENTICATED', 'This tablet was switched off. Set it up again from Counter tablet.');
    const now = Date.now();
    await c.env.DB.prepare(`UPDATE stations SET last_seen_at = ? WHERE id = ? AND tenant_id = ?`).bind(now, s.id, s.tenant_id).run();
    const p = await c.env.DB.prepare(
      `SELECT t.name, p.id, p.join_code, p.status, pr.stamps_required, pr.reward_text, pr.design_json FROM tenants t JOIN programs p ON p.tenant_id = t.id
       JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE t.id = ? ORDER BY p.created_at LIMIT 1`,
    ).bind(s.tenant_id).first<{ name: string; id: string; join_code: string; status: string; stamps_required: number; reward_text: string; design_json: string | null }>();
    const code = await stationCode(s.id, s.secret, now);
    return c.json({
      shopName: p?.name ?? '',
      accepting: p?.status === 'test' || p?.status === 'live',
      stampUrl: `${c.env.APP_ORIGIN}/s#${code.code}`,
      expiresAt: code.expiresAt,
      windowMs: STATION_WINDOW_MS,
      joinUrl: p ? `${c.env.APP_ORIGIN}${await joinPath(c.env.DB, p)}?src=station` : null,
      stampsRequired: p?.stamps_required ?? null,
      rewardText: p?.reward_text ?? null,
      design: p?.design_json ? JSON.parse(p.design_json) : null,
    });
  });

export const stationPublicRoutes = new Hono<AppEnv>()
  .post('/station/stamp', edgeLimit('RL_JOIN', ipKey), rateLimit(LIMITS.join), async (c) => {
    const b = await readJson(c.req.raw);
    const m = CODE_RE.exec(typeof b.code === 'string' ? b.code : '');
    if (!m) throw new ApiError(400, 'VALIDATION_FAILED', 'That code is not a counter code.');
    const sid = m[1]!, w = m[2]!, sig = m[3]!;
    const now = Date.now();
    const cur = Math.floor(now / STATION_WINDOW_MS);
    const win = Number(w);
    if (win !== cur && win !== cur - 1) throw new ApiError(410, 'CODE_EXPIRED', 'That code has changed. Scan the code on the counter again.');
    const s = await c.env.DB.prepare(`SELECT id, tenant_id, location_id, secret, created_by, revoked_at FROM stations WHERE id = ?`).bind(sid).first<StationRow>();
    // constant-time compare (v4 round 5, HP-SEC-18)
    if (!s || s.revoked_at || !timingSafeEqual(await hmac(s.secret, `${sid}.${win}`), sig)) throw new ApiError(410, 'CODE_EXPIRED', 'That code has changed. Scan the code on the counter again.');
    // Find this shop's card among the cards kept on this phone.
    const tokens = Array.isArray(b.cardTokens) ? (b.cardTokens as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 10) : [];
    let card = null;
    for (const t of tokens) {
      const r = await memberByToken(c.env.DB, t);
      if (r && r.tenant_id === s.tenant_id) { card = r; break; }
    }
    if (!card) throw new ApiError(404, 'NO_CARD_HERE', 'There is no card for this shop on this phone yet. Scan the "New here?" code to get one.');
    const status = await c.env.DB.prepare(`SELECT status FROM programs WHERE id = ?`).bind(card.program_id).first<{ status: string }>();
    if (status?.status !== 'test' && status?.status !== 'live') throw new ApiError(409, 'PROGRAM_NOT_ACCEPTING', 'This shop has paused its card.');
    const rules = await earnFor(c.env.DB, s.tenant_id, card.id);
    if (!rules) throw new ApiError(409, 'COUNTER_ONLY', 'Show your card to the staff, they will take care of it.');
    const gap = Math.max(STATION_MIN_GAP_MS, effectiveCooldownMinutes((await loadSettings(c.env.DB, s.tenant_id)).counter, rules) * 60_000);
    const last = await c.env.DB.prepare(`SELECT created_at FROM visits WHERE tenant_id = ? AND member_id = ? AND status = 'recorded' ORDER BY created_at DESC LIMIT 1`).bind(s.tenant_id, card.id).first<{ created_at: number }>();
    if (last && now - last.created_at < gap) {
      throw new ApiError(409, 'COOLDOWN', 'You already got a stamp on this visit. See you next time!', [{ field: 'lastStampAt', message: String(last.created_at) }]);
    }
    // Same card + same window = the same checkout, so a double scan is one stamp.
    const r = await recordVisit(c.env.DB, { tenantId: s.tenant_id, locationId: s.location_id, memberId: card.id, checkoutRef: `stn-${sid.slice(4, 16)}-${win}-${card.id.slice(4, 16)}`, staffUserId: s.created_by, actorRole: 'staff', quantity: 1 });
    await audit(c.env.DB, { tenantId: s.tenant_id, actorUserId: null, actorRole: 'customer', action: 'station.stamp', subjectType: 'visit', subjectId: r.visit.id, detail: { station: sid } });
    if (!r.duplicate) {
      const f = await settleReferral(c.env.DB, s.tenant_id, card.id).catch(() => ({ rewarded: false, referrerMemberId: undefined }));
      if (f.referrerMemberId) kickOutbox(c, f.referrerMemberId);
      if (f.rewarded) r.member = (await c.env.DB.prepare(`SELECT * FROM members WHERE id = ? AND tenant_id = ?`).bind(card.id, card.tenant_id).first()) as typeof r.member;
      await settleGift(c.env.DB, s.tenant_id, card.id).catch(() => null);
    }
    kickOutbox(c, card.id);
    const req = await c.env.DB.prepare(`SELECT pr.stamps_required FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.id = ? AND p.tenant_id = ?`).bind(card.program_id, card.tenant_id).first<{ stamps_required: number }>();
    return c.json({ ok: true, duplicate: r.duplicate, stamps: r.member.stamps, view: cardView(r.member.stamps, req?.stamps_required ?? 8), memberCode: card.member_code }, r.duplicate ? 200 : 201);
  });
