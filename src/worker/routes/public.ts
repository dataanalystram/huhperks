/**
 * Customer-facing endpoints. No accounts, no email/phone/payment.
 * The card token travels in the JSON body (never the URL path or query), so it stays out of logs.
 * A card token only ever grants: view my card, save it to a wallet, open the shop's booking link,
 * delete my card. It never grants any staff action.
 */
import { Hono } from 'hono';
import type { AppEnv } from '../http/types';
import { ApiError, notFound } from '../lib/errors';
import { id as newId } from '../lib/crypto';
import { LIMITS, edgeLimit, ipKey, rateLimit } from '../http/ratelimit';
import { requireHuman, turnstileConfigured } from '../http/turnstile';
import { readJson } from '../http/security';
import { cardView } from '../../shared/rules';
import { deleteMember, joinProgram, loadProgramSnapshot, memberByToken, type CardRow } from '../services/programs';
import { walletProvider, walletModeOf } from '../wallet';
import { prepareSave } from '../services/wallet-save';
import { getProgramForTenant, getRevision, revisionV2 } from '../services/programs';
import { joinDetails } from '../../shared/schemas/settings';
import { loadSettings } from './v2';

const JOIN_CODE_RE = /^J[A-Z0-9]{11}$/;

async function publicProgram(db: D1Database, origin: string, tenantId: string, programId: string) {
  const p = await loadProgramSnapshot(db, tenantId, programId, origin);
  if (!p) return null;
  return {
    shopName: p.shopName,
    template: p.template,
    accent: p.accent,
    stampIcon: p.stampIcon,
    stampsRequired: p.stampsRequired,
    rewardText: p.rewardText,
    rewardTerms: p.rewardTerms,
    hasBookingLink: Boolean(p.bookingUrl),
    logoUrl: p.logoUrl,
    ...(await publicV2(db, tenantId)),
  };
}

/** The shop's own card design + join page settings (no PII, no staff data). */
async function publicV2(db: D1Database, tenantId: string) {
  const prog = await getProgramForTenant(db, tenantId);
  const rev = prog?.current_revision_id ? await getRevision(db, prog.current_revision_id) : null;
  const v = rev ? revisionV2(rev) : null;
  const s = await loadSettings(db, tenantId);
  return { kind: v?.kind ?? 'stamps', config: v?.config ?? null, design: v?.design ?? null, joinPage: s.join_page, visit: { hours: s.details.hours, address: s.details.address, instagram: s.details.instagram } };
}

async function cardJson(c: { env: AppEnv['Bindings'] }, m: CardRow) {
  const program = await publicProgram(c.env.DB, c.env.APP_ORIGIN, m.tenant_id, m.program_id);
  const ref = await c.env.DB.prepare(`SELECT provider, saved_at FROM wallet_refs WHERE member_id = ?`).bind(m.id).first<{ provider: string; saved_at: number | null }>();
  const provider = walletProvider(c.env);
  return {
    card: {
      memberCode: m.member_code,
      stamps: m.stamps,
      view: cardView(m.stamps, program!.stampsRequired),
      joinedAt: m.created_at,
      wallet: {
        mode: provider?.mode ?? 'off',
        label: provider?.label ?? 'Wallet not available on this server',
        prepared: Boolean(ref),
        syncPending: Boolean(ref) && m.wallet_synced_version < m.version,
      },
    },
    program,
  };
}

async function needCard(db: D1Database, body: Record<string, unknown>) {
  const t = typeof body.cardToken === 'string' ? body.cardToken : '';
  const m = await memberByToken(db, t);
  if (!m) throw notFound('We could not find this card. It may have been deleted.');
  return m;
}

export const publicRoutes = new Hono<AppEnv>()
  .get('/join/:code', rateLimit(LIMITS.publicCard), async (c) => {
    const code = c.req.param('code');
    if (!JOIN_CODE_RE.test(code)) throw notFound('This join link is not valid.');
    const row = await c.env.DB.prepare(`SELECT id, tenant_id, status FROM programs WHERE join_code = ?`).bind(code).first<{ id: string; tenant_id: string; status: string }>();
    if (!row) throw notFound('This join link is not valid.');
    const program = await publicProgram(c.env.DB, c.env.APP_ORIGIN, row.tenant_id, row.id);
    if (!program) throw notFound('This join link is not valid.');
    const provider = walletProvider(c.env);
    return c.json({
      accepting: row.status === 'test' || row.status === 'live',
      mode: row.status === 'live' ? 'live' : 'test',
      program,
      wallet: { mode: provider?.mode ?? 'off', label: provider?.label ?? 'Wallet not available', apple: c.env.APPLE_WALLET_ENABLED === 'true' },
      turnstileSiteKey: turnstileConfigured(c.env) ? c.env.TURNSTILE_SITE_KEY : null,
    });
  })
  .post('/join/:code', edgeLimit('RL_JOIN', ipKey), rateLimit(LIMITS.join), async (c) => {
    const code = c.req.param('code');
    if (!JOIN_CODE_RE.test(code)) throw notFound('This join link is not valid.');
    const b = await readJson(c.req.raw);
    await requireHuman(c, b, 'join');
    const d = joinDetails.safeParse(b.details ?? {});
    if (!d.success) throw new ApiError(400, 'VALIDATION_FAILED', 'Some details need fixing', d.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    const r = await joinProgram(c.env.DB, { joinCode: code, cardToken: typeof b.cardToken === 'string' ? b.cardToken : '' });
    if (r.created && d.data.consent) {
      // Personal details are kept only with the separate consent box ticked.
      await c.env.DB.prepare(
        `UPDATE customers SET first_name = ?, birthday_month = ?, birthday_day = ?, email = ?, consent_at = ? WHERE id = (SELECT customer_id FROM members WHERE id = ? AND tenant_id = ?) AND tenant_id = ?`,
      ).bind(d.data.firstName || null, d.data.birthdayMonth, d.data.birthdayDay, d.data.email || null, Date.now(), r.memberId, r.tenantId, r.tenantId).run();
    }
    const m = (await memberByToken(c.env.DB, b.cardToken as string))!;
    return c.json({ created: r.created, ...(await cardJson(c, m)) }, r.created ? 201 : 200);
  })
  .post('/card', rateLimit(LIMITS.publicCard), async (c) => {
    const m = await needCard(c.env.DB, await readJson(c.req.raw));
    return c.json(await cardJson(c, m));
  })
  .post('/card/save', rateLimit(LIMITS.join), async (c) => {
    const m = await needCard(c.env.DB, await readJson(c.req.raw));
    const provider = walletProvider(c.env);
    if (!provider) throw new ApiError(503, 'WALLET_UNAVAILABLE', 'Saving to a wallet is not available on this server yet. Your card still works on this page.');
    const status = await c.env.DB.prepare(`SELECT status FROM programs WHERE id = ?`).bind(m.program_id).first<{ status: string }>();
    if (status?.status !== 'test' && status?.status !== 'live') throw new ApiError(409, 'PROGRAM_NOT_ACCEPTING', 'This shop has paused its card.');
    const url = await prepareSave(c.env.DB, provider, c.env.APP_ORIGIN, m);
    return c.json({ saveUrl: url, mode: provider.mode, label: provider.label });
  })
  .post('/card/booking', rateLimit(LIMITS.publicCard), async (c) => {
    const m = await needCard(c.env.DB, await readJson(c.req.raw));
    const p = await loadProgramSnapshot(c.env.DB, m.tenant_id, m.program_id, c.env.APP_ORIGIN);
    if (!p?.bookingUrl) throw notFound('This shop has no booking link');
    await c.env.DB.prepare(`INSERT INTO booking_clicks (id, tenant_id, program_id, member_id, created_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(newId('bkc'), m.tenant_id, m.program_id, m.id, Date.now()).run();
    return c.json({ url: p.bookingUrl });
  })
  .post('/card/delete', rateLimit(LIMITS.join), async (c) => {
    const m = await needCard(c.env.DB, await readJson(c.req.raw));
    await deleteMember(c.env.DB, { tenantId: m.tenant_id, memberId: m.id, actorRole: 'customer', actorUserId: null });
    const provider = walletProvider(c.env);
    if (provider) c.executionCtx.waitUntil(provider.expireObject({ memberId: m.id, tenantId: m.tenant_id }).then(() => undefined));
    return c.json({ deleted: true });
  })
  /** Simulated wallet viewer (mock mode, non-production only). Clearly labelled. */
  .get('/mock-wallet/:objectId', async (c) => {
    if (c.env.APP_ENV === 'production' || walletModeOf(c.env) !== 'mock') throw notFound();
    const o = await c.env.DB.prepare(`SELECT body_json, version, state, updated_at FROM mock_wallet_objects WHERE object_id = ?`)
      .bind(c.req.param('objectId')).first<{ body_json: string; version: number; state: string; updated_at: number }>();
    if (!o) throw notFound('No simulated pass yet');
    const body = JSON.parse(o.body_json);
    const cls = await c.env.DB.prepare(`SELECT body_json FROM mock_wallet_classes WHERE class_id = ?`).bind(body.classId).first<{ body_json: string }>();
    return c.json({ simulated: true, object: body, class: cls ? JSON.parse(cls.body_json) : null, version: o.version, state: o.state, updatedAt: o.updated_at });
  });
