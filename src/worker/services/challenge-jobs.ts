/**
 * Challenge jobs on the existing 5-minute cron (design-2, P12): the nightly settle pass (rest days, broken streaks,
 * ready cards) and the evening streak reminder. The reminder goes only to a card whose streak would end tonight, at
 * the shop's reminder hour (shop time), once a day, with the same rules as every automatic message: the customer's
 * consent tick, quiet hours (no alert, and never sent), the weekly cap per card and Google's daily alert limit.
 */
import type { WalletProvider } from '../wallet/provider';
import { notificationTitle } from '../../shared/wallet-rules';
import { localDay } from '../../shared/challenge';
import { inQuietHours, MESSAGE_CONSENT_SQL, notifyBudgetLeft, record } from './wallet-messages';
import { loadSettings } from '../routes/v2';
import { sentThisWeek } from './auto-run';
import { markReminded, reminderCandidates, settleRuns, type NightlyReport } from './challenge';

/** The words on the lock screen; {days} is the streak so far (from the card's own data). */
export const STREAK_REMINDER = 'Your {days}-day streak ends tonight. Come in before closing to keep it.';
export const streakMessageId = (runId: string, day: number) => `chal_${runId}_${day}`;
const DAY = 86400_000;

export interface ChallengeJobsReport { settle: NightlyReport; reminders: { due: number; sent: number; skipped: Record<string, number> } }

export async function runChallengeJobs(db: D1Database, provider: WalletProvider | null, now = Date.now()): Promise<ChallengeJobsReport> {
  const settle = await settleRuns(db, now);
  const rep = { due: 0, sent: 0, skipped: {} as Record<string, number> };
  const skip = (w: string) => { rep.skipped[w] = (rep.skipped[w] ?? 0) + 1; };
  for (const { row, ctx, state } of await reminderCandidates(db, now)) {
    rep.due++;
    const day = localDay(ctx.tz, now);
    // reserve today's reminder first: a reserved day is never sent twice, even after a provider error
    const res = await db.prepare(`UPDATE challenge_runs SET reminded_day = ? WHERE id = ? AND tenant_id = ? AND (reminded_day IS NULL OR reminded_day <> ?)`).bind(day, row.id, row.tenant_id, day).run();
    if ((res.meta.changes ?? 0) !== 1) { skip('reserved'); continue; }
    if (!provider) { skip('no_wallet'); continue; }
    const settings = await loadSettings(db, row.tenant_id);
    if (inQuietHours(settings.messaging, now, ctx.tz)) { skip('quiet_hours'); continue; }
    const pass = await db.prepare(
      `SELECT w.object_id, w.class_id, t.name AS shop FROM members m JOIN wallet_refs w ON w.member_id = m.id AND w.provider = ?
       JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id JOIN tenants t ON t.id = m.tenant_id
       WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active' AND ${MESSAGE_CONSENT_SQL}`, // nosemgrep: huhperks-sql-template-interpolation -- reviewed: constant SQL fragment; every value is a ? binding
    ).bind(provider.mode, row.member_id, row.tenant_id).first<{ object_id: string; class_id: string; shop: string }>();
    if (!pass) { skip('no_consent_or_pass'); continue; }
    if ((await sentThisWeek(db, pass.object_id, now)) >= settings.messaging.maxPerWeek) { skip('weekly_cap'); continue; }
    const messageId = streakMessageId(row.id, day);
    const body = STREAK_REMINDER.replace('{days}', String(state.done)).slice(0, 79);
    const notify = await notifyBudgetLeft(db, [pass.object_id, pass.class_id], now);
    try {
      const r = await provider.addMessage({ type: 'object', id: pass.object_id }, { id: messageId, header: notificationTitle(pass.shop), body, notify, until: now + DAY });
      await record(db, { tenantId: row.tenant_id, campaignId: null, provider: provider.mode, type: 'object', target: pass.object_id, messageId, notify, ok: r.ok, detail: r.detail, now });
      if (r.ok) rep.sent++;
      else skip('provider_failed');
    } catch {
      skip('provider_error');
    }
  }
  return { settle, reminders: rep };
}
export { markReminded };
