/**
 * Messages tab -> Google Wallet messages.
 *  - audience "everyone": one addMessage per card class = every holder of that card, in one call.
 *  - any other audience: one addMessage per saved pass in the segment, queued in campaign_deliveries and sent
 *    in small batches (Workers Free allows 50 subrequests per invocation), the rest by the 5-minute cron.
 * Notifications: TEXT_AND_NOTIFY unless it is the shop's quiet hours or the target already had 3 notifying
 * messages in 24 h (Google's per-pass limit); then the message is still added, as TEXT.
 * Customers without a saved pass cannot be reached and are counted as skipped.
 */
import { id as newId } from '../lib/crypto';
import { ApiError, notFound } from '../lib/errors';
import type { WalletMessage, WalletProvider } from '../wallet/provider';
import { audienceSql, MEMBER_FROM } from './audience';
import { loadProgramSnapshot } from './programs';
import { parseSection } from '../../shared/schemas/settings';
import type { Audience } from '../../shared/schemas/settings';
import { notificationBody, notificationTitle } from '../../shared/wallet-rules';
import { loadSettings } from '../routes/v2';
import { issueCampaignOffers, offerExpiry } from './offers';
import { offerShort } from '../../shared/wallet-rules';

const DAY = 86400_000;
export const NOTIFY_PER_DAY = 3;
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

export async function record(db: D1Database, r: { tenantId: string; campaignId: string | null; provider: string; type: 'class' | 'object'; target: string; messageId: string; notify: boolean; ok: boolean; detail: string; now: number }) {
  await db
    .prepare(`INSERT INTO wallet_messages (id, tenant_id, campaign_id, provider, target_type, target_id, message_id, notify, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(newId('wms'), r.tenantId, r.campaignId, r.provider, r.type, r.target, r.messageId, r.notify && r.ok && !/without notification/.test(r.detail) ? 1 : 0, r.ok ? 'sent' : 'failed', r.detail.slice(0, 300), r.now)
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

export interface SendReport { status: 'sent' | 'sending' | 'scheduled'; reachedPasses: number; skippedNoPass: number; classMessages: number; queued: number; notify: boolean; failures: string[] }

/**
 * Send (or schedule) a campaign. Idempotent: only a draft/scheduled campaign moves to sending, once.
 */
export async function sendCampaign(db: D1Database, provider: WalletProvider, origin: string, tenantId: string, campaignId: string, now = Date.now()): Promise<SendReport> {
  const c = await db.prepare(`SELECT id, tenant_id, status, audience, message, offer_json, send_at, keep_days FROM campaigns WHERE id = ? AND tenant_id = ?`).bind(campaignId, tenantId).first<CampaignRow>();
  if (!c) throw notFound('Message not found');
  if (c.send_at && c.send_at > now + 60_000) {
    const r = await db.prepare(`UPDATE campaigns SET status = 'scheduled', updated_at = ? WHERE id = ? AND tenant_id = ? AND status IN ('draft','scheduled')`).bind(now, c.id, tenantId).run();
    if (r.meta.changes === 0) throw new ApiError(409, 'CONFLICT', 'This message was already sent.');
    return { status: 'scheduled', reachedPasses: 0, skippedNoPass: 0, classMessages: 0, queued: 0, notify: false, failures: [] };
  }
  const claim = await db.prepare(`UPDATE campaigns SET status = 'sending', updated_at = ? WHERE id = ? AND tenant_id = ? AND status IN ('draft','scheduled')`).bind(now, c.id, tenantId).run();
  if (claim.meta.changes === 0) throw new ApiError(409, 'CONFLICT', 'This message was already sent.');

  const msgRow = await db.prepare(`SELECT json FROM tenant_settings WHERE tenant_id = ? AND section = 'messaging'`).bind(tenantId).first<{ json: string }>();
  const messaging = parseSection('messaging', msgRow ? JSON.parse(msgRow.json) : {});
  const shop = await loadSettings(db, tenantId);
  const tz = shop.money.timezone;
  const currency = shop.money.currency;
  const quiet = messaging.ok ? inQuietHours(messaging.value as { quietFrom: number; quietUntil: number }, now, tz) : false;
  const header = await shopHeader(db, tenantId);
  const q = audienceSql(c.audience);
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: only constant SQL fragments from code are interpolated; every value is a ? binding
  const members = await db
    .prepare(`SELECT m.id, m.customer_id, m.program_id, w.object_id FROM ${MEMBER_FROM.replace('FROM members m', 'members m LEFT JOIN wallet_refs w ON w.member_id = m.id AND w.provider = ?')} AND ${q.where} LIMIT 5000`)
    .bind(provider.mode, tenantId, ...q.binds(now, now, tz))
    .all<{ id: string; customer_id: string; program_id: string; object_id: string | null }>();
  const withPass = members.results.filter((m) => m.object_id);
  // v3.2 tracked offers: the offer goes on every card in the audience, one use each, until its last day
  if (c.offer_json) {
    const o = JSON.parse(c.offer_json) as Offer;
    await issueCampaignOffers(db, { tenantId, campaignId: c.id, title: offerShort(o, currency), expiresAt: offerExpiry(o.lastDay, tz), members: members.results, now });
  }
  const report: SendReport = { status: 'sending', reachedPasses: 0, skippedNoPass: members.results.length - withPass.length, classMessages: 0, queued: 0, notify: !quiet, failures: [] };

  if (c.audience === 'everyone') {
    const classes = await db.prepare(`SELECT program_id, class_id FROM wallet_classes WHERE tenant_id = ? AND provider = ? AND verified_at IS NOT NULL`).bind(tenantId, provider.mode).all<{ program_id: string; class_id: string }>();
    for (const cls of classes.results) {
      const p = await loadProgramSnapshot(db, tenantId, cls.program_id, origin);
      if (!p) continue;
      const classId = provider.classId(tenantId, cls.program_id);
      const notify = !quiet && (await notifyBudgetLeft(db, [classId], now));
      const r = await provider.addMessage({ type: 'class', id: classId }, campaignMessage(c, header, notify, currency, now));
      await record(db, { tenantId, campaignId: c.id, provider: provider.mode, type: 'class', target: classId, messageId: c.id, notify, ok: r.ok, detail: r.detail, now });
      if (r.ok) report.classMessages++;
      else report.failures.push(r.detail);
      if (!notify || !r.ok || /without notification/.test(r.detail)) report.notify = false; // only report an alert that really went out
      const reached = withPass.filter((m) => m.program_id === cls.program_id);
      const stmts = reached.map((m) =>
        db.prepare(`INSERT OR IGNORE INTO campaign_deliveries (id, tenant_id, campaign_id, customer_id, member_id, channel, status, queued_at, sent_at, error) VALUES (?, ?, ?, ?, ?, 'wallet', ?, ?, ?, ?)`)
          .bind(newId('dlv'), tenantId, c.id, m.customer_id, m.id, r.ok ? 'sent' : 'failed', now, r.ok ? now : null, r.ok ? null : r.detail.slice(0, 200)),
      );
      for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
      if (r.ok) report.reachedPasses += reached.length;
    }
    await db.prepare(`UPDATE campaigns SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ?`).bind(now, now, c.id, tenantId).run();
    report.status = 'sent';
    return report;
  }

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
  if (quiet) report.notify = false;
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
      `SELECT d.id, d.tenant_id, d.campaign_id, d.member_id, w.object_id, w.class_id, c.message, c.offer_json, c.keep_days
       FROM campaign_deliveries d JOIN campaigns c ON c.id = d.campaign_id AND c.tenant_id = d.tenant_id
       LEFT JOIN wallet_refs w ON w.member_id = d.member_id AND w.provider = ?
       WHERE ${where.join(' AND ')} ORDER BY d.queued_at LIMIT ?`,
    )
    .bind(...binds, o.limit ?? BATCH)
    .all<{ id: string; tenant_id: string; campaign_id: string; member_id: string; object_id: string | null; class_id: string | null; message: string; offer_json: string | null; keep_days: number | null }>();
  let sent = 0;
  const failures: string[] = [];
  const headers = new Map<string, string>();
  const currencies = new Map<string, string>();
  for (const d of rows.results) {
    if (!d.object_id) {
      await db.prepare(`UPDATE campaign_deliveries SET status = 'skipped', error = 'no saved pass' WHERE id = ?`).bind(d.id).run();
      continue;
    }
    if (!headers.has(d.tenant_id)) headers.set(d.tenant_id, await shopHeader(db, d.tenant_id));
    if (!currencies.has(d.tenant_id)) currencies.set(d.tenant_id, (await loadSettings(db, d.tenant_id)).money.currency);
    const objectId = provider.objectId(d.tenant_id, d.member_id);
    const notify = !o.quiet && (await notifyBudgetLeft(db, [objectId, d.class_id ?? ''], now));
    const r = await provider.addMessage({ type: 'object', id: objectId }, campaignMessage({ id: d.campaign_id, message: d.message, offer_json: d.offer_json, keep_days: d.keep_days }, headers.get(d.tenant_id)!, notify, currencies.get(d.tenant_id), now));
    await record(db, { tenantId: d.tenant_id, campaignId: d.campaign_id, provider: provider.mode, type: 'object', target: objectId, messageId: d.campaign_id, notify, ok: r.ok, detail: r.detail, now });
    await db.prepare(`UPDATE campaign_deliveries SET status = ?, sent_at = ?, error = ? WHERE id = ?`).bind(r.ok ? 'sent' : 'failed', r.ok ? now : null, r.ok ? null : r.detail.slice(0, 200), d.id).run();
    if (r.ok) sent++;
    else failures.push(r.detail);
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
  return { sent, failures, left };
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
