/**
 * The owner's customer page: what one card was sent, and its stamp/visit history, newest first, a page at a time.
 *
 * Messages come from two tables, merged by time:
 *  - campaign_deliveries + campaigns: Messages-tab sends (any audience, "everyone" included) and service notices,
 *    one row per pass reached, with its queue status (queued / sent / failed / skipped);
 *  - wallet_messages with no campaign: the automatic per-pass messages (welcome, birthday, slipping away, win back,
 *    review ask), reward-ready alerts and Challenge streak reminders (sent / failed).
 * Campaign sends also write a wallet_messages row; those are skipped here (campaign_id IS NOT NULL) so nothing is
 * listed twice.
 *
 * Paging is keyset on (time, id), newest first. Every read is tenant-scoped and is ONE bounded index range
 * (migration 0015: idx_deliveries_member_page, idx_wallet_messages_pass_page, idx_ledger_member_page) of at most
 * limit + 1 rows per source, so no page scans a member's whole history (free-plan D1 rows-read budget).
 */
import { ApiError, notFound } from '../lib/errors';

export const HISTORY_MAX = 50;
export const HISTORY_DEFAULT = 20;

/** Parse ?limit (1..50, default 20). */
export function pageLimit(raw: string | undefined): number {
  if (raw === undefined || raw === '') return HISTORY_DEFAULT;
  if (!/^\d{1,3}$/.test(raw)) throw new ApiError(400, 'VALIDATION_FAILED', `limit must be a whole number from 1 to ${HISTORY_MAX}`);
  const n = Number(raw);
  if (n < 1 || n > HISTORY_MAX) throw new ApiError(400, 'VALIDATION_FAILED', `limit must be a whole number from 1 to ${HISTORY_MAX}`);
  return n;
}

/** Cursor = "<ms>.<row id>" of the last row on the previous page (opaque to the client). */
export interface Cursor { at: number; id: string }
const CURSOR = /^(\d{1,15})\.([A-Za-z0-9_-]{1,80})$/;
export function parseCursor(raw: string | undefined): Cursor | null {
  if (raw === undefined || raw === '') return null;
  const m = CURSOR.exec(raw);
  if (!m) throw new ApiError(400, 'VALIDATION_FAILED', 'cursor is not valid');
  return { at: Number(m[1]), id: m[2]! };
}
const cursorOf = (r: { at: number; id: string }) => `${r.at}.${r.id}`;
/** Newest first, ties by id (descending): the same order every query below pages in. */
const newer = (a: { at: number; id: string }, b: { at: number; id: string }) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
// Huge sentinel for "no cursor": every real row sorts before it.
const START: Cursor = { at: 999_999_999_999_999, id: '~' };

/** The card (member) in this shop, or 404. Also its Wallet object, which per-pass messages are filed under. */
async function memberIn(db: D1Database, tenantId: string, memberId: string) {
  const m = await db
    .prepare(`SELECT m.id, w.object_id FROM members m LEFT JOIN wallet_refs w ON w.member_id = m.id AND w.tenant_id = m.tenant_id WHERE m.id = ? AND m.tenant_id = ? AND m.status = 'active'`)
    .bind(memberId, tenantId)
    .first<{ id: string; object_id: string | null }>();
  if (!m) throw notFound('Customer not found');
  return m;
}

export type MessageType = 'message' | 'everyone' | 'notice' | 'welcome' | 'birthday' | 'slipping_away' | 'win_back' | 'review_request' | 'reward_alert' | 'streak_reminder' | 'automatic';
export interface MessageRow {
  id: string;
  /** when it was queued (campaigns) or sent (per-pass messages), ms */
  at: number;
  /** the same instant as an ISO 8601 UTC string */
  atIso: string;
  sentAt: string | null;
  channel: 'wallet';
  type: MessageType;
  /** the message text; null for an automatic message sent before its text was recorded (migration 0015) */
  text: string | null;
  status: 'queued' | 'sent' | 'failed' | 'skipped' | 'withdrawn';
  /** a Wallet alert (notification) went with it */
  alert: boolean;
  /** why it was skipped or failed, in the shop's words */
  reason: string | null;
}

/** Automatic message ids are stable per kind (wallet-auto.ts, auto-run.ts, challenge-jobs.ts). */
export function typeOfMessageId(id: string): MessageType {
  if (id.startsWith('welcome_')) return 'welcome';
  if (id.startsWith('rr_')) return 'reward_alert';
  if (id.startsWith('bday_')) return 'birthday';
  if (id.startsWith('slip_')) return 'slipping_away';
  if (id.startsWith('winb_')) return 'win_back';
  if (id.startsWith('rev_')) return 'review_request';
  if (id.startsWith('chal_')) return 'streak_reminder';
  return 'automatic';
}
const REASON: Record<string, string> = { 'no consent': 'No consent to messages', 'no saved pass': 'Card not saved to a Wallet' };
const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

export async function memberMessages(db: D1Database, tenantId: string, memberId: string, o: { limit: number; cursor: Cursor | null }) {
  const m = await memberIn(db, tenantId, memberId);
  const c = o.cursor ?? START;
  const take = o.limit + 1;
  const camp = await db
    .prepare(
      `SELECT d.id, d.queued_at AS at, d.sent_at, d.status, d.error, c.message, c.audience, c.kind, c.withdrawn_at
       FROM campaign_deliveries d JOIN campaigns c ON c.id = d.campaign_id AND c.tenant_id = d.tenant_id
       WHERE d.tenant_id = ? AND d.member_id = ? AND d.campaign_id IS NOT NULL AND (d.queued_at, d.id) < (?, ?)
       ORDER BY d.queued_at DESC, d.id DESC LIMIT ?`,
    )
    .bind(tenantId, memberId, c.at, c.id, take)
    .all<{ id: string; at: number; sent_at: number | null; status: MessageRow['status']; error: string | null; message: string; audience: string; kind: string; withdrawn_at: number | null }>();
  const auto = m.object_id
    ? await db
        .prepare(
          `SELECT id, created_at AS at, message_id, notify, status, body FROM wallet_messages
           WHERE tenant_id = ? AND target_id = ? AND target_type = 'object' AND campaign_id IS NULL AND (created_at, id) < (?, ?)
           ORDER BY created_at DESC, id DESC LIMIT ?`,
        )
        .bind(tenantId, m.object_id, c.at, c.id, take)
        .all<{ id: string; at: number; message_id: string; notify: number; status: 'sent' | 'failed'; body: string | null }>()
    : { results: [] as { id: string; at: number; message_id: string; notify: number; status: 'sent' | 'failed'; body: string | null }[] };
  const rows: MessageRow[] = [
    ...camp.results.map((r): MessageRow => ({
      id: r.id, at: r.at, atIso: iso(r.at)!, sentAt: iso(r.sent_at), channel: 'wallet',
      type: r.kind === 'service' ? 'notice' : r.audience === 'everyone' ? 'everyone' : 'message',
      text: r.message, status: r.withdrawn_at != null && r.status === 'sent' ? 'withdrawn' : r.status, alert: false,
      reason: r.status === 'skipped' || r.status === 'failed' ? (r.error ? REASON[r.error] ?? 'Wallet did not accept it' : null) : null,
    })),
    ...auto.results.map((r): MessageRow => ({
      id: r.id, at: r.at, atIso: iso(r.at)!, sentAt: r.status === 'sent' ? iso(r.at) : null, channel: 'wallet',
      type: typeOfMessageId(r.message_id), text: r.body, status: r.status, alert: r.notify === 1,
      reason: r.status === 'failed' ? 'Wallet did not accept it' : null,
    })),
  ].sort(newer);
  const page = rows.slice(0, o.limit);
  return { messages: page, nextCursor: rows.length > o.limit ? cursorOf(page[page.length - 1]!) : null, limit: o.limit };
}

export interface ActivityRow { id: string; kind: string; quantity: number; at: number; atIso: string; by: string | null; sourceId: string | null; meta: Record<string, unknown> }

/** The card's ledger (stamps, visits, rewards, reversals, bonuses), newest first. */
export type ActivityFilter = 'all' | 'visits' | 'rewards';

export async function memberActivity(db: D1Database, tenantId: string, memberId: string, o: { limit: number; cursor: Cursor | null; filter?: ActivityFilter }) {
  await memberIn(db, tenantId, memberId);
  const c = o.cursor ?? START;
  const kind = o.filter === 'visits' ? " AND le.kind IN ('stamp', 'stamp_reversal')"
    : o.filter === 'rewards' ? " AND le.kind IN ('redeem', 'redeem_reversal', 'prize')" : '';
  // nosemgrep: huhperks-sql-template-interpolation -- reviewed: kind is a constant SQL fragment; tenant, member and cursor are bound.
  const r = await db
    .prepare(
      `SELECT le.id, le.kind, le.quantity, le.meta_json, le.source_id, le.created_at AS at, u.display_name AS actor
       FROM ledger_events le LEFT JOIN users u ON u.id = le.actor_user_id
       WHERE le.tenant_id = ? AND le.member_id = ? AND (le.created_at, le.id) < (?, ?)${kind}
       ORDER BY le.created_at DESC, le.id DESC LIMIT ?`,
    )
    .bind(tenantId, memberId, c.at, c.id, o.limit + 1)
    .all<{ id: string; kind: string; quantity: number; meta_json: string; source_id: string | null; at: number; actor: string | null }>();
  const rows = r.results.map((e): ActivityRow => {
    let meta: Record<string, unknown> = {};
    try { meta = JSON.parse(e.meta_json) as Record<string, unknown>; } catch { /* keep {} */ }
    return { id: e.id, kind: e.kind, quantity: e.quantity, at: e.at, atIso: iso(e.at)!, by: e.actor, sourceId: e.source_id, meta };
  });
  const page = rows.slice(0, o.limit);
  return { activity: page, nextCursor: rows.length > o.limit ? cursorOf(page[page.length - 1]!) : null, limit: o.limit };
}
