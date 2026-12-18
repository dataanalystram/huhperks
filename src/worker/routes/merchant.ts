/**
 * Merchant API: /api/shops (create on first save) and /api/t/:tid/* (owner/staff).
 * Every handler resolves the caller's role for :tid first (requireRole) and passes tenantId into
 * every query, so a foreign or unknown id is always a 404 and never touches another shop's rows.
 */
import { expireWithRetry } from '../services/wallet-expire';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../http/types';
import { ApiError, notFound } from '../lib/errors';
import { id as newId, sha256Hex, token } from '../lib/crypto';
import { requireRole, requireUser } from '../http/session';
import { settleReferral } from '../services/referrals';
import { openGift, settleGift, useGift } from '../services/gifts';
import { openOffers, useOffer } from '../services/offers';
import { currentSlug, joinPath, slugProblem } from '../services/join-links';
import { idempotent } from '../http/idempotency';
import { LIMITS, edgeLimit, rateLimit, userKey } from '../http/ratelimit';
import { REF_RE, readJson, str } from '../http/security';
import { statusCopy, validateProgram } from '../../shared/program';
import { cardView } from '../../shared/rules';
import { recordVisit, redeemReward, reverseRedemption, reverseVisit, audit, type MemberState } from '../services/ledger';
import {
  createTenantWithOwner, deleteMember, getProgramForTenant, getRevision, memberByCode, publishChecks, revisionToInput, revisionV2, saveRevision, setStatus,
  type RevisionV2,
} from '../services/programs';
import { momentFor } from '../services/programs';
import { TICKET_POLICY_MS, normaliseReference, redemptionReference } from '../../shared/studio';
import { COUNTER_READY_KINDS, PROGRAM_KINDS, parseKindConfig, stampsRequiredFor, type ProgramKind, type KindConfig } from '../../shared/schemas/programs';
import { parseDesign } from '../../shared/schemas/design';
import type { ProgramInput } from '../../shared/program';
import { processOutbox, requeueDead } from '../services/outbox';
import { storeLogo, MAX_LOGO_BYTES } from '../services/assets';
import { walletProvider, walletModeOf } from '../wallet';
import { myShops } from './auth';
import { exportTenant } from '../services/export';
import { loadSettings, shopZone } from './v2';
import { effectiveCooldownMinutes } from '../../shared/schemas/v5';
import { zoneParts } from '../../shared/tz';
import { hourInQuiet } from '../../shared/challenge';
import { challengeState, claimChallenge, recordCheckIn } from '../services/challenge';

/** Per-person staff permissions set on the Team page (defaults: may redeem and sell, no bonus stamps, no reports). */
async function staffPerms(c: Context<AppEnv>): Promise<{ redeem: boolean; bonus: boolean; sell: boolean; reports: boolean }> {
  const a = actor(c);
  const d = { redeem: true, bonus: false, sell: true, reports: false };
  if (a.role !== 'staff') return { redeem: true, bonus: true, sell: true, reports: true };
  const r = await c.env.DB.prepare(`SELECT permissions_json FROM tenant_users WHERE tenant_id = ? AND user_id = ?`).bind(a.tenantId, a.userId).first<{ permissions_json: string }>();
  try { return { ...d, ...(JSON.parse(r?.permissions_json ?? '{}') as object) }; } catch { return d; }
}

export const STAFF_UNDO_WINDOW_MS = 30 * 60_000;
export const INVITE_TTL_MS = 72 * 3600_000;

function actor(c: Context<AppEnv>) {
  return c.get('actor');
}

async function programState(c: Context<AppEnv>, tenantId: string) {
  const p = await getProgramForTenant(c.env.DB, tenantId);
  if (!p) return null;
  const rev = p.current_revision_id ? await getRevision(c.env.DB, p.current_revision_id) : null;
  const provider = walletProvider(c.env);
  const cls = await c.env.DB.prepare(`SELECT verified_at FROM wallet_classes WHERE program_id = ? AND provider = 'google' AND tenant_id = ?`).bind(p.id, tenantId).first<{ verified_at: number | null }>();
  const loc = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM locations WHERE tenant_id = ? AND archived_at IS NULL`).bind(tenantId).first<{ n: number }>();
  const base = { hasRevision: Boolean(rev), hasLocation: (loc?.n ?? 0) > 0, walletMode: walletModeOf(c.env), issuerVerified: Boolean(provider?.mode === 'google' && cls?.verified_at) };
  return {
    id: p.id,
    status: p.status,
    statusText: statusCopy(p.status, walletModeOf(c.env)),
    joinUrl: `${c.env.APP_ORIGIN}${await joinPath(c.env.DB, p)}`,
    joinSlug: await currentSlug(c.env.DB, p.id),
    joinCode: p.join_code,
    revision: rev ? { id: rev.id, number: rev.revision, ...revisionToInput(rev), ...revisionV2(rev), logoUrl: rev.logo_asset_id ? `${c.env.APP_ORIGIN}/media/${rev.logo_asset_id}` : null, logoAssetId: rev.logo_asset_id } : null,
    checks: { test: publishChecks({ ...base, target: 'test' }), live: publishChecks({ ...base, target: 'live' }) },
    wallet: { mode: provider?.mode ?? 'off', label: provider?.label ?? 'Wallet not configured' },
  };
}

function memberJson(m: MemberState & { member_code?: string }, required: number) {
  return {
    id: m.id,
    stamps: m.stamps,
    view: cardView(m.stamps, required),
    walletSync: m.wallet_synced_version >= m.version ? 'synced' : 'pending',
    version: m.version,
  };
}

async function requiredFor(db: D1Database, tenantId: string, programId: string): Promise<number> {
  const r = await db.prepare(`SELECT pr.stamps_required FROM programs p JOIN program_revisions pr ON pr.id = p.current_revision_id WHERE p.id = ? AND p.tenant_id = ?`).bind(programId, tenantId).first<{ stamps_required: number }>();
  return r?.stamps_required ?? 10;
}

/** Staff pinned to a location may only act there; owners pick any active location (default: first). */
async function resolveLocation(c: Context<AppEnv>, requested: unknown): Promise<string> {
  const a = actor(c);
  if (a.role === 'staff' && a.locationId) {
    if (requested && requested !== a.locationId) throw notFound('Location not found');
    return a.locationId;
  }
  if (typeof requested === 'string' && requested) {
    const ok = await c.env.DB.prepare(`SELECT id FROM locations WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`).bind(requested, a.tenantId).first();
    if (!ok) throw notFound('Location not found');
    return requested;
  }
  const first = await c.env.DB.prepare(`SELECT id FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY created_at LIMIT 1`).bind(a.tenantId).first<{ id: string }>();
  if (!first) throw notFound('Location not found');
  return first.id;
}

export function kickOutbox(c: Context<AppEnv>, memberId: string) {
  const provider = walletProvider(c.env);
  if (!provider) return;
  c.executionCtx.waitUntil(processOutbox(c.env.DB, provider, c.env.APP_ORIGIN, { memberId, limit: 3 }).then(() => undefined, () => undefined));
}

export const shopRoutes = new Hono<AppEnv>()
  /** Sign-in-on-save: the first save of a draft creates the shop, its first location and program. */
  .post('/', requireUser, idempotent(), async (c) => {
    const u = c.get('user')!;
    const b = await readJson(c.req.raw, 32_768);
    const v2 = b.v2 === undefined ? null : parseV2(b.v2);
    const raw = { ...(b.program as Record<string, unknown>) };
    if (v2) applyV2ToInput(raw, v2);
    const v = validateProgram(raw);
    if (!v.ok) throw new ApiError(400, 'VALIDATION_FAILED', 'Some card details need fixing', v.errors);
    const existing = await myShops(c.env.DB, u.id);
    if (existing.some((s) => s.role === 'owner')) throw new ApiError(409, 'CONFLICT', 'You already own a shop. Edit it from your dashboard.');
    const { tenantId, locationId } = await createTenantWithOwner(c.env.DB, {
      userId: u.id,
      tenantName: v.value.shopName,
      locationName: typeof b.locationName === 'string' && b.locationName.trim() ? str(b.locationName, 'locationName', { max: 60 }) : 'Main shop',
    });
    await saveRevision(c.env.DB, { tenantId, userId: u.id, input: v.value, v2 });
    return c.json({ tenantId, locationId, program: await programState(c, tenantId) }, 201);
  });

/** 404 unless this card id belongs to the caller's shop (v4 audit HP-SEC-15; numbered 14 in an earlier comment, which clashed with the 11 Dec audit's HP-SEC-14). */
async function ownMember(c: Context<AppEnv>, id: string): Promise<void> {
  if (!/^mbr_[A-Za-z0-9_-]{22}$/.test(id)) throw notFound('Card not found');
  const r = await c.env.DB.prepare(`SELECT 1 FROM members WHERE id = ? AND tenant_id = ?`).bind(id, actor(c).tenantId).first();
  if (!r) throw notFound('Card not found');
}

export const tenantRoutes = new Hono<AppEnv>()
  // ------------------------------------------------------------ program (owner)
  .get('/program', requireRole('owner', 'staff'), async (c) => {
    const p = await programState(c, actor(c).tenantId);
    if (!p) throw notFound('Program not found');
    return c.json({ program: p, role: actor(c).role });
  })
  .put('/program', requireRole('owner'), idempotent({ required: false }), async (c) => {
    const b = await readJson(c.req.raw, 32_768);
    const v2 = b.v2 === undefined ? null : parseV2(b.v2);
    const raw = { ...(b.program as Record<string, unknown>) };
    if (v2) applyV2ToInput(raw, v2);
    const v = validateProgram(raw);
    if (!v.ok) throw new ApiError(400, 'VALIDATION_FAILED', 'Some card details need fixing', v.errors);
    if (v2 && !COUNTER_READY_KINDS.includes(v2.kind)) {
      const current = await getProgramForTenant(c.env.DB, actor(c).tenantId);
      if (current?.status === 'live') throw new ApiError(409, 'CONFLICT', 'That card type is design-only. Your live card has not changed.');
    }
    if (v2?.kind === 'challenge') {
      // design-2: the evening reminder must sit outside the shop's quiet hours (Messages > Never too much)
      const hour = (v2.config as KindConfig['challenge']).reminderHour;
      const q = (await loadSettings(c.env.DB, actor(c).tenantId)).messaging;
      if (hour != null && hourInQuiet(hour, q)) throw new ApiError(400, 'VALIDATION_FAILED', 'That reminder time is inside your quiet hours', [{ field: 'config.reminderHour', message: 'Pick an earlier time or change your quiet hours in Messages' }]);
    }
    const logo = b.logoAssetId === null ? null : typeof b.logoAssetId === 'string' ? b.logoAssetId : (await currentLogo(c));
    await saveRevision(c.env.DB, { tenantId: actor(c).tenantId, userId: actor(c).userId, input: v.value, logoAssetId: logo, v2 });
    return c.json({ program: await programState(c, actor(c).tenantId) });
  })
  .post('/program/logo', requireRole('owner'), async (c) => {
    const len = Number(c.req.header('content-length') ?? '0');
    if (len > MAX_LOGO_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Logo must be 256 KB or smaller');
    const buf = new Uint8Array(await c.req.arrayBuffer());
    const a = await storeLogo(c.env.DB, actor(c).tenantId, (c.req.header('content-type') ?? '').toLowerCase(), buf);
    return c.json({ assetId: a.id, url: `${c.env.APP_ORIGIN}/media/${a.id}` }, 201);
  })
  .post('/program/status', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const target = b.status;
    if (target !== 'test' && target !== 'live' && target !== 'paused') throw new ApiError(400, 'VALIDATION_FAILED', 'status must be test, live or paused');
    const st = await programState(c, actor(c).tenantId);
    if (!st) throw notFound('Program not found');
    if (target === 'live' && st.revision && !COUNTER_READY_KINDS.includes(st.revision.kind)) {
      throw new ApiError(409, 'CONFLICT', 'This card type is not enabled at the counter yet.');
    }
    if (target === 'live' && walletModeOf(c.env) === 'google') {
      // Verify the issuer for real before allowing live (no issuer settings are changed).
      const provider = walletProvider(c.env);
      const ok = provider ? await provider.verifyIssuer() : null;
      if (ok?.ok) {
        await c.env.DB.prepare(
          `INSERT INTO wallet_classes (program_id, provider, tenant_id, class_id, revision_id, verified_at) VALUES (?, 'google', ?, ?, '', ?)
           ON CONFLICT(program_id, provider) DO UPDATE SET verified_at = excluded.verified_at`,
        ).bind(st.id, actor(c).tenantId, provider!.classId(actor(c).tenantId, st.id), Date.now()).run();
      }
    }
    const fresh = (await programState(c, actor(c).tenantId))!;
    const checks = target === 'paused' ? undefined : fresh.checks[target];
    await setStatus(c.env.DB, { tenantId: actor(c).tenantId, userId: actor(c).userId, status: target, checks });
    return c.json({ program: await programState(c, actor(c).tenantId) });
  })
  // ------------------------------------------------------------ locations + staff (owner)
  .get('/locations', requireRole('owner', 'staff'), async (c) => {
    const r = await c.env.DB.prepare(`SELECT id, name, address, created_at FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY created_at`).bind(actor(c).tenantId).all();
    return c.json({ locations: r.results });
  })
  .post('/locations', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const name = str(b.name, 'name', { max: 60 });
    const address = str(b.address, 'address', { max: 160, optional: true }) || null;
    const id = newId('loc');
    await c.env.DB.prepare(`INSERT INTO locations (id, tenant_id, name, address, created_at) VALUES (?, ?, ?, ?, ?)`).bind(id, actor(c).tenantId, name, address, Date.now()).run();
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'location.created', subjectType: 'location', subjectId: id });
    return c.json({ id, name, address }, 201);
  })
  .get('/staff', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const staff = await c.env.DB.prepare(
      `SELECT tu.user_id, tu.role, tu.location_id, tu.created_at, u.display_name, u.email FROM tenant_users tu JOIN users u ON u.id = tu.user_id
       WHERE tu.tenant_id = ? AND tu.revoked_at IS NULL ORDER BY tu.created_at`,
    ).bind(t).all();
    const invites = await c.env.DB.prepare(
      `SELECT id, role, location_id, label, created_at, expires_at, accepted_at, revoked_at FROM invites WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50`,
    ).bind(t).all();
    return c.json({ staff: staff.results, invites: invites.results });
  })
  .post('/invites', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const loc = await resolveLocation(c, b.locationId);
    const label = str(b.label, 'label', { max: 40, optional: true }) || null;
    // v3.2: Staff or Manager. Only the owner can make managers.
    const role = b.role === 'manager' ? 'manager' : 'staff';
    if (role === 'manager' && actor(c).role !== 'owner') throw new ApiError(403, 'FORBIDDEN', 'Only the shop owner can add a manager');
    const t = token();
    const id = newId('inv');
    const now = Date.now();
    await c.env.DB.prepare(
      `INSERT INTO invites (id, tenant_id, token_hash, role, location_id, label, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, actor(c).tenantId, await sha256Hex(t), role, loc, label, actor(c).userId, now, now + INVITE_TTL_MS).run();
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'invite.created', subjectType: 'invite', subjectId: id, detail: { role } });
    // The token is shown once to the owner and stored only as a hash.
    return c.json({ id, inviteUrl: `${c.env.APP_ORIGIN}/invite#${t}`, expiresAt: now + INVITE_TTL_MS }, 201);
  })
  .post('/invites/:id/revoke', requireRole('owner'), async (c) => {
    // Only the owner makes managers, so only the owner may cancel a manager invite; managers cancel staff invites
    // (v4 round 5 audit HP-SEC-16: a manager could cancel the owner's pending manager invites).
    const scope = actor(c).role === 'owner' ? '' : ` AND role = 'staff'`;
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    const r = await c.env.DB.prepare(`UPDATE invites SET revoked_at = ? WHERE id = ? AND tenant_id = ? AND accepted_at IS NULL AND revoked_at IS NULL${scope}`)
      .bind(Date.now(), c.req.param('id'), actor(c).tenantId).run();
    if (r.meta.changes === 0) throw notFound('Invite not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'invite.revoked', subjectType: 'invite', subjectId: c.req.param('id') });
    return c.json({ ok: true });
  })
  .post('/staff/:userId/revoke', requireRole('owner'), async (c) => {
    const uid = c.req.param('userId');
    if (uid === actor(c).userId) throw new ApiError(409, 'CONFLICT', 'You cannot remove yourself');
    // Managers remove staff; the owner removes staff and managers. Nobody removes the owner.
    const removable = actor(c).role === 'owner' ? `role IN ('staff','manager')` : `role = 'staff'`;
    const r = await c.env.DB.prepare(`UPDATE tenant_users SET revoked_at = ? WHERE tenant_id = ? AND user_id = ? AND ${removable} AND revoked_at IS NULL`) // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
      .bind(Date.now(), actor(c).tenantId, uid).run();
    if (r.meta.changes === 0) throw notFound('Staff member not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'staff.revoked', subjectType: 'user', subjectId: uid });
    return c.json({ ok: true });
  })
  // ------------------------------------------------------------ counter (owner + staff)
  /** Look up a card by the code in the customer's pass. Looking up NEVER awards a stamp. */
  .post('/lookup', requireRole('owner', 'staff'), rateLimit(LIMITS.lookup), async (c) => {
    const b = await readJson(c.req.raw);
    const code = typeof b.code === 'string' ? b.code : '';
    const m = await memberByCode(c.env.DB, actor(c).tenantId, code);
    if (!m) throw notFound('No card with that code at this shop');
    const required = await requiredFor(c.env.DB, actor(c).tenantId, m.program_id);
    const last = await c.env.DB.prepare(`SELECT id, created_at, status FROM visits WHERE tenant_id = ? AND member_id = ? ORDER BY created_at DESC LIMIT 1`).bind(actor(c).tenantId, m.id).first();
    const cu = await c.env.DB.prepare(`SELECT cu.first_name, m.visit_count FROM members m LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id WHERE m.id = ? AND m.tenant_id = ?`).bind(m.id, actor(c).tenantId).first<{ first_name: string | null; visit_count: number }>();
    return c.json({ member: { ...memberJson(m as unknown as MemberState, required), memberCode: m.member_code, lastVisit: last ?? null, firstName: cu?.first_name ?? null, visitCount: cu?.visit_count ?? 0, gift: await openGift(c.env.DB, actor(c).tenantId, m.id), challenge: await challengeState(c.env.DB, actor(c).tenantId, m.id) } });
  })
  // v3.2 custom join link: /j/<slug>; every slug used keeps working
  .put('/join-link', requireRole('owner'), rateLimit(LIMITS.staffWrite), async (c) => {
    const b = await readJson(c.req.raw);
    const slug = typeof b.slug === 'string' ? b.slug.trim().toLowerCase() : '';
    const bad = slugProblem(slug);
    if (bad) throw new ApiError(400, 'VALIDATION_FAILED', bad, [{ field: 'slug', message: bad }]);
    const t = actor(c).tenantId;
    const p = await c.env.DB.prepare(`SELECT id, join_code FROM programs WHERE tenant_id = ? ORDER BY created_at LIMIT 1`).bind(t).first<{ id: string; join_code: string }>();
    if (!p) throw notFound('Make your card first');
    const owner = await c.env.DB.prepare(`SELECT tenant_id FROM join_slugs WHERE slug = ?`).bind(slug).first<{ tenant_id: string }>();
    if (owner && owner.tenant_id !== t) throw new ApiError(409, 'CONFLICT', 'Another shop has that link. Pick another.');
    // Re-using one of your own old slugs makes it current again.
    await c.env.DB.prepare(`INSERT INTO join_slugs (slug, tenant_id, program_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET created_at = excluded.created_at WHERE join_slugs.tenant_id = excluded.tenant_id`).bind(slug, t, p.id, Date.now()).run();
    await audit(c.env.DB, { tenantId: t, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'join_link.set', subjectType: 'program', subjectId: p.id, detail: { slug } });
    return c.json({ joinUrl: `${c.env.APP_ORIGIN}/j/${slug}`, slug });
  })
  // v3.2 tracked offers: open offers on a card; staff mark one used (once, before its last day)
  .get('/members/:id/offers', requireRole('owner', 'staff'), async (c) => {
    // v4 audit (HP-SEC-15): a card id from another shop answers 404, not an empty list, like every other member route.
    await ownMember(c, c.req.param('id'));
    return c.json({ offers: await openOffers(c.env.DB, actor(c).tenantId, c.req.param('id')) });
  })
  .post('/members/:id/offers/:oid/use', requireRole('owner', 'staff'), rateLimit(LIMITS.staffWrite), async (c) => {
    const id = c.req.param('id'), oid = c.req.param('oid');
    if (!/^cof_[A-Za-z0-9_-]{10,40}$/.test(oid) || !(await useOffer(c.env.DB, actor(c).tenantId, id, oid))) throw notFound('No open offer like that on this card');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'offer.used', subjectType: 'member', subjectId: id, detail: { offer: oid } });
    return c.json({ ok: true });
  })
  // v3.2 A gift on the way: the gift waiting on a card, and giving it at the counter (once)
  .get('/members/:id/gift', requireRole('owner', 'staff'), async (c) => {
    const id = c.req.param('id');
    await ownMember(c, id);
    return c.json({ gift: await openGift(c.env.DB, actor(c).tenantId, id) });
  })
  .post('/members/:id/gift/use', requireRole('owner', 'staff'), rateLimit(LIMITS.staffWrite), async (c) => {
    const id = c.req.param('id');
    const b = await readJson(c.req.raw);
    const giftId = str(b.giftId, 'giftId', { max: 64, pattern: /^gft_[A-Za-z0-9_-]{10,40}$/ });
    if (!(await useGift(c.env.DB, actor(c).tenantId, id, giftId, actor(c).userId))) throw notFound('No gift waiting on this card');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'gift.given', subjectType: 'member', subjectId: id, detail: { gift: giftId } });
    return c.json({ ok: true });
  })
  // ------------------------------------------------------------ design-2: Challenge cards at the counter
  .post('/members/:id/checkin', requireRole('owner', 'staff'), edgeLimit('RL_STAMP', userKey), rateLimit(LIMITS.staffWrite), async (c) => {
    const id = c.req.param('id');
    const own = await c.env.DB.prepare(`SELECT 1 FROM members WHERE id = ? AND tenant_id = ? AND status = 'active'`).bind(id, actor(c).tenantId).first();
    if (!own) throw notFound('No card with that id at this shop');
    const r = await recordCheckIn(c.env.DB, { tenantId: actor(c).tenantId, memberId: id, actorUserId: actor(c).userId });
    if (r.outcome !== 'closed' && r.outcome !== 'already' && r.outcome !== 'ready') kickOutbox(c, id);
    return c.json({ outcome: r.outcome, restarted: r.restarted, challenge: r.state }, r.outcome === 'started' || r.outcome === 'counted' || r.outcome === 'pending' ? 201 : 200);
  })
  .post('/members/:id/claim', requireRole('owner', 'staff'), edgeLimit('RL_STAMP', userKey), rateLimit(LIMITS.staffWrite), async (c) => {
    const id = c.req.param('id');
    const own = await c.env.DB.prepare(`SELECT 1 FROM members WHERE id = ? AND tenant_id = ? AND status = 'active'`).bind(id, actor(c).tenantId).first();
    if (!own) throw notFound('No card with that id at this shop');
    if (actor(c).role === 'staff' && !(await staffPerms(c)).redeem) throw new ApiError(403, 'FORBIDDEN', 'You cannot give rewards. Ask the owner or a manager.');
    const state = await claimChallenge(c.env.DB, { tenantId: actor(c).tenantId, memberId: id, actorUserId: actor(c).userId });
    kickOutbox(c, id);
    return c.json({ challenge: state });
  })
  .post('/visits', requireRole('owner', 'staff'), edgeLimit('RL_STAMP', userKey), rateLimit(LIMITS.staffWrite), idempotent(), async (c) => {
    const b = await readJson(c.req.raw);
    const memberId = str(b.memberId, 'memberId', { max: 64, pattern: /^mbr_[A-Za-z0-9_-]{22}$/ });
    const checkoutRef = str(b.checkoutRef, 'checkoutRef', { max: 64, pattern: REF_RE });
    const locationId = await resolveLocation(c, b.locationId);
    const asked = b.quantity === undefined ? 1 : b.quantity;
    if (asked !== 1 && asked !== 2 && asked !== 3) throw new ApiError(400, 'VALIDATION_FAILED', 'quantity must be 1, 2 or 3', [{ field: 'quantity', message: '1, 2 or 3' }]);
    // B6 (real Wallet test): only stamp-taking cards (stamps, spin) take a stamp here. Any other kind would bump the
    // hidden stamp count and the card JSON would show stamp progress the pass does not. A Challenge card has its own
    // check-in (POST /members/{id}/checkin); the error names it so a client can route there.
    const kind = await cardKindOf(c.env.DB, actor(c).tenantId, memberId);
    if (kind && !STAMP_KINDS.has(kind)) {
      throw new ApiError(409, 'CARD_KIND_NO_STAMPS', kind === 'challenge' ? 'This is a challenge card: check them in instead of stamping.' : 'This card does not collect stamps.', [
        { field: 'kind', message: kind },
        ...(kind === 'challenge' ? [{ field: 'checkinPath', message: `/api/t/${actor(c).tenantId}/members/${memberId}/checkin` }] : []),
      ]);
    }
    const rules = await earnFor(c.env.DB, actor(c).tenantId, memberId);
    // Cooldown (D2): the shop's wait between stamps (Shop details > Counter; 0 = off), else the card's own. A second
    // stamp inside it needs an explicit "Stamp again" from someone allowed to; every override is audited.
    // The checkout-ref replay guard below runs whatever the cooldown is: a retried checkout never stamps twice.
    const replay = await c.env.DB.prepare(`SELECT 1 FROM visits WHERE tenant_id = ? AND location_id = ? AND checkout_ref = ?`).bind(actor(c).tenantId, locationId, checkoutRef).first();
    let reason: 'double_day' | 'override_cooldown' | null = null;
    const coolMin = rules ? effectiveCooldownMinutes((await loadSettings(c.env.DB, actor(c).tenantId)).counter, rules) : 0;
    let overrideOf: number | null = null;
    if (!replay && rules && coolMin > 0) {
      const last = await c.env.DB.prepare(`SELECT created_at FROM visits WHERE tenant_id = ? AND member_id = ? AND status = 'recorded' ORDER BY created_at DESC LIMIT 1`).bind(actor(c).tenantId, memberId).first<{ created_at: number }>();
      if (last && Date.now() - last.created_at < coolMin * 60_000) {
        // Owner and managers may always stamp again; staff when the shop lets anyone, or when Team gave them bonus stamps.
        const mayOverride = actor(c).role !== 'staff' || rules.restampBy === 'anyone' || (await staffPerms(c)).bonus;
        if (b.stampAgain !== true || !mayOverride) {
          throw new ApiError(409, 'COOLDOWN', mayOverride ? 'Stamped recently. Confirm to stamp again.' : 'Stamped recently. Ask the owner or a manager to stamp it again.', [
            { field: 'lastStampAt', message: String(last.created_at) },
            { field: 'cooldownHours', message: String(Math.round((coolMin / 60) * 10) / 10) },
            { field: 'cooldownMinutes', message: String(coolMin) },
            { field: 'mayOverride', message: String(mayOverride) },
          ]);
        }
        reason = 'override_cooldown';
        overrideOf = last.created_at;
      }
    }
    const shopDay = zoneParts(await shopZone(c.env.DB, actor(c).tenantId), Date.now()).weekday;
    const doubled = Boolean(rules?.doubleDays.includes(shopDay));
    if (doubled) reason = reason ?? 'double_day';
    const quantity = asked * (doubled ? 2 : 1);
    const r = await recordVisit(c.env.DB, { tenantId: actor(c).tenantId, locationId, memberId, checkoutRef, staffUserId: actor(c).userId, actorRole: actor(c).role, quantity, reason });
    if (!r.duplicate && overrideOf !== null) {
      await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'visit.cooldown_override', subjectType: 'visit', subjectId: r.visit.id, detail: { member: memberId, cooldownMinutes: coolMin, lastStampAt: overrideOf } });
    }
    const t = b.timing as { msScanToConfirm?: unknown; method?: unknown } | undefined;
    if (!r.duplicate && t && Number.isInteger(t.msScanToConfirm) && (t.method === 'camera' || t.method === 'manual')) {
      const ms = Math.min(Math.max(Number(t.msScanToConfirm), 0), 600_000);
      await c.env.DB.prepare(`INSERT INTO checkout_timings (id, tenant_id, visit_id, ms_scan_to_confirm, method, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .bind(newId('tim'), actor(c).tenantId, r.visit.id, ms, t.method, Date.now()).run();
    }
    // v3.2 Bring a friend: a referred customer's first stamp gives both cards the extra stamps
    let friend = false;
    if (!r.duplicate) {
      const f = await settleReferral(c.env.DB, actor(c).tenantId, memberId).catch(() => ({ rewarded: false, referrerMemberId: undefined }));
      friend = f.rewarded;
      if (f.referrerMemberId) kickOutbox(c, f.referrerMemberId);
    }
    kickOutbox(c, memberId);
    const required = await requiredFor(c.env.DB, actor(c).tenantId, r.member.program_id);
    const giftNow = r.duplicate ? null : await settleGift(c.env.DB, actor(c).tenantId, memberId).catch(() => null);
    const gift = giftNow ?? (await openGift(c.env.DB, actor(c).tenantId, memberId));
    if (friend) r.member = (await c.env.DB.prepare(`SELECT * FROM members WHERE id = ? AND tenant_id = ?`).bind(memberId, actor(c).tenantId).first()) as typeof r.member;
    return c.json({ friendBonus: friend, gift, giftEarnedNow: Boolean(giftNow), visit: { id: r.visit.id, status: r.visit.status, createdAt: r.visit.created_at, checkoutRef: r.visit.checkout_ref, quantity: r.visit.quantity, doubled }, duplicate: r.duplicate, member: memberJson(r.member, required) }, r.duplicate ? 200 : 201);
  })
  .post('/visits/:id/reverse', requireRole('owner', 'staff'), rateLimit(LIMITS.staffWrite), async (c) => {
    const b = await readJson(c.req.raw);
    const reason = str(b.reason, 'reason', { max: 120 });
    const a = actor(c);
    if (a.role === 'staff') {
      const v = await c.env.DB.prepare(`SELECT created_at, staff_user_id FROM visits WHERE id = ? AND tenant_id = ?`).bind(c.req.param('id'), a.tenantId).first<{ created_at: number; staff_user_id: string }>();
      if (!v) throw notFound('Visit not found');
      if (Date.now() - v.created_at > STAFF_UNDO_WINDOW_MS) throw new ApiError(403, 'FORBIDDEN', 'Staff can undo a visit within 30 minutes. Ask the owner to reverse older visits.');
    }
    const r = await reverseVisit(c.env.DB, { tenantId: a.tenantId, id: c.req.param('id'), actorUserId: a.userId, actorRole: a.role, reason, locationScope: a.role === 'staff' ? a.locationId : null });
    kickOutbox(c, r.member.id);
    const required = await requiredFor(c.env.DB, a.tenantId, r.member.program_id);
    return c.json({ visit: { id: r.visit.id, status: 'reversed' }, member: memberJson(r.member, required) });
  })
  .post('/redemptions', requireRole('owner', 'staff'), edgeLimit('RL_STAMP', userKey), rateLimit(LIMITS.staffWrite), idempotent(), async (c) => {
    const b = await readJson(c.req.raw);
    const memberId = str(b.memberId, 'memberId', { max: 64, pattern: /^mbr_[A-Za-z0-9_-]{22}$/ });
    const redemptionRef = str(b.redemptionRef, 'redemptionRef', { max: 64, pattern: REF_RE });
    const locationId = await resolveLocation(c, b.locationId);
    if (actor(c).role === 'staff' && !(await staffPerms(c)).redeem) throw new ApiError(403, 'FORBIDDEN', 'You cannot give rewards. Ask the owner or a manager.');
    const pid = await c.env.DB.prepare(`SELECT program_id FROM members WHERE id = ? AND tenant_id = ?`).bind(memberId, actor(c).tenantId).first<{ program_id: string }>();
    const moment = pid ? await momentFor(c.env.DB, actor(c).tenantId, pid.program_id) : null;
    const r = await redeemReward(c.env.DB, { tenantId: actor(c).tenantId, locationId, memberId, redemptionRef, staffUserId: actor(c).userId, actorRole: actor(c).role, bonusStamps: moment?.thankYouStamps ?? 0 });
    kickOutbox(c, memberId);
    const required = await requiredFor(c.env.DB, actor(c).tenantId, r.member.program_id);
    return c.json({ redemption: { id: r.redemption.id, rewardText: r.redemption.reward_text, stampsUsed: r.redemption.stamps_used, bonusStamps: r.redemption.bonus_stamps ?? 0, createdAt: r.redemption.created_at }, duplicate: r.duplicate, member: memberJson(r.member, required) }, r.duplicate ? 200 : 201);
  })
  .post('/redemptions/:id/reverse', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const reason = str(b.reason, 'reason', { max: 120 });
    const r = await reverseRedemption(c.env.DB, { tenantId: actor(c).tenantId, id: c.req.param('id'), actorUserId: actor(c).userId, actorRole: actor(c).role, reason });
    kickOutbox(c, r.member.id);
    const required = await requiredFor(c.env.DB, actor(c).tenantId, r.member.program_id);
    return c.json({ redemption: { id: r.redemption.id, status: 'reversed' }, member: memberJson(r.member, required) });
  })
  /**
   * Reward Studio: staff check the reference on a customer's live metal card (src/shared/studio.ts
   * redemptionReference). Tenant-scoped; another shop's reference is a 404. Read-only.
   */
  .get('/redemptions/by-ref/:ref', requireRole('owner', 'staff'), rateLimit(LIMITS.lookup), async (c) => {
    const want = normaliseReference(c.req.param('ref'));
    if (!want) throw notFound('No reward with that reference');
    // references are derived (sha-256 of the id), so check this shop's rewards of the last day; tickets live 15 minutes
    const rows = await c.env.DB.prepare(
      `SELECT r.id, r.reward_text, r.status, r.created_at, r.source, substr(m.member_code, -4) AS card_tail
       FROM redemptions r JOIN members m ON m.id = r.member_id AND m.tenant_id = r.tenant_id
       WHERE r.tenant_id = ? AND r.created_at > ? ORDER BY r.created_at DESC LIMIT 500`,
    ).bind(actor(c).tenantId, Date.now() - 24 * 3600_000).all<{ id: string; reward_text: string; status: string; created_at: number; source: string | null; card_tail: string }>();
    let r: (typeof rows.results)[number] | undefined;
    for (const row of rows.results) if ((await redemptionReference(row.id)) === want) { r = row; break; }
    if (!r) throw notFound('No reward with that reference');
    const expiresAt = r.created_at + TICKET_POLICY_MS;
    return c.json({ redemption: { reference: want, reward: r.reward_text, status: r.status, source: r.source === 'customer' ? 'customer' : 'staff', redeemedAtIso: new Date(r.created_at).toISOString(), expiresAt, live: r.status === 'redeemed' && Date.now() < expiresAt, cardTail: r.card_tail } });
  })
  // ------------------------------------------------------------ dashboard (owner)
  .get('/activity', requireRole('owner', 'staff'), async (c) => {
    const a = actor(c);
    const loc = a.role === 'staff' ? a.locationId : null;
    const visits = await c.env.DB.prepare(
      `SELECT v.id, v.member_id, v.location_id, v.checkout_ref, v.status, v.created_at, v.reversed_at, v.reason, u.display_name AS staff_name,
              substr(m.member_code, -4) AS card_tail
       FROM visits v JOIN users u ON u.id = v.staff_user_id JOIN members m ON m.id = v.member_id
       WHERE v.tenant_id = ? AND (? IS NULL OR v.location_id = ?) ORDER BY v.created_at DESC LIMIT 50`,
    ).bind(a.tenantId, loc, loc).all();
    const redemptions = await c.env.DB.prepare(
      `SELECT r.id, r.member_id, r.reward_text, r.status, r.created_at, COALESCE(u.display_name, 'Customer (own card)') AS staff_name, substr(m.member_code, -4) AS card_tail
       FROM redemptions r LEFT JOIN users u ON u.id = r.staff_user_id JOIN members m ON m.id = r.member_id
       WHERE r.tenant_id = ? AND (? IS NULL OR r.location_id = ?) ORDER BY r.created_at DESC LIMIT 50`,
    ).bind(a.tenantId, loc, loc).all();
    return c.json({ visits: visits.results, redemptions: redemptions.results });
  })
  .get('/dashboard', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const since = Date.now() - 30 * 86400_000;
    const one = async (sql: string, ...binds: unknown[]) => (await c.env.DB.prepare(sql).bind(...binds).first<{ n: number }>())?.n ?? 0;
    const timings = await c.env.DB.prepare(`SELECT ms_scan_to_confirm AS ms FROM checkout_timings WHERE tenant_id = ? AND created_at > ? ORDER BY ms`).bind(t, since).all<{ ms: number }>();
    const ms = timings.results.map((x) => x.ms);
    const pct = (p: number) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor((p / 100) * ms.length))]! : null);
    return c.json({
      window: '30d',
      members: await one(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ? AND status = 'active'`, t),
      paidVisits: await one(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at > ?`, t, since),
      reversedVisits: await one(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'reversed' AND created_at > ?`, t, since),
      rewardsRedeemed: await one(`SELECT COUNT(*) AS n FROM redemptions WHERE tenant_id = ? AND status = 'redeemed' AND created_at > ?`, t, since),
      rewardsReady: await one(
        `SELECT COUNT(*) AS n FROM members m JOIN programs p ON p.id = m.program_id JOIN program_revisions pr ON pr.id = p.current_revision_id
         WHERE m.tenant_id = ? AND m.status = 'active' AND m.stamps >= pr.stamps_required`, t),
      bookingLinkOpens: await one(`SELECT COUNT(*) AS n FROM booking_clicks WHERE tenant_id = ? AND created_at > ?`, t, since),
      walletSyncPending: await one(`SELECT COUNT(*) AS n FROM members m JOIN wallet_refs w ON w.member_id = m.id WHERE m.tenant_id = ? AND m.status = 'active' AND m.wallet_synced_version < m.version`, t),
      walletSyncFailed: await one(`SELECT COUNT(*) AS n FROM outbox WHERE tenant_id = ? AND status = 'dead'`, t),
      checkoutTiming: { samples: ms.length, medianMs: pct(50), p90Ms: pct(90), targetMs: 5000 },
      notes: {
        paidVisits: 'Staff-confirmed paid visits. This is not revenue.',
        bookingLinkOpens: 'Taps on your booking link from the card. Not confirmed bookings, not revenue.',
      },
    });
  })
  .get('/audit', requireRole('owner'), async (c) => {
    const r = await c.env.DB.prepare(
      `SELECT a.id, a.actor_role, a.action, a.subject_type, a.subject_id, a.detail_json, a.created_at, u.display_name AS actor_name
       FROM audit_events a LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.tenant_id = ? ORDER BY a.created_at DESC LIMIT 100`,
    ).bind(actor(c).tenantId).all();
    return c.json({ events: r.results });
  })
  .get('/export', requireRole('owner'), async (c) => {
    const data = await exportTenant(c.env.DB, actor(c).tenantId);
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'tenant.exported', subjectType: 'tenant', subjectId: actor(c).tenantId });
    if (c.req.query('format') === 'csv') {
      // ROADMAP-2 Phase 1: each row says whether that card's customer currently agrees to offers (separate consent)
      const rows = [['visit_id', 'card', 'location_id', 'checkout_ref', 'status', 'created_at_utc', 'marketing_consent', 'marketing_consent_at_utc', 'marketing_consent_version']];
      for (const v of data.visits) rows.push([v.id, String(v.member_code_tail), v.location_id, v.checkout_ref, v.status, new Date(v.created_at).toISOString(), v.marketing_consent_at ? 'yes' : 'no', v.marketing_consent_at ? new Date(v.marketing_consent_at).toISOString() : '', v.marketing_consent_at ? (v.marketing_consent_version ?? '') : '']);
      const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`).join(',')).join('\n');
      return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="huhperks-visits.csv"' } });
    }
    return c.json(data, 200, { 'content-disposition': 'attachment; filename="huhperks-export.json"' });
  })
  .post('/members/:id/delete', requireRole('owner'), async (c) => {
    await deleteMember(c.env.DB, { tenantId: actor(c).tenantId, memberId: c.req.param('id'), actorRole: actor(c).role as 'owner' | 'manager', actorUserId: actor(c).userId });
    const provider = walletProvider(c.env);
    // B2: bounded retry with backoff now; a durable pending row (written with the delete) is retried by the cron.
    if (provider) c.executionCtx.waitUntil(expireWithRetry(c.env.DB, provider, { memberId: c.req.param('id'), tenantId: actor(c).tenantId }).then(() => undefined));
    return c.json({ deleted: true });
  })
  .post('/wallet/retry', requireRole('owner'), async (c) => {
    const n = await requeueDead(c.env.DB, actor(c).tenantId);
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'wallet.retry', subjectType: 'tenant', subjectId: actor(c).tenantId, detail: { requeued: n } });
    return c.json({ requeued: n });
  });

async function currentLogo(c: Context<AppEnv>): Promise<string | null> {
  const p = await getProgramForTenant(c.env.DB, actor(c).tenantId);
  if (!p?.current_revision_id) return null;
  return (await getRevision(c.env.DB, p.current_revision_id))?.logo_asset_id ?? null;
}

/** Validate the v2 block of a program save: kind + typed config + design. */
function parseV2(raw: unknown): RevisionV2 {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const kind = r.kind as ProgramKind;
  if (!PROGRAM_KINDS.includes(kind)) throw new ApiError(400, 'VALIDATION_FAILED', 'Pick a kind of card', [{ field: 'v2.kind', message: 'Unknown kind' }]);
  const cfg = parseKindConfig(kind, r.config);
  const des = parseDesign(r.design);
  const errors = [...(cfg.ok ? [] : cfg.errors), ...(des.ok ? [] : des.errors)];
  if (errors.length || !cfg.ok || !des.ok) throw new ApiError(400, 'VALIDATION_FAILED', 'Some card details need fixing', errors);
  const placeType = typeof r.placeType === 'string' && /^[a-z_]{2,20}$/.test(r.placeType) ? r.placeType : null;
  return { kind, config: cfg.value, design: des.value, placeType };
}

/** Keep the v1 columns (used by the stamp ledger and Wallet adapter) in step with the v2 config. */
function applyV2ToInput(input: Record<string, unknown>, v2: RevisionV2) {
  input.stampsRequired = stampsRequiredFor(v2.kind, v2.config);
  if (v2.kind === 'stamps' || v2.kind === 'spin') input.rewardText = (v2.config as KindConfig['stamps']).reward;
  if (v2.kind === 'spin') input.rewardText = (v2.config as KindConfig['spin']).line;
  if (v2.kind === 'coupon') input.rewardText = (v2.config as KindConfig['coupon']).offer;
  if (v2.kind === 'challenge') input.rewardText = (v2.config as KindConfig['challenge']).reward;
  if (typeof input.rewardText === 'string' && input.rewardText.length < 3) input.rewardText = `${input.rewardText}   `.slice(0, 3);
  if (/^#[0-9a-fA-F]{6}$/.test(v2.design.stampColor)) input.accent = v2.design.stampColor;
  if (v2.design.cardName && v2.design.cardName.length >= 2) input.shopName = v2.design.cardName;
}

/** Card kinds that take a stamp at POST /visits (the counter's stamp). */
export const STAMP_KINDS: ReadonlySet<string> = new Set(['stamps', 'spin']);

/** The kind of the card's program (current revision), or null when there is no such card at this shop. */
export async function cardKindOf(db: D1Database, tenantId: string, memberId: string): Promise<string | null> {
  const row = await db.prepare(
    `SELECT pr.* FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id JOIN program_revisions pr ON pr.id = p.current_revision_id
     WHERE m.id = ? AND m.tenant_id = ?`,
  ).bind(memberId, tenantId).first();
  return row ? revisionV2(row as never).kind : null;
}

export async function earnFor(db: D1Database, tenantId: string, memberId: string) {
  const row = await db.prepare(
    `SELECT pr.* FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id JOIN program_revisions pr ON pr.id = p.current_revision_id
     WHERE m.id = ? AND m.tenant_id = ?`,
  ).bind(memberId, tenantId).first();
  if (!row) return null;
  const v = revisionV2(row as never);
  return v.kind === 'stamps' || v.kind === 'spin' ? (v.config as KindConfig['stamps']).earn : null;
}

export type { ProgramInput };
