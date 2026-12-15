/**
 * Automatic Wallet messages tied to a pass's own state (not the Messages tab):
 *  - welcome:      once per card, added when the customer first saves the pass (plain TEXT, no buzz: they are
 *                  looking at the pass already). Only when the shop's "welcome" automation is on.
 *  - reward_ready: once per full card (one per reward cycle), when a stamp fills the card. TEXT_AND_NOTIFY outside
 *                  the shop's quiet hours and within Google's 3 notifications per pass per 24 h; otherwise plain TEXT,
 *                  so the message is still on the pass. Only when the shop's "reward_ready" automation is on.
 * Both are de-duplicated by a stable message id (recorded in wallet_messages), so retries, re-saves and re-syncs
 * never send them twice. A failure here never fails the stamp sync; it is recorded and retried on the next sync.
 * Headers are the shop name (< 29), bodies the owner's text (< 80, enforced by automationConfig).
 */
import { AUTOMATION_DEFAULTS, AUTOMATION_KINDS, parseSection } from '../../shared/schemas/settings';
import { notificationTitle } from '../../shared/wallet-rules';
import type { MemberSnapshot, ProgramSnapshot, WalletProvider } from '../wallet/provider';
import { inQuietHours, notifyBudgetLeft, record } from './wallet-messages';
import { shopZone } from '../routes/v2';

export type AutomationMap = Record<string, { enabled: boolean; config: Record<string, unknown> }>;

export async function loadAutomations(db: D1Database, tenantId: string): Promise<AutomationMap> {
  const rows = await db.prepare(`SELECT kind, enabled, config_json FROM automations WHERE tenant_id = ?`).bind(tenantId).all<{ kind: string; enabled: number; config_json: string }>();
  const out: AutomationMap = {};
  for (const k of AUTOMATION_KINDS) out[k] = { enabled: AUTOMATION_DEFAULTS[k].enabled, config: { ...AUTOMATION_DEFAULTS[k].config } };
  for (const r of rows.results) if (out[r.kind]) out[r.kind] = { enabled: !!r.enabled, config: JSON.parse(r.config_json) };
  return out;
}

export const welcomeMessageId = (memberId: string) => `welcome_${memberId}`;
/** One id per reward cycle: the number of rewards already redeemed on this card. */
export const rewardMessageId = (memberId: string, cycle: number) => `rr_${memberId}_${cycle}`;

async function alreadySent(db: D1Database, targetId: string, messageId: string): Promise<boolean> {
  return Boolean(await db.prepare(`SELECT 1 FROM wallet_messages WHERE target_id = ? AND message_id = ? AND status = 'sent' LIMIT 1`).bind(targetId, messageId).first());
}

export interface AutoReport { welcome?: string; rewardReady?: string }

export async function sendAutoMessages(
  db: D1Database,
  provider: WalletProvider,
  program: ProgramSnapshot,
  m: MemberSnapshot,
  o: { welcome?: boolean; now?: number } = {},
): Promise<AutoReport> {
  const now = o.now ?? Date.now();
  const out: AutoReport = {};
  const wantRR = m.view.rewardsReady > 0;
  if (!o.welcome && !wantRR) return out;
  const autos = await loadAutomations(db, m.tenantId);
  const objectId = provider.objectId(m.tenantId, m.memberId);
  const header = notificationTitle(program.shopName);
  const send = async (messageId: string, body: string, wantNotify: boolean) => {
    if (await alreadySent(db, objectId, messageId)) return 'already sent';
    let notify = false;
    if (wantNotify) {
      const row = await db.prepare(`SELECT json FROM tenant_settings WHERE tenant_id = ? AND section = 'messaging'`).bind(m.tenantId).first<{ json: string }>();
      const messaging = parseSection('messaging', row ? JSON.parse(row.json) : {});
      const quiet = messaging.ok ? inQuietHours(messaging.value, now, await shopZone(db, m.tenantId)) : false;
      notify = !quiet && (await notifyBudgetLeft(db, [objectId, provider.classId(m.tenantId, program.programId)], now));
    }
    try {
      const r = await provider.addMessage({ type: 'object', id: objectId }, { id: messageId, header, body, notify });
      await record(db, { tenantId: m.tenantId, campaignId: null, provider: provider.mode, type: 'object', target: objectId, messageId, notify, ok: r.ok, detail: r.detail, now, body });
      return r.ok ? (notify && !/without notification/.test(r.detail) ? 'sent with notification' : 'sent') : `failed: ${r.detail}`;
    } catch (e) {
      return `failed: ${e instanceof Error ? e.message.slice(0, 120) : 'error'}`;
    }
  };
  if (o.welcome && autos.welcome?.enabled) {
    out.welcome = await send(welcomeMessageId(m.memberId), String(autos.welcome.config.message ?? ''), false);
  }
  if (wantRR && autos.reward_ready?.enabled) {
    const cycle = (await db.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE member_id = ? AND tenant_id = ? AND status = 'redeemed'`).bind(m.memberId, m.tenantId).first<{ n: number }>())?.n ?? 0;
    out.rewardReady = await send(rewardMessageId(m.memberId, cycle), String(autos.reward_ready.config.message ?? ''), true);
  }
  return out;
}
