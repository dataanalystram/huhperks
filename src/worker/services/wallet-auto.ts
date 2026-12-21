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
import { sha256Hex } from '../lib/crypto';

export type AutomationMap = Record<string, { enabled: boolean; config: Record<string, unknown> }>;

export async function loadAutomations(db: D1Database, tenantId: string): Promise<AutomationMap> {
  const rows = await db.prepare(`SELECT kind, enabled, config_json FROM automations WHERE tenant_id = ?`).bind(tenantId).all<{ kind: string; enabled: number; config_json: string }>();
  const out: AutomationMap = {};
  for (const k of AUTOMATION_KINDS) out[k] = { enabled: AUTOMATION_DEFAULTS[k].enabled, config: { ...AUTOMATION_DEFAULTS[k].config } };
  for (const r of rows.results) if (out[r.kind]) out[r.kind] = { enabled: !!r.enabled, config: JSON.parse(r.config_json) };
  return out;
}

/**
 * Message ids carry a short hash of the header (the shop name), so a renamed shop's old messages are recognised and
 * replaced (#13). Ids written before this change have no hash and are left alone (welcome) or removed by prefix (rr).
 */
export const welcomeMessageId = (memberId: string, h = '') => `welcome_${memberId}${h ? `_${h}` : ''}`;
/** One id per reward cycle: the number of rewards already redeemed on this card. */
export const rewardMessageId = (memberId: string, cycle: number, h = '') => `rr_${memberId}_${cycle}${h ? `_${h}` : ''}`;
export const headerHash = async (header: string) => (await sha256Hex(`hdr:${header}`)).slice(0, 6);

/**
 * Which of this pass's automatic messages must come off (#13, real Wallet test: after a redeem the pass at 0/4 still
 * said "That's your card full", two copies after two cycles, old shop name kept):
 *  - every reward-ready message once the card is no longer ready, and any but the current cycle's while it is;
 *  - a welcome message sent under another shop name (its id hash differs).
 * Pure, so the rule is unit-tested without a provider.
 */
export function staleAutoMessages(sentIds: string[], a: { memberId: string; wantRR: boolean; currentRR: string | null; currentRRLegacy?: string | null; h: string }): string[] {
  return sentIds.filter((id) => {
    if (id.startsWith(`rr_${a.memberId}_`)) return !a.wantRR || (id !== a.currentRR && id !== a.currentRRLegacy);
    if (id.startsWith(`welcome_${a.memberId}_`)) return id !== welcomeMessageId(a.memberId, a.h);
    return false;
  });
}

/** On the pass now: sent and not withdrawn since (an undone redeem fills the same cycle again: its message comes back). */
async function alreadySent(db: D1Database, targetId: string, messageId: string): Promise<boolean> {
  return Boolean(await db.prepare(`SELECT 1 FROM wallet_messages WHERE target_id = ? AND message_id = ? AND status = 'sent' AND (detail IS NULL OR detail <> 'withdrawn') LIMIT 1`).bind(targetId, messageId).first());
}

/**
 * A short, credential- and PII-free code for a failure (an HTTP status if the text has one, else the error's class
 * name). Never the message itself: provider errors can quote object ids and request bodies.
 */
export function failureCode(e: unknown): string {
  const text = typeof e === 'string' ? e : e instanceof Error ? e.message : '';
  const status = /\b([45]\d\d)\b/.exec(text)?.[1];
  if (status) return `http_${status}`;
  if (/network/i.test(text)) return 'network';
  return e instanceof Error ? (e.name || 'Error').slice(0, 40) : 'unknown';
}

/** One log line per automatic-message failure, so a missing "card full" message is visible in the Worker logs. */
export function logAutoFailure(stage: string, e: unknown): void {
  console.error(JSON.stringify({ evt: 'wallet-auto-error', stage, code: failureCode(e) }));
}

/** Logs the failed parts of a report (the report itself never throws). */
export function logAutoReport(r: AutoReport): void {
  if (r.welcome?.startsWith('failed')) logAutoFailure('welcome', r.welcome);
  if (r.rewardReady?.startsWith('failed')) logAutoFailure('reward_ready', r.rewardReady);
  for (const f of r.removeFailed ?? []) logAutoFailure('withdraw', f);
}

export interface AutoReport { welcome?: string; rewardReady?: string; removed?: string[]; /** provider details of withdrawals that failed (retried on the next sync) */ removeFailed?: string[] }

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
  const objectId = provider.objectId(m.tenantId, m.memberId);
  // What is on the pass now (sent and not withdrawn); a DB read only, no provider call unless something is stale.
  const onPass = (await db
    .prepare(`SELECT DISTINCT message_id FROM wallet_messages WHERE tenant_id = ? AND target_id = ? AND target_type = 'object' AND status = 'sent'
              AND (detail IS NULL OR detail <> 'withdrawn') AND (message_id LIKE 'rr\\_%' ESCAPE '\\' OR message_id LIKE 'welcome\\_%' ESCAPE '\\')`)
    .bind(m.tenantId, objectId)
    .all<{ message_id: string }>()).results.map((r) => r.message_id);
  if (!o.welcome && !wantRR && !onPass.length) return out;
  const header = notificationTitle(program.shopName);
  const h = await headerHash(header);
  // The reward cycle OF THIS SNAPSHOT: redemptions that happened at or before the pushed member version. Counting every
  // redemption (the old query) let a redeem that committed while this push was in flight (80 ms after the card filled,
  // real Wallet retest) give cycle 1's message cycle 2's id, so cycle 2 found it "already sent" and stayed silent.
  const cycle = wantRR
    ? ((await db.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE member_id = ? AND tenant_id = ? AND status = 'redeemed' AND member_version <= ?`)
      .bind(m.memberId, m.tenantId, m.version).first<{ n: number }>())?.n ?? 0)
    : 0;
  const currentRR = wantRR ? rewardMessageId(m.memberId, cycle, h) : null;
  let welcomeReplaced = false;
  let rrReplaced = false;
  for (const id of staleAutoMessages(onPass, { memberId: m.memberId, wantRR, currentRR, currentRRLegacy: wantRR ? rewardMessageId(m.memberId, cycle) : null, h })) {
    const r = await provider.removeMessage({ type: 'object', id: objectId }, id).catch((e: unknown) => ({ ok: false, retryable: true, detail: `error ${failureCode(e)}` }));
    if (!r.ok) { out.removeFailed = [...(out.removeFailed ?? []), r.detail]; continue; } // tried again on the next sync
    await db.prepare(`UPDATE wallet_messages SET detail = 'withdrawn' WHERE tenant_id = ? AND target_id = ? AND message_id = ? AND status = 'sent'`).bind(m.tenantId, objectId, id).run();
    if (id.startsWith('welcome_')) welcomeReplaced = true;
    else if (wantRR && (id === rewardMessageId(m.memberId, cycle) || id.startsWith(`rr_${m.memberId}_${cycle}_`))) rrReplaced = true; // same cycle, renamed shop: no second buzz
    out.removed = [...(out.removed ?? []), id];
  }
  if (!o.welcome && !wantRR && !welcomeReplaced) return out;
  const autos = await loadAutomations(db, m.tenantId);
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
  // a welcome sent before ids carried the header hash counts as sent (never re-added); a renamed shop's is replaced
  const legacyWelcome = onPass.includes(welcomeMessageId(m.memberId));
  if ((o.welcome || welcomeReplaced) && autos.welcome?.enabled && !(legacyWelcome && !welcomeReplaced)) {
    out.welcome = await send(welcomeMessageId(m.memberId, h), String(autos.welcome.config.message ?? ''), false);
  }
  if (wantRR && currentRR && autos.reward_ready?.enabled) {
    // the same cycle sent before ids carried the hash: already on the pass, do not add a second copy
    out.rewardReady = onPass.includes(rewardMessageId(m.memberId, cycle)) ? 'already sent' : await send(currentRR, String(autos.reward_ready.config.message ?? ''), !rrReplaced);
  }
  return out;
}
