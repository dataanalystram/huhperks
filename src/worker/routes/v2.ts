/**
 * v2 merchant API (mounted on /api/t/:tid next to merchant.ts): Today, Customers (CRM), Numbers, settings
 * sections, automations, campaign drafts, locations, feedback, team permissions.
 * Same rules as merchant.ts: requireRole first, tenant_id in every statement, foreign ids are 404.
 */
import { openGift } from '../services/gifts';
import { BIRTHDAY_BONUS_MAX } from '../../shared/schemas/settings';
import { dayStartIn, isCurrency, isTimeZone } from '../../shared/tz';
import { customRange, lastDays } from '../../shared/report';
import { dayKeyIn, periodReport } from '../services/report';
import { challengeDays, challengeState } from '../services/challenge';
import { getProgramForTenant, getRevision, revisionV2 } from '../services/programs';
import type { KindConfig, ProgramKind } from '../../shared/schemas/programs';
import { Hono, type Context } from 'hono';
import type { AppEnv } from '../http/types';
import { ApiError, notFound } from '../lib/errors';
import { id as newId } from '../lib/crypto';
import { requireRole } from '../http/session';
import { readJson, str } from '../http/security';
import { audit } from '../services/ledger';
import { walletProvider } from '../wallet';
import { memberWallet, savedPassCount } from '../services/wallet-status';
import { MESSAGE_CONSENT_SQL, sendCampaign, serviceNoticeWindow, withdrawBatch } from '../services/wallet-messages';
import { audienceSql, MEMBER_FROM, REGULAR_AFTER } from '../services/audience';
export { REGULAR_AFTER };
import { loadAutomations } from '../services/wallet-auto';
import { memberActivity, memberMessages, pageLimit, parseCursor } from '../services/member-history';
import { AUDIENCES, AUTOMATION_KINDS, SETTINGS_SECTIONS, automationConfig, campaignDraftChecked, defaultSettings, joinPageSave, parseSection, type Audience, type Settings, type SettingsSection } from '../../shared/schemas/settings';

const DAY = 86400_000;
const actor = (c: Context<AppEnv>) => c.get('actor');
async function sendNowOrSchedule(c: Context<AppEnv>, campaignId: string) {
  const provider = walletProvider(c.env);
  if (!provider) throw new ApiError(503, 'WALLET_UNAVAILABLE', 'Wallet is not set up on this server, so messages cannot be sent yet. Your message is saved as a draft.');
  const a = actor(c);
  const report = await sendCampaign(c.env.DB, provider, c.env.APP_ORIGIN, a.tenantId, campaignId);
  await audit(c.env.DB, { tenantId: a.tenantId, actorUserId: a.userId, actorRole: a.role, action: report.status === 'scheduled' ? 'campaign.scheduled' : 'campaign.sent', subjectType: 'campaign', subjectId: campaignId });
  return report;
}
const zodFail = (errors: { field: string; message: string }[]) => new ApiError(400, 'VALIDATION_FAILED', 'Some details need fixing', errors);

/** The shop's own time zone and currency (tenants row), used when Shop details leaves them on "the shop's own". */
export async function shopLocale(db: D1Database, tenantId: string): Promise<{ timezone: string; currency: string }> {
  const t = await db.prepare(`SELECT timezone, currency FROM tenants WHERE id = ?`).bind(tenantId).first<{ timezone: string; currency: string }>();
  return { timezone: t && isTimeZone(t.timezone) ? t.timezone : 'UTC', currency: t && isCurrency(t.currency) ? t.currency : 'EUR' };
}
/** The time zone a shop runs on: Shop details, else the tenants row. */
export async function shopZone(db: D1Database, tenantId: string): Promise<string> {
  return (await loadSettings(db, tenantId)).money.timezone;
}

export async function loadSettings(db: D1Database, tenantId: string): Promise<Settings> {
  const s = defaultSettings();
  const rows = await db.prepare(`SELECT section, json FROM tenant_settings WHERE tenant_id = ?`).bind(tenantId).all<{ section: string; json: string }>();
  for (const r of rows.results) {
    if (!(r.section in SETTINGS_SECTIONS)) continue;
    const p = parseSection(r.section as SettingsSection, JSON.parse(r.json));
    if (p.ok) (s as Record<string, unknown>)[r.section] = p.value;
  }
  if (!s.money.timezone || !s.money.currency) {
    const own = await shopLocale(db, tenantId);
    s.money = { ...s.money, timezone: s.money.timezone || own.timezone, currency: s.money.currency || own.currency };
  }
  return s;
}

async function audienceCounts(db: D1Database, tenantId: string) {
  const now = Date.now();
  const tz = await shopZone(db, tenantId);
  const day = dayStartIn(tz, now);
  const out: Record<string, number> = {};
  for (const a of AUDIENCES) {
    const q = audienceSql(a);
    // Only customers who may get messages (consent) are counted: the number the composer shows is who can receive it.
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    out[a] = (await db.prepare(`SELECT COUNT(*) AS n ${MEMBER_FROM} AND ${MESSAGE_CONSENT_SQL} AND ${q.where}`).bind(tenantId, ...q.binds(now, day, tz)).first<{ n: number }>())?.n ?? 0;
  }
  return out;
}

function segmentOf(visits: number, last: number | null, now: number): 'regular' | 'coming_back' | 'new' | 'slipping' | 'quiet' {
  if (last && now - last > 60 * DAY) return 'quiet';
  if (last && visits >= 2 && now - last > 21 * DAY) return 'slipping';
  if (visits >= REGULAR_AFTER) return 'regular';
  if (visits >= 2) return 'coming_back';
  return 'new';
}

/** The kind of the shop's active card (stamps when there is none yet). */
async function activeKind(db: D1Database, tenantId: string): Promise<ProgramKind> {
  const p = await getProgramForTenant(db, tenantId);
  const r = p?.current_revision_id ? await getRevision(db, p.current_revision_id) : null;
  return r ? revisionV2(r).kind : 'stamps';
}

/** Rewards carried over from an earlier card kind (card-switch.ts), still open, per card. */
async function carriedCounts(db: D1Database, tenantId: string, ids: string[], now: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 50) {
    const slice = ids.slice(i, i + 50);
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only "?, ?, ..." placeholders are interpolated; every value is a ? binding
    const r = await db.prepare(`SELECT member_id, COUNT(*) AS n FROM customer_rewards WHERE tenant_id = ? AND source_type = 'rule' AND status = 'issued' AND (expires_at IS NULL OR expires_at >= ?) AND member_id IN (${slice.map(() => '?').join(', ')}) GROUP BY member_id`)
      .bind(tenantId, now, ...slice).all<{ member_id: string; n: number }>();
    for (const x of r.results) out.set(x.member_id, x.n);
  }
  return out;
}

/**
 * Kind-correct progress for a card (card-section N7): "Day 12 of 30" on a Challenge, "3 of 8 stamps" on stamp
 * kinds, visits on design-only kinds. `rewardsReady` counts what staff can hand over now, including rewards carried
 * over from an earlier card kind, so a kind switch never makes an earned reward vanish from the list.
 */
export function progressOf(kind: ProgramKind, r: { stamps: number; stamps_required: number; visit_count: number }, ch: { done: number; days: number; status: string } | null, carried: number) {
  if (kind === 'challenge') {
    const done = ch?.done ?? 0, days = ch?.days ?? r.stamps_required;
    const ready = ch?.status === 'ready' ? 1 : 0;
    return { unit: 'days' as const, done, total: days, rewardsReady: ready + carried, label: ready ? 'Reward ready' : `Day ${done} of ${days}` };
  }
  if (kind === 'stamps' || kind === 'spin') {
    const req = Math.max(1, r.stamps_required);
    const ready = Math.floor(r.stamps / req);
    return { unit: 'stamps' as const, done: ready > 0 ? req : r.stamps, total: req, rewardsReady: ready + carried, label: ready > 0 ? (kind === 'spin' ? 'Spin ready' : 'Reward ready') : `${r.stamps} of ${req} stamps` };
  }
  return { unit: 'visits' as const, done: r.visit_count, total: null, rewardsReady: carried, label: `${r.visit_count} visit${r.visit_count === 1 ? '' : 's'}` };
}

export const v2Routes = new Hono<AppEnv>()
  // ------------------------------------------------------------ settings + automations
  .get('/settings', requireRole('owner', 'staff'), async (c) => {
    const t = actor(c).tenantId;
    const loc = await c.env.DB.prepare(`SELECT id, name, address, hours_text FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY position, created_at LIMIT 1`).bind(t).first();
    return c.json({ settings: await loadSettings(c.env.DB, t), automations: actor(c).role !== 'staff' ? await loadAutomations(c.env.DB, t) : null, location: loc ?? null });
  })
  .put('/settings/:section', requireRole('owner'), async (c) => {
    const section = c.req.param('section');
    if (!(section in SETTINGS_SECTIONS)) throw notFound('Unknown settings section');
    const p = parseSection(section as SettingsSection, (await readJson(c.req.raw)).value);
    if (!p.ok) throw zodFail(p.errors);
    const t = actor(c).tenantId;
    await c.env.DB.prepare(
      `INSERT INTO tenant_settings (tenant_id, section, json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, section) DO UPDATE SET json = excluded.json, version = version + 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(t, section, JSON.stringify(p.value), actor(c).userId, Date.now()).run();
    if (section === 'details') {
      // The shop's first location carries the public address and hours too.
      const d = p.value as Settings['details'];
      await c.env.DB.prepare(`UPDATE locations SET address = ?, hours_text = ? WHERE id = (SELECT id FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY position, created_at LIMIT 1) AND tenant_id = ?`)
        .bind(d.address || null, d.hours || null, t, t).run();
    }
    await audit(c.env.DB, { tenantId: t, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'settings.saved', subjectType: 'settings', subjectId: section });
    // Money: a saved time zone / currency also becomes the shop's own (tenants row); '' answers with the shop's own.
    if (section === 'money') {
      const m = p.value as Settings['money'];
      if (m.timezone) await c.env.DB.prepare(`UPDATE tenants SET timezone = ? WHERE id = ?`).bind(m.timezone, t).run();
      if (m.currency) await c.env.DB.prepare(`UPDATE tenants SET currency = ? WHERE id = ?`).bind(m.currency, t).run();
      return c.json({ section, value: (await loadSettings(c.env.DB, t)).money });
    }
    return c.json({ section, value: p.value });
  })
  .put('/join-page', requireRole('owner'), async (c) => {
    const p = joinPageSave.safeParse(await readJson(c.req.raw));
    if (!p.success) throw zodFail(p.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    const a = actor(c);
    const db = c.env.DB;
    const now = Date.now();
    const { join_page, details } = p.data;
    const upsert = (section: 'join_page' | 'details', value: object) => db.prepare(
      `INSERT INTO tenant_settings (tenant_id, section, json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, section) DO UPDATE SET json = json_patch(tenant_settings.json, excluded.json),
       version = version + 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(a.tenantId, section, JSON.stringify(value), a.userId, now);
    // One transaction: a customer's live page must never see half of a save.
    await db.batch([
      upsert('join_page', join_page),
      upsert('details', details),
      db.prepare(`UPDATE locations SET address = ?, hours_text = ? WHERE id = (SELECT id FROM locations
        WHERE tenant_id = ? AND archived_at IS NULL ORDER BY position, created_at LIMIT 1) AND tenant_id = ?`)
        .bind(details.address || null, details.hours || null, a.tenantId, a.tenantId),
      db.prepare(`INSERT INTO audit_events (id, tenant_id, actor_user_id, actor_role, action, subject_type, subject_id, detail_json, created_at)
        VALUES (?, ?, ?, ?, 'settings.saved', 'settings', 'join-page', '{}', ?)`)
        .bind(newId('aud'), a.tenantId, a.userId, a.role, now),
    ]);
    const saved = await loadSettings(db, a.tenantId);
    return c.json({ join_page: saved.join_page, details: saved.details });
  })
  .put('/automations/:kind', requireRole('owner'), async (c) => {
    const kind = c.req.param('kind') as (typeof AUTOMATION_KINDS)[number];
    if (!AUTOMATION_KINDS.includes(kind)) throw notFound('Unknown automation');
    const b = await readJson(c.req.raw);
    const cfg = automationConfig.safeParse(b.config);
    if (!cfg.success) throw zodFail(cfg.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    // D3: one birthday bonus stamp per customer per year, at most.
    if (kind === 'birthday' && cfg.data.bonusStamps > BIRTHDAY_BONUS_MAX) throw zodFail([{ field: 'config.bonusStamps', message: `A birthday adds at most ${BIRTHDAY_BONUS_MAX} bonus stamp` }]);
    // ROADMAP-2 Phase 1: never reward a review (Google forbids incentives); the review ask carries no bonus stamps.
    if (kind === 'review_request' && cfg.data.bonusStamps > 0) throw zodFail([{ field: 'config.bonusStamps', message: 'A review ask cannot add stamps: reviews must never be rewarded' }]);
    const t = actor(c).tenantId;
    await c.env.DB.prepare(
      `INSERT INTO automations (id, tenant_id, kind, enabled, config_json, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, kind) DO UPDATE SET enabled = excluded.enabled, config_json = excluded.config_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(newId('aut'), t, kind, b.enabled === true ? 1 : 0, JSON.stringify(cfg.data), actor(c).userId, Date.now()).run();
    return c.json({ kind, enabled: b.enabled === true, config: cfg.data });
  })
  // ------------------------------------------------------------ Today
  .get('/today', requireRole('owner', 'staff'), async (c) => {
    const t = actor(c).tenantId;
    const now = Date.now();
    const day = dayStartIn(await shopZone(c.env.DB, t), now);
    const inToday = await c.env.DB.prepare(
      `SELECT m.id, cu.first_name, m.member_code FROM members m LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
       WHERE m.tenant_id = ? AND m.status = 'active' AND m.last_visit_at >= ? ORDER BY m.last_visit_at DESC LIMIT 6`,
    ).bind(t, day).all<{ id: string; first_name: string | null; member_code: string }>();
    const inTodayCount = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ? AND status = 'active' AND last_visit_at >= ?`).bind(t, day).first<{ n: number }>())?.n ?? 0;
    const days: { day: number; visits: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const from = day - i * DAY;
      const n = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ? AND created_at < ?`).bind(t, from, from + DAY).first<{ n: number }>())?.n ?? 0;
      days.push({ day: from, visits: n });
    }
    const latest = await c.env.DB.prepare(
      `SELECT le.kind, le.created_at, cu.first_name, substr(m.member_code, -4) AS tail, le.meta_json FROM ledger_events le
       JOIN members m ON m.id = le.member_id AND m.tenant_id = le.tenant_id LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
       WHERE le.tenant_id = ? AND le.kind IN ('join','stamp','redeem','prize') ORDER BY le.created_at DESC, le.rowid DESC LIMIT 1`,
    ).bind(t).first();
    const cnt = async (sql: string) => (await c.env.DB.prepare(sql).bind(t, day).first<{ n: number }>())?.n ?? 0;
    const counter = {
      visits: await cnt(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ?`),
      newCards: await cnt(`SELECT COUNT(*) AS n FROM members WHERE tenant_id = ? AND created_at >= ?`),
      rewards: await cnt(`SELECT COUNT(*) AS n FROM redemptions WHERE tenant_id = ? AND status = 'redeemed' AND created_at >= ?`),
    };
    const feed = await c.env.DB.prepare(
      `SELECT le.id, le.kind, le.quantity, le.created_at, le.member_id, cu.first_name, substr(m.member_code, -4) AS tail, json_extract(le.meta_json, '$.reason') AS reason FROM ledger_events le
       JOIN members m ON m.id = le.member_id AND m.tenant_id = le.tenant_id LEFT JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
       WHERE le.tenant_id = ? AND le.created_at >= ? ORDER BY le.created_at DESC, le.rowid DESC LIMIT 15`,
    ).bind(t, day - 6 * DAY).all();
    // v4 Today snapshot (prototype deskTodaySnapshot): cards saved, repeat guests (2+ paid visits), rewards used.
    const totals = await c.env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM members WHERE tenant_id = ?1 AND status = 'active') AS members,
              (SELECT COUNT(*) FROM members WHERE tenant_id = ?1 AND status = 'active' AND visit_count >= 2) AS repeats,
              (SELECT COUNT(*) FROM redemptions WHERE tenant_id = ?1 AND status = 'redeemed') AS rewards`,
    ).bind(t).first<{ members: number; repeats: number; rewards: number }>();
    const inWallet = await savedPassCount(c.env.DB, t, walletProvider(c.env)?.mode ?? null);
    return c.json({ totals: { ...(totals ?? { members: 0, repeats: 0, rewards: 0 }), inWallet }, counter, feed: feed.results, inToday: inTodayCount, inTodayPeople: inToday.results.map((r) => ({ id: r.id, name: r.first_name, tail: r.member_code.slice(-4) })), last7: days, visits7: days.reduce((a, d) => a + d.visits, 0), latest: latest ?? null });
  })
  // ------------------------------------------------------------ Customers
  .get('/programs/vip-counts', requireRole('owner'), async (c) => {
    const tenantId = actor(c).tenantId;
    const db = c.env.DB;
    const program = await getProgramForTenant(db, tenantId);
    const revision = program?.current_revision_id ? await getRevision(db, program.current_revision_id) : null;
    const saved = revision ? revisionV2(revision) : null;
    const vip = (saved?.kind === 'stamps' || saved?.kind === 'spin') ? (saved.config as KindConfig['stamps']).earn.vip : null;
    if (!program || !revision || !vip?.on) return c.json({ revisionId: revision?.id ?? null, enabled: false, silver: 0, gold: 0 });
    const counts = await db.prepare(`SELECT
      COUNT(CASE WHEN visit_count >= ? AND visit_count < ? THEN 1 END) AS silver,
      COUNT(CASE WHEN visit_count >= ? THEN 1 END) AS gold
      FROM members WHERE tenant_id = ? AND program_id = ? AND status = 'active'`)
      .bind(vip.silverAfter, vip.goldAfter, vip.goldAfter, tenantId, program.id)
      .first<{ silver: number; gold: number }>();
    return c.json({ revisionId: revision.id, enabled: true, silver: counts?.silver ?? 0, gold: counts?.gold ?? 0 });
  })
  .get('/members', requireRole('owner', 'staff'), async (c) => {
    const t = actor(c).tenantId;
    const now = Date.now();
    const day = dayStartIn(await shopZone(c.env.DB, t), now);
    const status = c.req.query('status') ?? 'everyone';
    const q = (c.req.query('q') ?? '').trim().slice(0, 40);
    const sort = c.req.query('sort') ?? 'recent';
    const visitStatus = c.req.query('visitStatus') ?? 'all';
    const requestedPage = c.req.query('page');
    if (!['recent', 'name', 'stamps'].includes(sort) || !['all', 'ready', 'today', 'repeat', 'vip'].includes(visitStatus) || (requestedPage !== undefined && (!/^\d+$/.test(requestedPage) || !Number.isSafeInteger(Number(requestedPage)) || Number(requestedPage) < 1))) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid customer sort, visit or reward status, or page');
    }
    const pageSize = requestedPage === undefined ? 200 : 25;
    const readyRule = 'pr.stamps_required > 0 AND m.stamps >= pr.stamps_required';
    const todayRule = 'm.last_visit_at >= ?';
    const repeatRule = 'm.visit_count >= 2';
    const vipRule = 'm.visit_count >= 10';
    let where = '1=1';
    const binds: unknown[] = [];
    if (status === 'today') { where = 'm.last_visit_at >= ?'; binds.push(day); }
    else if (status === 'regular') where = `m.visit_count >= ${REGULAR_AFTER}`;
    // v4: the Numbers customer groups (same rules as segmentOf); cut-offs are bound values, never interpolated
    else if (status === 'quiet') { where = 'm.last_visit_at IS NOT NULL AND m.last_visit_at < ?'; binds.push(now - 60 * DAY); }
    else if (status === 'slipping') { where = 'm.visit_count >= 2 AND m.last_visit_at >= ? AND m.last_visit_at < ?'; binds.push(now - 60 * DAY, now - 21 * DAY); }
    else if (status === 'coming_back') { where = `m.visit_count >= 2 AND m.visit_count < ${REGULAR_AFTER} AND (m.last_visit_at IS NULL OR m.last_visit_at >= ?)`; binds.push(now - 21 * DAY); }
    else if (status === 'new') { where = 'm.visit_count < 2 AND (m.last_visit_at IS NULL OR m.last_visit_at >= ?)'; binds.push(now - 60 * DAY); }
    else if (status !== 'everyone') throw new ApiError(400, 'VALIDATION_FAILED', 'status must be everyone, today, regular, coming_back, new, slipping or quiet');
    if (q) {
      const code = q.toUpperCase().replace(/[\s-]/g, '');
      const name = `%${q.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
      if (/^[A-Z0-9]+$/.test(code)) {
        where += ` AND (cu.first_name LIKE ? ESCAPE '\\' OR m.member_code LIKE ?)`;
        binds.push(name, `%${code}%`);
      } else {
        where += ` AND cu.first_name LIKE ? ESCAPE '\\'`;
        binds.push(name);
      }
    }
    const groupWhere = where;
    const groupBinds = [...binds];
    if (visitStatus === 'ready') where += ` AND ${readyRule}`;
    if (visitStatus === 'today') { where += ` AND ${todayRule}`; binds.push(day); }
    if (visitStatus === 'repeat') where += ` AND ${repeatRule}`;
    if (visitStatus === 'vip') where += ` AND ${vipRule}`;
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments; all user values are bound
    const count = async (w: string, ...b: unknown[]) => (await c.env.DB.prepare(`SELECT COUNT(*) AS n ${MEMBER_FROM} AND ${w}`).bind(t, ...b).first<{ n: number }>())?.n ?? 0;
    const visitCounts = async () => {
      // nosemgrep: huhperks-sql-template-interpolation -- reviewed: all predicates are fixed fragments; group and time values are bound
      const result = await c.env.DB.prepare(`SELECT COUNT(CASE WHEN ${readyRule} THEN 1 END) AS ready,
        COUNT(CASE WHEN ${todayRule} THEN 1 END) AS today, COUNT(CASE WHEN ${repeatRule} THEN 1 END) AS repeat,
        COUNT(CASE WHEN ${vipRule} THEN 1 END) AS vip ${MEMBER_FROM} AND ${groupWhere}`)
        .bind(day, t, ...groupBinds).first<{ ready: number; today: number; repeat: number; vip: number }>();
      return result ?? { ready: 0, today: 0, repeat: 0, vip: 0 };
    };
    const [settings, total, statusCounts] = await Promise.all([
      loadSettings(c.env.DB, t), count(where, ...binds), requestedPage === undefined ? null : visitCounts(),
    ]);
    const page = Math.min(Number(requestedPage ?? 1), Math.max(1, Math.ceil(total / pageSize)));
    const recent = 'COALESCE(m.last_visit_at, m.created_at) DESC, m.id ASC';
    const order = sort === 'name' ? `COALESCE(NULLIF(TRIM(cu.first_name), ''), 'Card ' || SUBSTR(m.member_code, -4)) COLLATE NOCASE ASC, ${recent}`
      : sort === 'stamps' ? `MIN(m.stamps, pr.stamps_required) DESC, ${recent}` : recent;
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: where/order are fixed SQL fragments; all user values are bound
    const rows = await c.env.DB.prepare(
      `SELECT m.id, m.member_code, m.stamps, m.visit_count, m.last_visit_at, m.created_at, cu.first_name, pr.stamps_required ${MEMBER_FROM} AND ${where}
       ORDER BY ${order} LIMIT ? OFFSET ?`,
    ).bind(t, ...binds, pageSize, (page - 1) * pageSize).all<{ id: string; member_code: string; stamps: number; visit_count: number; last_visit_at: number | null; created_at: number; first_name: string | null; stamps_required: number }>();
    const challenge = await challengeDays(c.env.DB, t, rows.results.map((r) => r.id), now);
    const kind = await activeKind(c.env.DB, t);
    const carried = await carriedCounts(c.env.DB, t, rows.results.map((r) => r.id), now);
    return c.json({
      kind,
      counts: {
        everyone: await count('1=1'), today: await count('m.last_visit_at >= ?', day), regular: await count(`m.visit_count >= ${REGULAR_AFTER}`),
        coming_back: await count(`m.visit_count >= 2 AND m.visit_count < ${REGULAR_AFTER} AND (m.last_visit_at IS NULL OR m.last_visit_at >= ?)`, now - 21 * DAY),
        new: await count('m.visit_count < 2 AND (m.last_visit_at IS NULL OR m.last_visit_at >= ?)', now - 60 * DAY),
        slipping: await count('m.visit_count >= 2 AND m.last_visit_at >= ? AND m.last_visit_at < ?', now - 60 * DAY, now - 21 * DAY),
        quiet: await count('m.last_visit_at IS NOT NULL AND m.last_visit_at < ?', now - 60 * DAY),
      },
      avgSpendCents: settings.money.avgSpendCents,
      ...(requestedPage !== undefined ? { total, page, pageSize, statusCounts } : {}),
      members: rows.results.map((r) => ({
        id: r.id, name: r.first_name, code: r.member_code.slice(-6), visits: r.visit_count, lastVisitAt: r.last_visit_at, joinedAt: r.created_at,
        stamps: Math.min(r.stamps, r.stamps_required), required: r.stamps_required,
        rewardsReady: progressOf(kind, r, challenge.get(r.id) ?? null, carried.get(r.id) ?? 0).rewardsReady,
        spendCents: r.visit_count * settings.money.avgSpendCents, segment: segmentOf(r.visit_count, r.last_visit_at, now),
        ...(challenge.has(r.id) ? { challenge: challenge.get(r.id) } : {}),
        carriedRewards: carried.get(r.id) ?? 0,
        progress: progressOf(kind, r, challenge.get(r.id) ?? null, carried.get(r.id) ?? 0),
      })),
    });
  })
  .get('/members/:id', requireRole('owner', 'staff'), async (c) => {
    const t = actor(c).tenantId;
    const id = c.req.param('id');
    // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
    const m = await c.env.DB.prepare(
      `SELECT m.id, m.member_code, m.stamps, m.visit_count, m.last_visit_at, m.created_at, m.customer_id, cu.first_name, cu.birthday_month, cu.birthday_day, pr.stamps_required,
              cu.consent_at, cu.marketing_consent_at, cu.marketing_consent_version
       ${MEMBER_FROM} AND m.id = ?`,
    ).bind(t, id).first<Record<string, any>>();
    if (!m) throw notFound('Customer not found');
    const settings = await loadSettings(c.env.DB, t);
    const wallet = await memberWallet(c.env.DB, t, id, walletProvider(c.env)?.mode ?? null);
    const rewards = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE tenant_id = ? AND member_id = ? AND status = 'redeemed'`).bind(t, id).first<{ n: number }>())?.n ?? 0;
    const tl = await c.env.DB.prepare(
      `SELECT le.id, le.kind, le.quantity, le.meta_json, le.source_id, le.created_at, u.display_name AS actor FROM ledger_events le LEFT JOIN users u ON u.id = le.actor_user_id
       WHERE le.tenant_id = ? AND le.member_id = ? ORDER BY le.created_at DESC, le.rowid DESC LIMIT 60`,
    ).bind(t, id).all<{ id: string; kind: string; quantity: number; meta_json: string; source_id: string | null; created_at: number; actor: string | null }>();
    const chState = await challengeState(c.env.DB, t, id);
    const memberKind = await activeKind(c.env.DB, t);
    const carriedOne = (await carriedCounts(c.env.DB, t, [id], Date.now())).get(id) ?? 0;
    const lastMsg = await c.env.DB.prepare(`SELECT c.message FROM campaign_deliveries d JOIN campaigns c ON c.id = d.campaign_id WHERE d.tenant_id = ? AND d.customer_id = ? AND d.sent_at IS NOT NULL ORDER BY d.sent_at DESC LIMIT 1`).bind(t, m.customer_id).first<{ message: string }>();
    return c.json({
      customer: {
        id: m.id, name: m.first_name, code: m.member_code.slice(-6), fullCode: m.member_code, visits: m.visit_count, lastVisitAt: m.last_visit_at, joinedAt: m.created_at,
        birthday: m.birthday_month ? { month: m.birthday_month, day: m.birthday_day } : null, stamps: m.stamps, required: m.stamps_required,
        rewardsUsed: rewards, spendCents: m.visit_count * settings.money.avgSpendCents, wallet,
        lastMessage: lastMsg?.message ?? null, segment: segmentOf(m.visit_count, m.last_visit_at, Date.now()),
        challenge: chState,
        kind: memberKind,
        carriedRewards: carriedOne,
        progress: progressOf(memberKind, { stamps: m.stamps, stamps_required: m.stamps_required, visit_count: m.visit_count }, chState, carriedOne),
        gift: await openGift(c.env.DB, t, id),
        // ROADMAP-2 Phase 1: the two separate consents, as ISO times (null = not given / withdrawn)
        consent: {
          details: m.consent_at ? new Date(m.consent_at).toISOString() : null,
          marketing: m.marketing_consent_at ? new Date(m.marketing_consent_at).toISOString() : null,
          marketingVersion: m.marketing_consent_at ? (m.marketing_consent_version ?? null) : null,
        },
      },
      timeline: tl.results.map((e) => ({ id: e.id, kind: e.kind, quantity: e.quantity, sourceId: e.source_id, at: e.created_at, by: e.actor, meta: JSON.parse(e.meta_json) })),
    });
  })
  // feat/customer-detail: the messages this card was sent and its stamp/visit history, newest first, a page at a time
  // (?limit 1..50, ?cursor from the previous page). Tenant-scoped, one bounded index range per source.
  .get('/members/:id/messages', requireRole('owner'), async (c) => {
    const q = (k: string) => c.req.query(k);
    return c.json(await memberMessages(c.env.DB, actor(c).tenantId, c.req.param('id'), { limit: pageLimit(q('limit')), cursor: parseCursor(q('cursor')) }));
  })
  .get('/members/:id/activity', requireRole('owner', 'staff'), async (c) => {
    const q = (k: string) => c.req.query(k);
    const filter = q('filter') ?? 'all';
    if (filter !== 'all' && filter !== 'visits' && filter !== 'rewards') throw new ApiError(400, 'VALIDATION_FAILED', 'Invalid activity filter');
    return c.json(await memberActivity(c.env.DB, actor(c).tenantId, c.req.param('id'), { limit: pageLimit(q('limit')), cursor: parseCursor(q('cursor')), filter }));
  })
  // ------------------------------------------------------------ Numbers
  .get('/numbers', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const tz = await shopZone(c.env.DB, t);
    const now = Date.now();
    const todayKey = dayKeyIn(tz, now);
    // design-3: 7/30/90 days, or a custom inclusive range (?from=&to=, shop-local days; Ram's hpOpsRange rules)
    const custom = c.req.query('from') !== undefined || c.req.query('to') !== undefined;
    const range = custom ? customRange(c.req.query('from'), c.req.query('to'), todayKey) : null;
    if (custom && !range) throw new ApiError(400, 'VALIDATION_FAILED', 'from and to must be days (YYYY-MM-DD), from on or before to, and to not after today');
    const days = custom ? range!.days : Number(c.req.query('days') ?? '30');
    if (!custom && ![7, 30, 90].includes(days)) throw new ApiError(400, 'VALIDATION_FAILED', 'days must be 7, 30 or 90');
    const report = await periodReport(c.env.DB, t, tz, range ?? lastDays(days, todayKey), todayKey, now);
    const since = now - days * DAY;
    const prev = since - days * DAY;
    const one = async (sql: string, ...b: unknown[]) => (await c.env.DB.prepare(sql).bind(...b).first<{ n: number }>())?.n ?? 0;
    const settings = await loadSettings(c.env.DB, t);
    const people = await one(`SELECT COUNT(DISTINCT member_id) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ?`, t, since);
    const peoplePrev = await one(`SELECT COUNT(DISTINCT member_id) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ? AND created_at < ?`, t, prev, since);
    const returning = await one(`SELECT COUNT(*) AS n FROM (SELECT member_id FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ? GROUP BY member_id HAVING COUNT(*) >= 2)`, t, since);
    // New regulars: their 4th visit happened inside the period.
    const newRegulars = await one(
      `SELECT COUNT(*) AS n FROM (SELECT v.member_id, v.created_at, ROW_NUMBER() OVER (PARTITION BY v.member_id ORDER BY v.created_at) AS k FROM visits v WHERE v.tenant_id = ? AND v.status = 'recorded') x WHERE x.k = ${REGULAR_AFTER} AND x.created_at >= ?`,
      t, since,
    );
    const broughtBack = await one(`SELECT COUNT(*) AS n FROM campaign_deliveries WHERE tenant_id = ? AND came_back_at >= ?`, t, since);
    const weeks: { weekStart: number; visits: number; afterMessage: number }[] = [];
    const nWeeks = Math.ceil(days / 7);
    const today = dayStartIn(await shopZone(c.env.DB, t), now);
    for (let i = nWeeks - 1; i >= 0; i--) {
      const from = today - (i * 7 + 6) * DAY;
      const v = await one(`SELECT COUNT(*) AS n FROM visits WHERE tenant_id = ? AND status = 'recorded' AND created_at >= ? AND created_at < ?`, t, from, from + 7 * DAY);
      weeks.push({ weekStart: from, visits: v, afterMessage: 0 });
    }
    const all = await c.env.DB.prepare(`SELECT visit_count, last_visit_at FROM members WHERE tenant_id = ? AND status = 'active'`).bind(t).all<{ visit_count: number; last_visit_at: number | null }>();
    const segments = { regular: 0, coming_back: 0, new: 0, slipping: 0, quiet: 0 };
    for (const r of all.results) segments[segmentOf(r.visit_count, r.last_visit_at, now)]++;
    const inWallet = await savedPassCount(c.env.DB, t, walletProvider(c.env)?.mode ?? null);
    const visitsInPeriod = weeks.reduce((a, w) => a + w.visits, 0);
    return c.json({
      report,
      days, newRegulars, broughtBack, broughtBackCents: broughtBack * settings.money.avgSpendCents,
      comeAgainPct: people ? Math.round((returning / people) * 100) : 0, people, peopleDelta: people - peoplePrev,
      weeks, visitsInPeriod, segments, cards: all.results.length, inWallet, inWalletPct: all.results.length ? Math.round((inWallet / all.results.length) * 100) : 0,
      avgSpendCents: settings.money.avgSpendCents, estimatedCents: visitsInPeriod * settings.money.avgSpendCents,
      note: 'Estimates use your average spend per visit. Staff-confirmed visits, not till data.',
    });
  })
  // ------------------------------------------------------------ Messages (drafts only; nothing is sent in v2)
  .get('/campaigns', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    // v4: paginated history (Ram's composer): ?page=1.. of PAGE rows, newest first
    const PAGE = 8;
    const page = Math.min(1000, Math.max(1, Number.parseInt(c.req.query('page') ?? '1', 10) || 1));
    const total = (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM campaigns WHERE tenant_id = ?`).bind(t).first<{ n: number }>())?.n ?? 0;
    const rows = await c.env.DB.prepare(
      `SELECT c.id, c.status, c.kind, c.audience, c.message, c.offer_json, c.send_at, c.keep_days, c.repeat_rule, c.created_at, c.updated_at, c.sent_at, c.withdrawn_at,
              (SELECT COUNT(*) FROM campaign_deliveries d WHERE d.campaign_id = c.id AND d.status = 'sent') AS delivered,
              (SELECT COUNT(*) FROM customer_rewards r WHERE r.tenant_id = c.tenant_id AND r.source_type = 'campaign' AND r.source_id = c.id AND r.status = 'redeemed') AS offers_used
       FROM campaigns c WHERE c.tenant_id = ? ORDER BY c.updated_at DESC, c.id DESC LIMIT ? OFFSET ?`,
    ).bind(t, PAGE, (page - 1) * PAGE).all<Record<string, any>>();
    const provider = walletProvider(c.env);
    const saved = provider ? await savedPassCount(c.env.DB, t, provider.mode) : 0;
    return c.json({
      audiences: await audienceCounts(c.env.DB, t),
      campaigns: rows.results.map((r) => ({ id: r.id, status: r.status, kind: r.kind ?? 'marketing', audience: r.audience, message: r.message, offer: r.offer_json ? JSON.parse(r.offer_json) : null, sendAt: r.send_at, keepDays: r.keep_days, repeatRule: r.repeat_rule, updatedAt: r.updated_at, sentAt: r.sent_at, withdrawnAt: r.withdrawn_at ?? null, delivered: r.delivered, offersUsed: r.offers_used })),
      history: { page, pageSize: PAGE, total, pages: Math.max(1, Math.ceil(total / PAGE)) },
      automations: await loadAutomations(c.env.DB, t),
      messaging: (await loadSettings(c.env.DB, t)).messaging,
      serviceNotice: await serviceNoticeWindow(c.env.DB, t),
      sending: provider
        ? {
            live: true,
            mode: provider.mode,
            savedPasses: saved,
            note: provider.mode === 'google'
              ? 'Messages go to the cards saved in Google Wallet. Google shows at most 3 lock-screen alerts per card a day; after that, or in your quiet hours, the message is added to the card without an alert.'
              : 'Test mode: messages go to the simulated wallet only. Nothing reaches a phone.',
          }
        : { live: false, mode: 'off', savedPasses: 0, note: 'Wallet is not set up on this server, so messages cannot be sent yet. Drafts are saved.' },
    });
  })
  .post('/campaigns', requireRole('owner'), async (c) => {
    const raw = await readJson(c.req.raw);
    const sendNow = raw.send === true;
    delete raw.send;
    const p = campaignDraftChecked.safeParse(raw);
    if (!p.success) throw zodFail(p.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    const t = actor(c).tenantId;
    const id = newId('cmp');
    const now = Date.now();
    await c.env.DB.prepare(
      `INSERT INTO campaigns (id, tenant_id, status, kind, audience, message, offer_json, send_at, keep_days, repeat_rule, created_by, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, t, p.data.kind, p.data.audience, p.data.message, p.data.offer ? JSON.stringify(p.data.offer) : null, p.data.sendAt, p.data.keepDays, p.data.repeatRule, actor(c).userId, now, now).run();
    await audit(c.env.DB, { tenantId: t, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'campaign.draft_saved', subjectType: 'campaign', subjectId: id });
    if (!sendNow) return c.json({ id, status: 'draft' }, 201);
    const report = await sendNowOrSchedule(c, id);
    return c.json({ id, ...report }, 201);
  })
  .post('/campaigns/:id/send', requireRole('owner'), async (c) => {
    const report = await sendNowOrSchedule(c, c.req.param('id'));
    return c.json({ id: c.req.param('id'), ...report });
  })
  .post('/campaigns/:id/delete', requireRole('owner'), async (c) => {
    const r = await c.env.DB.prepare(`DELETE FROM campaigns WHERE id = ? AND tenant_id = ? AND status = 'draft'`).bind(c.req.param('id'), actor(c).tenantId).run();
    if (r.meta.changes === 0) throw notFound('Draft not found');
    return c.json({ deleted: true });
  })
  // Cancel a scheduled message before it goes. Same guarded transition the sender uses (only 'scheduled' moves), so a
  // send that already claimed it ('sending') cannot be cancelled half-way.
  .post('/campaigns/:id/cancel', requireRole('owner'), async (c) => {
    const r = await c.env.DB.prepare(`UPDATE campaigns SET status = 'cancelled', updated_at = ? WHERE id = ? AND tenant_id = ? AND status = 'scheduled'`).bind(Date.now(), c.req.param('id'), actor(c).tenantId).run();
    if (r.meta.changes === 0) throw notFound('No scheduled message to cancel');
    return c.json({ cancelled: true });
  })
  // v4 (Ram's prototype "Hide from customer view"): withdraw a sent message. The history row stays (status 'sent',
  // withdrawn_at set); each pass or class that got it has that one message taken off, and any delivery still queued
  // for quiet hours is skipped. Claim first (withdrawn_at IS NULL) so two presses never both run the provider calls.
  .post('/campaigns/:id/withdraw', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const id = c.req.param('id');
    const now = Date.now();
    const claim = await c.env.DB.prepare(`UPDATE campaigns SET withdrawn_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ? AND status IN ('sent','sending') AND withdrawn_at IS NULL`).bind(now, now, id, t).run();
    if (claim.meta.changes === 0) throw notFound('No sent message to withdraw');
    await c.env.DB.prepare(`UPDATE campaign_deliveries SET status = 'skipped', error = 'withdrawn' WHERE campaign_id = ? AND tenant_id = ? AND status = 'queued'`).bind(id, t).run();
    // Y2 (v5): at most WITHDRAW_BATCH provider calls now; the cron takes the rest off.
    const { removed, failures, left } = await withdrawBatch(c.env.DB, walletProvider(c.env), { tenantId: t, campaignId: id });
    await audit(c.env.DB, { tenantId: t, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'campaign.withdrawn', subjectType: 'campaign', subjectId: id, detail: { removed, failed: failures.length, left } });
    return c.json({ withdrawn: true, withdrawnAt: now, removed, failures, pending: left });
  })
  // ------------------------------------------------------------ locations (edit)
  .put('/locations/:id', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const name = str(b.name, 'name', { max: 60 });
    const address = str(b.address, 'address', { max: 160, optional: true }) || null;
    const lock = str(b.lockMessage, 'lockMessage', { max: 60, optional: true }) || null;
    let lat: number | null = null;
    let lng: number | null = null;
    if (b.mapPoint != null && b.mapPoint !== '') {
      const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(b.mapPoint));
      if (!m || Math.abs(+m[1]!) > 90 || Math.abs(+m[2]!) > 180) throw zodFail([{ field: 'mapPoint', message: 'Use latitude, longitude like 53.35, -6.26' }]);
      lat = +m[1]!;
      lng = +m[2]!;
    }
    const r = await c.env.DB.prepare(`UPDATE locations SET name = ?, address = ?, lock_message = ?, lat = ?, lng = ? WHERE id = ? AND tenant_id = ? AND archived_at IS NULL`)
      .bind(name, address, lock, lat, lng, c.req.param('id'), actor(c).tenantId).run();
    if (r.meta.changes === 0) throw notFound('Location not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'location.updated', subjectType: 'location', subjectId: c.req.param('id') });
    return c.json({ id: c.req.param('id'), name, address, lockMessage: lock, lat, lng });
  })
  .get('/locations/stats', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const since = Date.now() - 30 * DAY;
    const rows = await c.env.DB.prepare(
      `SELECT l.id, l.name, l.address, l.lock_message, l.lat, l.lng,
         (SELECT COUNT(*) FROM visits v WHERE v.tenant_id = l.tenant_id AND v.location_id = l.id AND v.status = 'recorded' AND v.created_at >= ?) AS visits30
       FROM locations l WHERE l.tenant_id = ? AND l.archived_at IS NULL ORDER BY l.position, l.created_at`,
    ).bind(since, t).all();
    return c.json({ locations: rows.results });
  })
  // ------------------------------------------------------------ feedback (reviews)
  .get('/feedback', requireRole('owner'), async (c) => {
    const rows = await c.env.DB.prepare(
      `SELECT f.id, f.rating, f.comment, f.reply_text, f.replied_at, f.created_at, f.member_id, cu.first_name FROM feedback f LEFT JOIN customers cu ON cu.id = f.customer_id AND cu.tenant_id = f.tenant_id
       WHERE f.tenant_id = ? AND f.hidden_at IS NULL ORDER BY f.created_at DESC LIMIT 100`,
    ).bind(actor(c).tenantId).all();
    const monthStart = (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); })();
    const stats = await c.env.DB.prepare(
      `SELECT SUM(google_prompted_at >= ?) AS asked, AVG(CASE WHEN replied_at IS NOT NULL THEN replied_at - created_at END) AS reply_ms FROM feedback WHERE tenant_id = ? AND hidden_at IS NULL`,
    ).bind(monthStart, actor(c).tenantId).first<{ asked: number | null; reply_ms: number | null }>();
    return c.json({ reviews: rows.results, reviewsSettings: (await loadSettings(c.env.DB, actor(c).tenantId)).reviews, askedGoogleThisMonth: stats?.asked ?? 0, avgReplyMs: stats?.reply_ms ?? null });
  })
  .post('/feedback/:id/reply', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const text = str(b.text, 'text', { max: 300 });
    const r = await c.env.DB.prepare(`UPDATE feedback SET reply_text = ?, replied_at = ?, replied_by = ? WHERE id = ? AND tenant_id = ?`).bind(text, Date.now(), actor(c).userId, c.req.param('id'), actor(c).tenantId).run();
    if (r.meta.changes === 0) throw notFound('Review not found');
    return c.json({ ok: true });
  })
  // ------------------------------------------------------------ v3.2: bring a friend + where customers come from
  .get('/growth', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const since = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
    const settings = await loadSettings(c.env.DB, t);
    const [views, joins, fr, top, fv] = await Promise.all([
      c.env.DB.prepare(`SELECT source, SUM(n) AS n FROM join_views WHERE tenant_id = ? AND day >= ? GROUP BY source`).bind(t, since).all<{ source: string; n: number }>(),
      c.env.DB.prepare(`SELECT source, COUNT(*) AS n FROM customers WHERE tenant_id = ? AND deleted_at IS NULL AND created_at >= ? GROUP BY source`).bind(t, Date.parse(since)).all<{ source: string; n: number }>(),
      c.env.DB.prepare(`SELECT SUM(status IN ('joined','visited','rewarded')) AS took, SUM(status IN ('visited','rewarded')) AS came FROM referrals WHERE tenant_id = ? AND referred_customer_id IS NOT NULL`).bind(t).first<{ took: number | null; came: number | null }>(),
      c.env.DB.prepare(`SELECT cu.first_name, COUNT(*) AS n FROM referrals r LEFT JOIN customers cu ON cu.id = r.referrer_customer_id WHERE r.tenant_id = ? AND r.referred_customer_id IS NOT NULL AND r.status IN ('visited','rewarded') GROUP BY r.referrer_customer_id ORDER BY n DESC LIMIT 5`).bind(t).all<{ first_name: string | null; n: number }>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS n FROM visits v JOIN members m ON m.id = v.member_id AND m.tenant_id = v.tenant_id JOIN referrals r ON r.tenant_id = m.tenant_id AND r.referred_customer_id = m.customer_id WHERE v.tenant_id = ? AND v.status = 'recorded' AND r.status IN ('visited','rewarded')`).bind(t).first<{ n: number }>(),
    ]);
    const label: Record<string, string> = { poster: 'Poster', website: 'Your website', story: 'Instagram story', station: 'Counter tablet', friend: 'A friend', direct: 'Direct link', join: 'Direct link' };
    const rows = new Map<string, { source: string; label: string; scans: number; joined: number }>();
    const row = (k: string) => { const key = k === 'join' ? 'direct' : k; if (!rows.has(key)) rows.set(key, { source: key, label: label[key] ?? key, scans: 0, joined: 0 }); return rows.get(key)!; };
    for (const v of views.results) row(v.source).scans += v.n;
    for (const j of joins.results) row(j.source).joined += j.n;
    return c.json({
      friends: { tookInvite: fr?.took ?? 0, cameIn: fr?.came ?? 0, visits: fv?.n ?? 0, spentCents: (fv?.n ?? 0) * settings.money.avgSpendCents, currency: settings.money.currency, top: top.results.map((x) => ({ name: x.first_name ?? 'A customer', friends: x.n })) },
      days: 90,
      sources: [...rows.values()].sort((a, b) => b.scans + b.joined - (a.scans + a.joined)),
    });
  })
  // ------------------------------------------------------------ team (stamps this month + permissions)
  .get('/team', requireRole('owner'), async (c) => {
    const t = actor(c).tenantId;
    const monthStart = (() => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); })();
    const rows = await c.env.DB.prepare(
      `SELECT tu.user_id, tu.role, tu.permissions_json, u.display_name, u.email,
         (SELECT COUNT(*) FROM visits v WHERE v.tenant_id = tu.tenant_id AND v.staff_user_id = tu.user_id AND v.status = 'recorded' AND v.created_at >= ?) AS stamps_month,
         (SELECT MAX(created_at) FROM visits v WHERE v.tenant_id = tu.tenant_id AND v.staff_user_id = tu.user_id) AS last_stamp_at
       FROM tenant_users tu JOIN users u ON u.id = tu.user_id WHERE tu.tenant_id = ? AND tu.revoked_at IS NULL ORDER BY tu.created_at`,
    ).bind(monthStart, t).all<Record<string, any>>();
    return c.json({ members: rows.results.map((r) => ({ userId: r.user_id, role: r.role, name: r.display_name, email: r.email, you: r.user_id === actor(c).userId, stampsThisMonth: r.stamps_month, lastStampAt: r.last_stamp_at, permissions: r.role === 'staff' ? { redeem: true, bonus: false, sell: true, reports: false, ...JSON.parse(r.permissions_json) } : { redeem: true, bonus: true, sell: true, reports: true } })), viewerRole: actor(c).role });
  })
  .put('/staff/:userId/permissions', requireRole('owner'), async (c) => {
    const b = await readJson(c.req.raw);
    const perms: Record<string, boolean> = {};
    for (const k of ['redeem', 'bonus', 'sell', 'reports']) perms[k] = b[k] === true;
    const r = await c.env.DB.prepare(`UPDATE tenant_users SET permissions_json = ? WHERE tenant_id = ? AND user_id = ? AND role = 'staff' AND revoked_at IS NULL`).bind(JSON.stringify(perms), actor(c).tenantId, c.req.param('userId')).run();
    if (r.meta.changes === 0) throw notFound('Staff member not found');
    await audit(c.env.DB, { tenantId: actor(c).tenantId, actorUserId: actor(c).userId, actorRole: actor(c).role, action: 'staff.permissions', subjectType: 'user', subjectId: c.req.param('userId'), detail: perms });
    return c.json({ permissions: perms });
  });
