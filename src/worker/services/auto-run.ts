/**
 * Scheduled automatic messages (v3.2): birthday, slipping away, win-back. Run by the 5-minute cron.
 *
 * Rules (the same promises the Messages tab makes under "Sent for you" and "Never too much"):
 *  - only cards with a pass saved on the current wallet provider (there is nobody to message otherwise);
 *  - only customers with the separate marketing consent (customers.marketing_consent_at, ROADMAP-2 Phase 1); the
 *    birthday itself is only ever kept behind the "keep my details" tick (consent_at);
 *  - never in the shop's quiet hours, and only from the shop's send hour (SEND_FROM_HOUR, local time) onwards, so a
 *    message never lands at 06:00 just because the cron ran then;
 *  - at most `maxPerWeek` messages per pass per 7 days counting campaigns and these automations (welcome and
 *    reward-ready are news about the customer's own card and are not counted, as the Messages tab says);
 *  - each send is de-duplicated by a stable message id (birthday once a year, slipping-away / win-back once per
 *    absence, keyed by the last visit), so retries and overlapping cron runs never send twice;
 *  - bonus stamps from the automation's settings are added through the append-only ledger in the same step, with
 *    an idempotent ref, and the pass is re-synced through the outbox.
 * Bounded per run (MAX_SENDS) to stay inside the Workers Free subrequest budget; the next run continues.
 *
 * v4 (14 Dec 2026), matching Ram's prototype birthday flow (chatgpt/worker/wallet-birthday.mjs):
 *  - each send RESERVES its slot (auto_sends, INSERT OR IGNORE on the stable message id) before any provider write;
 *    a reserved slot is never replayed by another run, even after a timeout or a provider error;
 *  - the bonus stamp lands first (phase 'stamped'), then the message, then the phase records 'accepted' or
 *    'alert_uncertain' (Google may have taken it; reconcile, never resend);
 *  - the message carries an end date (AUTO_MESSAGE_DAYS) so it leaves the pass, like the composer's "Hide after";
 *  - review_request is sent too: once per customer, `afterDays` after a visit (consent, quiet hours and the weekly
 *    cap apply as for the others).
 */
import { settleGift } from './gifts';
import { id as newId } from '../lib/crypto';
import { parseSection } from '../../shared/schemas/settings';
import { notificationTitle } from '../../shared/wallet-rules';
import type { WalletProvider } from '../wallet/provider';
import { loadAutomations } from './wallet-auto';
import { inQuietHours, MESSAGE_CONSENT_SQL, notifyBudgetLeft, record } from './wallet-messages';
import { shopLocale } from '../routes/v2';
import { AUTO_SEND_FROM_HOUR, BIRTHDAY_BONUS_MAX } from '../../shared/schemas/settings';

const DAY = 86400_000;
/** Automatic messages go out from 10:00 shop time (as the Shop details page says). */
export const SEND_FROM_HOUR = AUTO_SEND_FROM_HOUR;
const MAX_SENDS = 10;
/** Message-id prefixes that count towards the weekly cap (campaign ids are counted by campaign_id). */
const CAPPED = ['bday_', 'slip_', 'winb_', 'rev_', 'chal_']; // design-2: chal_ = Challenge evening reminders
/** Automatic messages leave the pass after this many days (the composer's default "Hide this message after"). */
export const AUTO_MESSAGE_DAYS = 7;

type Kind = 'birthday' | 'slipping_away' | 'win_back' | 'review_request';
export interface AutoRunReport { considered: number; sent: number; skipped: Record<string, number> }

function localParts(tz: string, now: number) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day), hour: Number(p.hour) % 24 };
}

export const birthdayMessageId = (memberId: string, year: number) => `bday_${memberId}_${year}`;
export const absenceMessageId = (kind: 'slipping_away' | 'win_back', memberId: string, lastVisitAt: number) => `${kind === 'slipping_away' ? 'slip' : 'winb'}_${memberId}_${lastVisitAt}`;
export const reviewMessageId = (memberId: string) => `rev_${memberId}`;

export async function sentThisWeek(db: D1Database, objectId: string, now: number): Promise<number> {
  const like = CAPPED.map(() => `message_id LIKE ?`).join(' OR ');
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: LIKE placeholders built from the constant CAPPED list; every value is a ? binding
  const r = await db
    .prepare(`SELECT COUNT(*) AS n FROM wallet_messages WHERE target_id = ? AND status = 'sent' AND created_at > ? AND (campaign_id IS NOT NULL OR ${like})`) // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
    .bind(objectId, now - 7 * DAY, ...CAPPED.map((p) => `${p}%`))
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** Add bonus stamps once per ref (append-only ledger + member balance + outbox), all or nothing. */
/**
 * Bonus stamps on a card: one ledger_events 'bonus' row (UNIQUE(tenant_id, ref) makes a retry a no-op), the card's stamps
 * and version, and a wallet_sync outbox job at the new version, in ONE batch. Not a visit, so it never starts a cooldown.
 * sourceType defaults to 'automation'; the join page's welcome stamp passes 'welcome'.
 */
export async function grantBonus(db: D1Database, a: { tenantId: string; memberId: string; quantity: number; ref: string; sourceId: string; reason: string; now: number; sourceType?: 'automation' | 'welcome' }): Promise<boolean> {
  if (a.quantity <= 0) return false;
  const lid = newId('led');
  const res = await db.batch([
    db.prepare(
      `INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
       SELECT ?, m.tenant_id, m.program_id, m.id, m.customer_id, NULL, 'bonus', ?, ?, ?, ?, NULL, json_object('reason', ?), ?
       FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
       JOIN program_revisions pr ON pr.id = p.current_revision_id AND pr.tenant_id = p.tenant_id
       WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' AND pr.kind NOT IN ('points','levels','prepaid','membership','visit_pack','coupon')
       ON CONFLICT(tenant_id, ref) DO NOTHING`,
    ).bind(lid, a.quantity, a.ref, a.sourceType ?? 'automation', a.sourceId, a.reason, a.now, a.memberId, a.tenantId),
    db.prepare(`UPDATE members SET stamps = stamps + ?, version = version + 1 WHERE id = ? AND tenant_id = ? AND EXISTS (SELECT 1 FROM ledger_events WHERE id = ?)`)
      .bind(a.quantity, a.memberId, a.tenantId, lid),
    db.prepare(
      `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
       SELECT ?, tenant_id, id, 'wallet_sync', version, 'pending', 0, ?, ?, ? FROM members WHERE id = ? AND EXISTS (SELECT 1 FROM ledger_events WHERE id = ?)`,
    ).bind(newId('obx'), a.now, a.now, a.now, a.memberId, lid),
  ]);
  const awarded = (res[0]?.meta.changes ?? 0) > 0;
  if (awarded) await settleGift(db, a.tenantId, a.memberId, a.now).catch(() => null);
  return awarded;
}

interface Candidate { member_id: string; customer_id: string | null; tenant_id: string; program_id: string; object_id: string; class_id: string; last_visit_at: number | null; shop: string }

/**
 * D3 (decided 14 Dec 2026): at most ONE birthday bonus stamp per customer per year, and only with consent.
 * - quantity is fixed at BIRTHDAY_BONUS_MAX (a shop setting above 1 is clamped, the API refuses it);
 * - the ledger ref is per customer and year (`bday:<customer>:<year>`), and ledger_events has UNIQUE(tenant_id, ref),
 *   so a second card of the same customer in the same shop, a retry or an overlapping cron run cannot add another;
 * - the insert itself checks consent (customers.consent_at set, not deleted), so no caller can skip it.
 */
export { BIRTHDAY_BONUS_MAX };
export const birthdayBonusRef = (customerId: string, year: number) => `bday:${customerId}:${year}`;
/** The join page's welcome stamp: exactly 1 per card (ref welcome:<member>), for Stamps and Spin to win, when the shop turned it on. */
export const WELCOME_STAMPS = 1;
export const welcomeStampRef = (memberId: string) => `welcome:${memberId}`;
export async function grantWelcomeStamp(db: D1Database, a: { tenantId: string; memberId: string; now?: number }): Promise<boolean> {
  return grantBonus(db, { tenantId: a.tenantId, memberId: a.memberId, quantity: WELCOME_STAMPS, ref: welcomeStampRef(a.memberId), sourceId: a.memberId, reason: 'welcome', sourceType: 'welcome', now: a.now ?? Date.now() });
}
export async function grantBirthdayBonus(db: D1Database, a: { tenantId: string; memberId: string; customerId: string; year: number; now: number }): Promise<boolean> {
  const lid = newId('led');
  const ref = birthdayBonusRef(a.customerId, a.year);
  const res = await db.batch([
    db.prepare(
      `INSERT INTO ledger_events (id, tenant_id, program_id, member_id, customer_id, location_id, kind, quantity, ref, source_type, source_id, actor_user_id, meta_json, created_at)
       SELECT ?, m.tenant_id, m.program_id, m.id, m.customer_id, NULL, 'bonus', ?, ?, 'automation', ?, NULL, json_object('reason', 'birthday'), ?
       FROM members m JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
       JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id
       JOIN program_revisions pr ON pr.id = p.current_revision_id AND pr.tenant_id = p.tenant_id
       WHERE m.id = ? AND m.tenant_id = ? AND m.customer_id = ? AND m.status = 'active' AND pr.kind NOT IN ('points','levels','prepaid','membership','visit_pack','coupon') AND cu.consent_at IS NOT NULL AND cu.deleted_at IS NULL
       ON CONFLICT(tenant_id, ref) DO NOTHING`,
    ).bind(lid, BIRTHDAY_BONUS_MAX, ref, ref, a.now, a.memberId, a.tenantId, a.customerId),
    db.prepare(`UPDATE members SET stamps = stamps + ?, version = version + 1 WHERE id = ? AND tenant_id = ? AND EXISTS (SELECT 1 FROM ledger_events WHERE id = ?)`)
      .bind(BIRTHDAY_BONUS_MAX, a.memberId, a.tenantId, lid),
    db.prepare(
      `INSERT INTO outbox (id, tenant_id, member_id, kind, target_version, status, attempts, next_attempt_at, created_at, updated_at)
       SELECT ?, tenant_id, id, 'wallet_sync', version, 'pending', 0, ?, ?, ? FROM members WHERE id = ? AND EXISTS (SELECT 1 FROM ledger_events WHERE id = ?)`,
    ).bind(newId('obx'), a.now, a.now, a.now, a.memberId, lid),
  ]);
  const awarded = (res[0]?.meta.changes ?? 0) > 0;
  if (awarded) await settleGift(db, a.tenantId, a.memberId, a.now).catch(() => null);
  return awarded;
}

export async function runAutomations(db: D1Database, provider: WalletProvider, now = Date.now()): Promise<AutoRunReport> {
  const report: AutoRunReport = { considered: 0, sent: 0, skipped: {} };
  const skip = (why: string) => { report.skipped[why] = (report.skipped[why] ?? 0) + 1; };
  // Shops with at least one of the three switched on (defaults: birthday + slipping away on, win-back off).
  const tenants = await db
    .prepare(`SELECT DISTINCT m.tenant_id FROM wallet_refs w JOIN members m ON m.id = w.member_id WHERE w.provider = ? AND m.status = 'active' LIMIT 200`)
    .bind(provider.mode)
    .all<{ tenant_id: string }>();
  for (const { tenant_id: tid } of tenants.results) {
    if (report.sent >= MAX_SENDS) break;
    const autos = await loadAutomations(db, tid);
    const kinds = (['birthday', 'slipping_away', 'win_back', 'review_request'] as Kind[]).filter((k) => autos[k]?.enabled);
    if (!kinds.length) continue;
    const settings = await db.prepare(`SELECT section, json FROM tenant_settings WHERE tenant_id = ? AND section IN ('messaging','money')`).bind(tid).all<{ section: string; json: string }>();
    const raw = (s: string) => JSON.parse(settings.results.find((r) => r.section === s)?.json ?? '{}');
    const messaging = parseSection('messaging', raw('messaging'));
    const money = parseSection('money', raw('money'));
    if (!messaging.ok || !money.ok) continue;
    const tz = money.value.timezone || (await shopLocale(db, tid)).timezone;
    const local = localParts(tz, now);
    if (local.hour < SEND_FROM_HOUR || inQuietHours(messaging.value, now, tz)) { skip('quiet_or_early'); continue; }
    for (const kind of kinds) {
      if (report.sent >= MAX_SENDS) break;
      const cfg = autos[kind]!.config as { message?: string; bonusStamps?: number; afterDays?: number };
      const base = `SELECT m.id AS member_id, m.customer_id, m.tenant_id, m.program_id, w.object_id, w.class_id, m.last_visit_at, t.name AS shop
        FROM members m JOIN wallet_refs w ON w.member_id = m.id AND w.provider = ? JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id
        JOIN tenants t ON t.id = m.tenant_id
        WHERE m.tenant_id = ? AND m.status = 'active' AND ${MESSAGE_CONSENT_SQL}`;
      let rows: Candidate[] = [];
      if (kind === 'birthday') {
        rows = (await db.prepare(`${base} AND cu.birthday_month = ? AND cu.birthday_day = ? LIMIT 25`).bind(provider.mode, tid, local.month, local.day).all<Candidate>()).results; // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
      } else if (kind === 'slipping_away') {
        // Same definition as the "Slipping away" audience: came at least twice, last visit 21-60 days ago.
        rows = (await db.prepare(`${base} AND m.visit_count >= 2 AND m.last_visit_at < ? AND m.last_visit_at >= ? LIMIT 25`).bind(provider.mode, tid, now - 21 * DAY, now - 60 * DAY).all<Candidate>()).results; // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
      } else if (kind === 'review_request') {
        // One ask per customer, the day(s) after a visit (afterDays), within a week of it.
        const after = Math.max(1, cfg.afterDays ?? 1);
        rows = (await db.prepare(`${base} AND m.visit_count >= 1 AND m.last_visit_at < ? AND m.last_visit_at >= ? LIMIT 25`).bind(provider.mode, tid, now - after * DAY, now - (after + 7) * DAY).all<Candidate>()).results; // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
      } else {
        const after = Math.max(1, cfg.afterDays ?? 30);
        rows = (await db.prepare(`${base} AND m.visit_count >= 1 AND m.last_visit_at < ? AND m.last_visit_at >= ? LIMIT 25`).bind(provider.mode, tid, now - after * DAY, now - (after + 60) * DAY).all<Candidate>()).results; // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
      }
      for (const c of rows) {
        if (report.sent >= MAX_SENDS) break;
        report.considered++;
        const messageId = kind === 'birthday' ? birthdayMessageId(c.member_id, local.year) : kind === 'review_request' ? reviewMessageId(c.member_id) : absenceMessageId(kind, c.member_id, c.last_visit_at ?? 0);
        const done = await db.prepare(`SELECT 1 FROM wallet_messages WHERE target_id = ? AND message_id = ? AND status = 'sent'`).bind(c.object_id, messageId).first();
        if (done) { skip('already_sent'); continue; }
        if ((await sentThisWeek(db, c.object_id, now)) >= messaging.value.maxPerWeek) { skip('weekly_cap'); continue; }
        const body = String(cfg.message ?? '').slice(0, 79);
        if (!body) { skip('no_text'); continue; }
        // Reserve before any provider write; a slot that exists (any phase) is never sent again.
        const reserved = await db.prepare(`INSERT OR IGNORE INTO auto_sends (slot, tenant_id, member_id, kind, phase, created_at, updated_at) VALUES (?, ?, ?, ?, 'reserved', ?, ?)`)
          .bind(messageId, tid, c.member_id, kind, now, now).run();
        if ((reserved.meta.changes ?? 0) !== 1) { skip('reserved'); continue; }
        const phase = (v: string) => db.prepare(`UPDATE auto_sends SET phase = ?, updated_at = ? WHERE slot = ?`).bind(v, now, messageId).run();
        // ROADMAP-2 Phase 1: a review ask never adds stamps, even if an old saved setting says so (no reward for reviews).
        if (kind !== 'review_request' && (cfg.bonusStamps ?? 0) > 0) {
          try {
            if (kind === 'birthday') {
              if (c.customer_id) await grantBirthdayBonus(db, { tenantId: tid, memberId: c.member_id, customerId: c.customer_id, year: local.year, now });
            } else {
              await grantBonus(db, { tenantId: tid, memberId: c.member_id, quantity: Math.min(5, cfg.bonusStamps!), ref: `auto:${messageId}`, sourceId: messageId, reason: kind, now });
            }
            await phase('stamped');
          } catch {
            await phase('stamp_uncertain');
            skip('stamp_failed');
            continue;
          }
        }
        const notify = await notifyBudgetLeft(db, [c.object_id, c.class_id], now);
        try {
          const r = await provider.addMessage({ type: 'object', id: c.object_id }, { id: messageId, header: notificationTitle(c.shop), body, notify, until: now + AUTO_MESSAGE_DAYS * DAY });
          await record(db, { tenantId: tid, campaignId: null, provider: provider.mode, type: 'object', target: c.object_id, messageId, notify, ok: r.ok, detail: r.detail, now, body });
          await phase(r.ok ? 'accepted' : 'alert_uncertain');
          if (!r.ok) { skip('provider_failed'); continue; }
          report.sent++;
        } catch {
          await phase('alert_uncertain');
          skip('provider_error');
        }
      }
    }
  }
  return report;
}
