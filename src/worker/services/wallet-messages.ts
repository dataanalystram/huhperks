/**
 * Messages tab -> Google Wallet messages.
 *  - Messages are marketing. Since ROADMAP-2 Phase 1 (16 Dec 2026) they reach ONLY customers who gave the SEPARATE
 *    marketing consent ("Send me offers", customers.marketing_consent_at, not deleted), exactly like the automatic
 *    messages (auto-run.ts). The "keep my details" tick (consent_at) does not count. A service notice (D7) is not
 *    marketing and reaches every saved pass.
 *  - Every audience, "everyone" included, is sent as one addMessage per saved pass of a consenting customer, queued
 *    in campaign_deliveries and sent in small batches (Workers Free allows 50 subrequests per invocation), the rest
 *    by the 5-minute cron. A class-level message is never used for a campaign: it shows on every pass of the card,
 *    including holders who never consented and people who save the card later.
 *  - A tracked offer is put only on consenting customers' cards.
 *  - Consent is checked again when each queued message goes out, so a customer who deleted their card or details
 *    after the send was queued is skipped.
 * Notifications: TEXT_AND_NOTIFY unless it is the shop's quiet hours or the target already had 3 notifying
 * messages in 24 h (Google's per-pass limit); then the message is still added, as TEXT.
 * Customers without consent or without a saved pass cannot be reached and are counted as skipped.
 * There is no "service message to everyone" (e.g. a terms change) channel yet; see docs/OPEN-ISSUES.md.
 */
import { id as newId } from '../lib/crypto';
import { ApiError, notFound } from '../lib/errors';
import type { WalletMessage, WalletProvider } from '../wallet/provider';
import { audienceSql, MEMBER_FROM } from './audience';
import { parseSection } from '../../shared/schemas/settings';
import type { Audience } from '../../shared/schemas/settings';
import { notificationBody, notificationTitle } from '../../shared/wallet-rules';
import { loadSettings } from '../routes/v2';
import { issueCampaignOffers, offerExpiry } from './offers';
import { offerShort, WALLET_LIMITS } from '../../shared/wallet-rules';

const DAY = 86400_000;
export const NOTIFY_PER_DAY = WALLET_LIMITS.notifyPerDay;
const BATCH = 8;

export function inQuietHours(m: { quietFrom: number; quietUntil: number }, now: number, tz: string): boolean {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hour12: false }).format(new Date(now))) % 24;
  if (m.quietFrom === m.quietUntil) return false;
  return m.quietFrom > m.quietUntil ? h >= m.quietFrom || h < m.quietUntil : h >= m.quietFrom && h < m.quietUntil;
}

interface Offer { kind: 'percent_off' | 'amount_off' | 'free_item' | 'bonus_stamps'; value: number; onWhat: string; lastDay: string }

export async function notifyBudgetLeft(db: D1Database, targetIds: string[], now: number): Promise<boolean> {
  if (!targetIds.length) return true;
  const q = `SELECT COUNT(*) AS n FROM wallet_messages WHERE notify = 1 AND status = 'sent' AND created_at > ? AND target_id IN (${targetIds.map(() => '?').join(',')})`;
  const n = (await db.prepare(q).bind(now - DAY, ...targetIds).first<{ n: number }>())?.n ?? 0;
  return n < NOTIFY_PER_DAY;
}

export async function record(db: D1Database, r: { tenantId: string; campaignId: string | null; provider: string; type: 'class' | 'object'; target: string; messageId: string; notify: boolean; ok: boolean; detail: string; now: number; body?: string | null }) {
  // body (migration 0015): the per-pass text, so the owner's customer page can show what went out. Campaign text is
  // on campaigns.message already, so campaign rows keep it null.
  await db
    .prepare(`INSERT INTO wallet_messages (id, tenant_id, campaign_id, provider, target_type, target_id, message_id, notify, status, detail, created_at, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(newId('wms'), r.tenantId, r.campaignId, r.provider, r.type, r.target, r.messageId, r.notify && r.ok && !/without notification/.test(r.detail) ? 1 : 0, r.ok ? 'sent' : 'failed', r.detail.slice(0, 300), r.now, r.campaignId ? null : (r.body ?? null)?.slice(0, 300) ?? null)
    .run();
}

interface CampaignRow { id: string; tenant_id: string; status: string; audience: Audience; message: string; offer_json: string | null; send_at: number | null; keep_days?: number | null }

async function shopHeader(db: D1Database, tenantId: string): Promise<string> {
  const r = await db.prepare(`SELECT name FROM tenants WHERE id = ?`).bind(tenantId).first<{ name: string }>();
  return notificationTitle(r?.name ?? 'Your card');
}

/** Message body for a campaign (message + offer line). */
export function campaignMessage(c: Pick<CampaignRow, 'id' | 'message' | 'offer_json' | 'keep_days'>, header: string, notify: boolean, currency?: string, from?: number): WalletMessage {
  const offer = c.offer_json ? (JSON.parse(c.offer_json) as Offer) : null;
  const body = notificationBody(c.message, offer, currency);
  const offerEnd = offer ? Date.parse(`${offer.lastDay}T23:59:59Z`) : NaN;
  // v4: "Hide this message after" keep_days (from the send time); the offer's last day ends it sooner.
  const kept = c.keep_days && from ? from + c.keep_days * 86400_000 : NaN;
  const ends = [offerEnd, kept].filter((x) => Number.isFinite(x));
  return { id: c.id, header, body, notify, until: ends.length ? Math.min(...ends) : null };
}

/** classMessages stays in the report for API compatibility and is always 0: campaigns are sent per pass (consent). */
export interface SendReport { status: 'sent' | 'sending' | 'scheduled'; reachedPasses: number; skippedNoPass: number; skippedNoConsent: number; classMessages: number; queued: number; notify: boolean; failures: string[] }

/**
 * SQL condition (customers cu) for "may receive marketing messages": the separate marketing consent (ROADMAP-2
 * Phase 1), the same rule the automatic messages, streak reminders and offers use.
 */
export const MESSAGE_CONSENT_SQL = 'cu.marketing_consent_at IS NOT NULL AND cu.deleted_at IS NULL';

/**
 * Send (or schedule) a campaign. Idempotent: only a draft/scheduled campaign moves to sending, once.
 */
export async function sendCampaign(db: D1Database, provider: WalletProvider, origin: string, tenantId: string, campaignId: string, now = Date.now()): Promise<SendReport> {
  const c = await db.prepare(`SELECT id, tenant_id, status, kind, audience, message, offer_json, send_at, keep_days FROM campaigns WHERE id = ? AND tenant_id = ?`).bind(campaignId, tenantId).first<CampaignRow & { kind: string }>();
  if (!c) throw notFound('Message not found');
  const service = c.kind === 'service';
  if (service && c.status === 'draft') {
    const w = await serviceNoticeWindow(db, tenantId, now, c.id);
    if (!w.allowed) throw new ApiError(429, 'SERVICE_NOTICE_LIMIT', `One service notice every ${SERVICE_NOTICE_EVERY_DAYS} days. The next one can go from ${new Date(w.nextAllowedAt!).toISOString().slice(0, 10)}.`, [{ field: 'nextAllowedAt', message: String(w.nextAllowedAt) }]);
  }
  if (c.send_at && c.send_at > now + 60_000) {
    const r = await db.prepare(`UPDATE campaigns SET status = 'scheduled', updated_at = ? WHERE id = ? AND tenant_id = ? AND status IN ('draft','scheduled')`).bind(now, c.id, tenantId).run();
    if (r.meta.changes === 0) throw new ApiError(409, 'CONFLICT', 'This message was already sent.');
    return { status: 'scheduled', reachedPasses: 0, skippedNoPass: 0, skippedNoConsent: 0, classMessages: 0, queued: 0, notify: false, failures: [] };
  }
  const claim = await db.prepare(`UPDATE campaigns SET status = 'sending', updated_at = ? WHERE id = ? AND tenant_id = ? AND status IN ('draft','scheduled')`).bind(now, c.id, tenantId).run();
  if (claim.meta.changes === 0) throw new ApiError(409, 'CONFLICT', 'This message was already sent.');

  const msgRow = await db.prepare(`SELECT json FROM tenant_settings WHERE tenant_id = ? AND section = 'messaging'`).bind(tenantId).first<{ json: string }>();
  const messaging = parseSection('messaging', msgRow ? JSON.parse(msgRow.json) : {});
  const shop = await loadSettings(db, tenantId);
  const tz = shop.money.timezone;
  const currency = shop.money.currency;
  const quiet = messaging.ok ? inQuietHours(messaging.value as { quietFrom: number; quietUntil: number }, now, tz) : false;
  const q = audienceSql(c.audience);
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  const members = await db
    .prepare(`SELECT m.id, m.customer_id, m.program_id, w.object_id, CASE WHEN ${MESSAGE_CONSENT_SQL} THEN 1 ELSE 0 END AS consented FROM ${MEMBER_FROM.replace('FROM members m', 'members m LEFT JOIN wallet_refs w ON w.member_id = m.id AND w.provider = ?')} AND ${q.where} LIMIT 5000`)
    .bind(provider.mode, tenantId, ...q.binds(now, now, tz))
    .all<{ id: string; customer_id: string; program_id: string; object_id: string | null; consented: number }>();
  // D7: a service notice reaches every saved pass (no marketing consent needed); campaigns only consenting customers.
  const consenting = service ? members.results : members.results.filter((m) => m.consented === 1);
  const withPass = consenting.filter((m) => m.object_id);
  // v3.2 tracked offers: the offer goes on every consenting card in the audience, one use each, until its last day
  if (c.offer_json && !service) {
    const o = JSON.parse(c.offer_json) as Offer;
    await issueCampaignOffers(db, { tenantId, campaignId: c.id, title: offerShort(o, currency), expiresAt: offerExpiry(o.lastDay, tz), members: consenting, now });
  }
  const report: SendReport = {
    status: 'sending',
    reachedPasses: 0,
    skippedNoPass: consenting.length - withPass.length,
    skippedNoConsent: members.results.length - consenting.length,
    classMessages: 0,
    queued: 0,
    notify: !quiet,
    failures: [],
  };

  const stmts = withPass.map((m) =>
    db.prepare(`INSERT OR IGNORE INTO campaign_deliveries (id, tenant_id, campaign_id, customer_id, member_id, channel, status, queued_at) VALUES (?, ?, ?, ?, ?, 'wallet', 'queued', ?)`)
      .bind(newId('dlv'), tenantId, c.id, m.customer_id, m.id, now),
  );
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  const done = await processDeliveries(db, provider, { tenantId, campaignId: c.id, now, limit: BATCH, quiet });
  report.reachedPasses = done.sent;
  report.failures.push(...done.failures);
  report.queued = done.left;
  report.status = done.left === 0 ? 'sent' : 'sending';
  // only report an alert that really went out: quiet hours, or a pass past Google's daily alert limit, means TEXT
  if (quiet || done.alerted < done.sent) report.notify = false;
  return report;
}

/** Send queued per-pass messages. Called right after a send and by the cron. */
export async function processDeliveries(db: D1Database, provider: WalletProvider, o: { tenantId?: string; campaignId?: string; now?: number; limit?: number; quiet?: boolean } = {}) {
  const now = o.now ?? Date.now();
  const where = [`d.status = 'queued'`, `d.campaign_id IS NOT NULL`];
  const binds: unknown[] = [provider.mode];
  if (o.tenantId) { where.push('d.tenant_id = ?'); binds.push(o.tenantId); }
  if (o.campaignId) { where.push('d.campaign_id = ?'); binds.push(o.campaignId); }
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  const rows = await db
    .prepare(
      `SELECT d.id, d.tenant_id, d.campaign_id, d.member_id, w.object_id, w.class_id, c.message, c.notification_title, c.offer_json, c.keep_days,
              CASE WHEN c.kind = 'service' OR ${MESSAGE_CONSENT_SQL} THEN 1 ELSE 0 END AS consented, c.kind
       FROM campaign_deliveries d JOIN campaigns c ON c.id = d.campaign_id AND c.tenant_id = d.tenant_id
       LEFT JOIN wallet_refs w ON w.member_id = d.member_id AND w.provider = ?
       LEFT JOIN customers cu ON cu.id = d.customer_id AND cu.tenant_id = d.tenant_id
       WHERE ${where.join(' AND ')} ORDER BY d.queued_at LIMIT ?`,
    )
    .bind(...binds, o.limit ?? BATCH)
    .all<{ id: string; tenant_id: string; campaign_id: string; member_id: string; object_id: string | null; class_id: string | null; message: string; notification_title: string | null; offer_json: string | null; keep_days: number | null; consented: number; kind: string }>();
  let sent = 0;
  let alerted = 0;
  const failures: string[] = [];
  const headers = new Map<string, string>();
  const currencies = new Map<string, string>();
  for (const d of rows.results) {
    if (d.consented !== 1) {
      await db.prepare(`UPDATE campaign_deliveries SET status = 'skipped', error = 'no consent' WHERE id = ?`).bind(d.id).run();
      continue;
    }
    if (!d.object_id) {
      await db.prepare(`UPDATE campaign_deliveries SET status = 'skipped', error = 'no saved pass' WHERE id = ?`).bind(d.id).run();
      continue;
    }
    if (!headers.has(d.tenant_id)) headers.set(d.tenant_id, await shopHeader(db, d.tenant_id));
    if (!currencies.has(d.tenant_id)) currencies.set(d.tenant_id, (await loadSettings(db, d.tenant_id)).money.currency);
    const objectId = provider.objectId(d.tenant_id, d.member_id);
    const notify = !o.quiet && (await notifyBudgetLeft(db, [objectId, d.class_id ?? ''], now));
    const r = await provider.addMessage({ type: 'object', id: objectId }, campaignMessage({ id: d.campaign_id, message: d.message, offer_json: d.kind === 'service' ? null : d.offer_json, keep_days: d.keep_days }, d.notification_title ?? headers.get(d.tenant_id)!, notify, currencies.get(d.tenant_id), now));
    await record(db, { tenantId: d.tenant_id, campaignId: d.campaign_id, provider: provider.mode, type: 'object', target: objectId, messageId: d.campaign_id, notify, ok: r.ok, detail: r.detail, now });
    await db.prepare(`UPDATE campaign_deliveries SET status = ?, sent_at = ?, error = ? WHERE id = ?`).bind(r.ok ? 'sent' : 'failed', r.ok ? now : null, r.ok ? null : r.detail.slice(0, 200), d.id).run();
    if (r.ok) sent++;
    else failures.push(r.detail);
    if (r.ok && notify && !/without notification/.test(r.detail)) alerted++;
  }
  // Close campaigns with nothing left in the queue.
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  await db
    .prepare(`UPDATE campaigns SET status = 'sent', sent_at = COALESCE(sent_at, ?), updated_at = ? WHERE status = 'sending' AND NOT EXISTS (SELECT 1 FROM campaign_deliveries d WHERE d.campaign_id = campaigns.id AND d.status = 'queued')${o.tenantId ? ' AND tenant_id = ?' : ''}`)
    .bind(now, now, ...(o.tenantId ? [o.tenantId] : []))
    .run();
  const left = o.campaignId
    ? ((await db.prepare(`SELECT COUNT(*) AS n FROM campaign_deliveries WHERE campaign_id = ? AND status = 'queued'`).bind(o.campaignId).first<{ n: number }>())?.n ?? 0)
    : 0;
  return { sent, alerted, failures, left };
}

/** Cron: scheduled campaigns whose time has come. */
export async function sendDueCampaigns(db: D1Database, provider: WalletProvider, origin: string, now = Date.now()) {
  const due = await db.prepare(`SELECT id, tenant_id FROM campaigns WHERE status = 'scheduled' AND send_at <= ? ORDER BY send_at LIMIT 3`).bind(now).all<{ id: string; tenant_id: string }>();
  for (const c of due.results) {
    try {
      await sendCampaign(db, provider, origin, c.tenant_id, c.id, now);
    } catch {
      /* already sent by a concurrent run */
    }
  }
  await processDeliveries(db, provider, { now, limit: BATCH });
}

export const SERVICE_NOTICE_EVERY_DAYS = 30;
/** D7: one service notice per 30 days per shop (counting scheduled, sending and sent ones; withdrawn ones still count). */
export async function serviceNoticeWindow(db: D1Database, tenantId: string, now = Date.now(), exceptId: string | null = null) {
  const last = await db.prepare(
    `SELECT MAX(COALESCE(sent_at, send_at, updated_at)) AS at FROM campaigns WHERE tenant_id = ? AND kind = 'service' AND status IN ('scheduled','sending','sent') AND id <> ?`,
  ).bind(tenantId, exceptId ?? '').first<{ at: number | null }>();
  const next = last?.at ? last.at + SERVICE_NOTICE_EVERY_DAYS * 86_400_000 : null;
  return { allowed: !next || next <= now, nextAllowedAt: next && next > now ? next : null, everyDays: SERVICE_NOTICE_EVERY_DAYS };
}

/**
 * Y2 (v5): withdrawing a sent message takes it off each pass with one provider call per pass. Calls are capped per
 * request/cron run (WITHDRAW_BATCH) so a big shop never fires thousands of Google calls at once; each handled row is
 * marked (detail = 'withdrawn') and the cron finishes the rest.
 */
export const WITHDRAW_BATCH = 50;
export async function withdrawBatch(db: D1Database, provider: WalletProvider | null, o: { tenantId?: string; campaignId?: string; limit?: number } = {}) {
  const where = [`m.status = 'sent'`, `(m.detail IS NULL OR m.detail <> 'withdrawn')`, `c.withdrawn_at IS NOT NULL`];
  const binds: unknown[] = [];
  if (o.tenantId) { where.push('m.tenant_id = ?'); binds.push(o.tenantId); }
  if (o.campaignId) { where.push('m.campaign_id = ?'); binds.push(o.campaignId); }
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  const rows = await db.prepare(
    `SELECT m.id, m.tenant_id, m.target_type, m.target_id, m.message_id FROM wallet_messages m JOIN campaigns c ON c.id = m.campaign_id AND c.tenant_id = m.tenant_id
     WHERE ${where.join(' AND ')} LIMIT ?`,
  ).bind(...binds, o.limit ?? WITHDRAW_BATCH).all<{ id: string; tenant_id: string; target_type: 'class' | 'object'; target_id: string; message_id: string }>();
  let removed = 0;
  const failures: string[] = [];
  const seen = new Set<string>();
  for (const r of rows.results) {
    if (!provider) break;
    const k = `${r.target_type}:${r.target_id}:${r.message_id}`;
    if (!seen.has(k)) {
      seen.add(k);
      const res = await provider.removeMessage({ type: r.target_type, id: r.target_id }, r.message_id);
      if (res.ok) removed++;
      else { failures.push(res.detail.slice(0, 120)); continue; }
    }
    await db.prepare(`UPDATE wallet_messages SET detail = 'withdrawn' WHERE id = ? AND tenant_id = ?`).bind(r.id, r.tenant_id).run();
  }
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  const left = (await db.prepare(
    `SELECT COUNT(*) AS n FROM wallet_messages m JOIN campaigns c ON c.id = m.campaign_id AND c.tenant_id = m.tenant_id WHERE ${where.join(' AND ')}`,
  ).bind(...binds).first<{ n: number }>())?.n ?? 0;
  return { removed, failures, left };
}
