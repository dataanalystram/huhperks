/**
 * Customer-facing endpoints. No accounts, no email/phone/payment.
 * The card token travels in the JSON body (never the URL path or query), so it stays out of logs.
 * A card token only ever grants: view my card, save it to a wallet, open the shop's booking link,
 * delete my card, rate my visit (private to the shop), and (v3.2, when the shop allows it) spend MY OWN ready reward
 * with a swipe, which shows a live ticket the staff check. It never grants any staff action (no stamps, no other card).
 */
import { TICKET_POLICY_MS, redemptionReference } from '../../shared/studio';
import { Hono } from 'hono';
import { challengeState } from '../services/challenge';
import { appleModeOf, issueApplePass } from './apple';
import type { AppEnv } from '../http/types';
import { ApiError, notFound } from '../lib/errors';
import { id as newId } from '../lib/crypto';
import { LIMITS, edgeLimit, ipKey, rateLimit } from '../http/ratelimit';
import { requireHuman, turnstileConfigured } from '../http/turnstile';
import { readJson } from '../http/security';
import { cardView, challengeCardView } from '../../shared/rules';
import { expireWithRetry } from '../services/wallet-expire';
import { joinPageFor } from '../../shared/join-welcome';
import { deleteMember, joinProgram, loadProgramSnapshot, memberByToken, type CardRow } from '../services/programs';
import { walletProvider, walletModeOf } from '../wallet';
import { prepareSave } from '../services/wallet-save';
import { getProgramForTenant, getRevision, revisionV2 } from '../services/programs';
import { joinDetails, joinPageSection } from '../../shared/schemas/settings';
import { loadSettings } from './v2';
import { countJoinView, inviteCode, linkReferral, sourceOf } from '../services/referrals';
import { openGift } from '../services/gifts';
import { resolveJoinCode } from '../services/join-links';
import { consentedFirstName, momentFor } from '../services/programs';
import { CUSTOMER_ACTOR, audit, redeemReward } from '../services/ledger';
import { MARKETING_CONSENT_VERSION } from '../../shared/messaging-policy';
import { feedbackInput } from '../../shared/schemas/settings';
import { googleAskDue } from '../../shared/review-policy';
import { processOutbox } from '../services/outbox';
import { grantWelcomeStamp } from '../services/auto-run';
import type { Context } from 'hono';

function kickMember(c: Context<AppEnv>, memberId: string) {
  const provider = walletProvider(c.env);
  if (!provider) return;
  c.executionCtx.waitUntil(processOutbox(c.env.DB, provider, c.env.APP_ORIGIN, { memberId, limit: 3 }).then(() => undefined, () => undefined));
}

const REDEEM_REF_RE = /^cr-[A-Za-z0-9_-]{16,60}$/;
/** How long after a customer's own redeem the live ticket can be shown again (reload, phone locked). */
export const TICKET_MS = TICKET_POLICY_MS;
/**
 * The live ticket after a self-redeem. Reward Studio adds what the metal card shows, all from the redemption row:
 * `reference` (staff check it with GET /api/t/:tid/redemptions/by-ref/:ref), `redeemedAtIso` and `expiresAt`
 * (redeemedAt + TICKET_MS, the existing 15-minute policy). Older clients ignore the new fields.
 */
async function ticketJson(id: string, reward: string, redeemedAt: number, thankYouStamps: number) {
  return { reward, redeemedAt, thankYouStamps, reference: await redemptionReference(id), redeemedAtIso: new Date(redeemedAt).toISOString(), expiresAt: redeemedAt + TICKET_MS };
}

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
  const kind = v?.kind ?? 'stamps';
  const joinPage = joinPageFor(s.join_page, kind, v?.config);
  return { kind, config: v?.config ?? null, design: v?.design ?? null, joinPage, visit: { hours: s.details.hours, address: s.details.address, instagram: s.details.instagram } };
}

/** Notes shown on the web card must have reached this exact recipient and still be current. */
async function cardCampaignNote(db: D1Database, m: CardRow, now: number) {
  return db.prepare(
    `SELECT c.message AS text, d.sent_at AS at, c.kind
     FROM campaign_deliveries d
     JOIN campaigns c ON c.id = d.campaign_id AND c.tenant_id = d.tenant_id
     JOIN members member ON member.id = d.member_id AND member.tenant_id = d.tenant_id AND member.customer_id = d.customer_id
     JOIN customers cu ON cu.id = d.customer_id AND cu.tenant_id = d.tenant_id AND cu.deleted_at IS NULL
     WHERE d.tenant_id = ? AND d.member_id = ? AND d.status = 'sent' AND d.channel = 'wallet'
       AND c.status IN ('sending', 'sent') AND c.withdrawn_at IS NULL
       AND d.sent_at <= ? AND d.sent_at + c.keep_days * 86400000 > ?
       AND (c.kind = 'service' OR cu.marketing_consent_at <= d.sent_at)
       AND (c.offer_json IS NULL OR EXISTS (
         SELECT 1 FROM customer_rewards o
         WHERE o.tenant_id = d.tenant_id AND o.member_id = d.member_id AND o.customer_id = d.customer_id
           AND o.source_type = 'campaign' AND o.source_id = c.id AND o.expires_at > ?
           AND strftime('%s', json_extract(c.offer_json, '$.lastDay') || 'T23:59:59Z') * 1000 > ?
       ))
     ORDER BY d.sent_at DESC, d.id DESC LIMIT 1`,
  ).bind(m.tenant_id, m.id, now, now, now, now).first<{ text: string; at: number; kind: 'service' | 'marketing' }>();
}

/** v3.2 card-page extras: name (with consent), visits, level, the reward moment, the shop's latest note, the live ticket. */
async function cardExtras(db: D1Database, origin: string, m: CardRow, program: { stampsRequired: number; rewardText: string; config?: unknown; kind?: string }) {
  const now = Date.now();
  const [firstName, row, cycle, moment, last, note, rated, mkt] = await Promise.all([
    consentedFirstName(db, m.tenant_id, m.id),
    db.prepare(`SELECT visit_count FROM members WHERE id = ? AND tenant_id = ?`).bind(m.id, m.tenant_id).first<{ visit_count: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM redemptions WHERE member_id = ? AND tenant_id = ? AND status = 'redeemed'`).bind(m.id, m.tenant_id).first<{ n: number }>(),
    momentFor(db, m.tenant_id, m.program_id),
    db.prepare(`SELECT id, reward_text, created_at, bonus_stamps FROM redemptions WHERE member_id = ? AND tenant_id = ? AND status = 'redeemed' AND source = 'customer' AND created_at > ? ORDER BY created_at DESC LIMIT 1`)
      .bind(m.id, m.tenant_id, Date.now() - TICKET_MS).first<{ id: string; reward_text: string; created_at: number; bonus_stamps: number }>(),
    cardCampaignNote(db, m, now),
    db.prepare(`SELECT 1 FROM feedback WHERE member_id = ? AND tenant_id = ? AND created_at > ? LIMIT 1`).bind(m.id, m.tenant_id, now - 12 * 3600_000).first(),
    marketingOf(db, m),
  ]);
  const visits = row?.visit_count ?? 0;
  const vip = (program.config as { earn?: { vip?: { on: boolean; silverAfter: number; silverPerk: string; goldAfter: number; goldPerk: string } } } | null)?.earn?.vip;
  const level = vip?.on ? (visits >= vip.goldAfter ? { name: 'Gold', perk: vip.goldPerk } : visits >= vip.silverAfter ? { name: 'Silver', perk: vip.silverPerk } : null) : null;
  // The explicitly permitted welcome/reward notices still go out via Wallet. Do not copy
  // a mutable automation draft onto the web card as if it were a delivered notice.
  const shopNote = note ? { text: note.text, at: note.at, marketing: note.kind === 'marketing' } : null;
  const offers = mkt === null ? [] : (await db.prepare(
    `SELECT o.title, o.expires_at AS expiresAt FROM customer_rewards o
     JOIN campaigns c ON c.id = o.source_id AND c.tenant_id = o.tenant_id
     WHERE o.tenant_id = ? AND o.member_id = ? AND o.status = 'issued' AND o.source_type = 'campaign'
       AND c.withdrawn_at IS NULL AND (o.expires_at IS NULL OR o.expires_at >= ?) AND o.issued_at >= ?
     ORDER BY o.issued_at DESC LIMIT 10`,
  ).bind(m.tenant_id, m.id, now, mkt).all<{ title: string; expiresAt: number | null }>()).results;
  // v3.2 Bring a friend: the customer's own invite link, only while the shop has it on
  let invite: { url: string; extraStamps: number } | null = null;
  const settings = await loadSettings(db, m.tenant_id);
  if (settings.friends.on) {
    const cid = await db.prepare(`SELECT m.customer_id, p.join_code FROM members m JOIN programs p ON p.id = m.program_id AND p.tenant_id = m.tenant_id WHERE m.id = ? AND m.tenant_id = ?`).bind(m.id, m.tenant_id).first<{ customer_id: string | null; join_code: string }>();
    if (cid?.customer_id) invite = { url: `${origin}/j/${cid.join_code}?ref=${await inviteCode(db, m.tenant_id, cid.customer_id)}`, extraStamps: settings.friends.extraStamps };
  }
  return {
    firstName,
    visits,
    level,
    invite,
    gift: await openGift(db, m.tenant_id, m.id).then((g) => (g ? { text: g.text, atStamp: g.atStamp } : null)),
    offers,
    rewardCycle: cycle?.n ?? 0,
    moment: moment ? { effect: moment.effect, headline: moment.headline, message: moment.message, thankYouStamps: moment.thankYouStamps, selfRedeem: moment.selfRedeem, ...(moment.studio ? { studio: moment.studio } : {}) } : null,
    ticket: last ? await ticketJson(last.id, last.reward_text, last.created_at, last.bonus_stamps) : null,
    shopNote,
    ratedRecently: Boolean(rated),
    // ROADMAP-2 Phase 1: a plain "Review us on Google" link for EVERY card holder past the shop's visit count,
    // whatever they rated (or if they never rated). Never a reward.
    googleReview: googleAskDue(settings.reviews, visits) ? { url: settings.reviews.googleLink } : null,
    // ROADMAP-2 Phase 1: the customer's own offers consent (the card page lets them change it). ISO time, no PII.
    marketing: { on: mkt !== null, at: mkt ? new Date(mkt).toISOString() : null },
  };
}

/** ROADMAP-2 Phase 1: when this card's customer gave the separate marketing consent (null = not given / withdrawn). */
async function marketingOf(db: D1Database, m: CardRow): Promise<number | null> {
  const r = await db
    .prepare(`SELECT cu.marketing_consent_at AS at FROM members m JOIN customers cu ON cu.id = m.customer_id AND cu.tenant_id = m.tenant_id WHERE m.id = ? AND m.tenant_id = ? AND cu.deleted_at IS NULL`)
    .bind(m.id, m.tenant_id)
    .first<{ at: number | null }>();
  return r?.at ?? null;
}

/**
 * ROADMAP-2 Phase 1: give or withdraw the separate marketing consent for this card's customer (tenant-scoped through
 * the card). Giving it stores the time and the wording version; withdrawing clears both. Audited without PII.
 */
async function setMarketing(db: D1Database, m: { id: string; tenant_id: string }, on: boolean, actor: 'customer', now = Date.now()) {
  await db
    .prepare(
      `UPDATE customers SET marketing_consent_at = ?, marketing_consent_version = ?
       WHERE tenant_id = ? AND id = (SELECT customer_id FROM members WHERE id = ? AND tenant_id = ?) AND deleted_at IS NULL`,
    )
    .bind(on ? now : null, on ? MARKETING_CONSENT_VERSION : null, m.tenant_id, m.id, m.tenant_id)
    .run();
  await audit(db, { tenantId: m.tenant_id, actorUserId: null, actorRole: actor, action: on ? 'customer.marketing_consent.given' : 'customer.marketing_consent.withdrawn', subjectType: 'member', subjectId: m.id, detail: on ? { version: MARKETING_CONSENT_VERSION } : {} }, now);
}

async function cardJson(c: { env: AppEnv['Bindings'] }, m: CardRow) {
  const program = await publicProgram(c.env.DB, c.env.APP_ORIGIN, m.tenant_id, m.program_id);
  const ref = await c.env.DB.prepare(`SELECT provider, saved_at FROM wallet_refs WHERE member_id = ? AND tenant_id = ?`).bind(m.id, m.tenant_id).first<{ provider: string; saved_at: number | null }>();
  const provider = walletProvider(c.env);
  // design-2: a Challenge card's days (null for other kinds)
  const challenge = await challengeState(c.env.DB, m.tenant_id, m.id);
  return {
    card: {
      memberCode: m.member_code,
      stamps: m.stamps,
      // B6: a Challenge card's progress is its days ("Day 0 of 30", as on the pass), never stamps / stampsRequired
      view: challenge ? challengeCardView(challenge) : cardView(m.stamps, program!.stampsRequired),
      joinedAt: m.created_at,
      ...(await cardExtras(c.env.DB, c.env.APP_ORIGIN, m, program!)),
      challenge,
      wallet: {
        mode: provider?.mode ?? 'off',
        label: provider?.label ?? 'Wallet not available on this server',
        prepared: Boolean(ref),
        syncPending: Boolean(ref) && m.wallet_synced_version < m.version,
        /** Google issuer still in demo mode: only its test accounts can save (WALLET_ISSUER_PUBLISHED !== 'true'). */
        testMode: provider?.mode === 'google' && c.env.WALLET_ISSUER_PUBLISHED !== 'true',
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
    const code = await resolveJoinCode(c.env.DB, c.req.param('code'));
    if (!code) throw notFound('This join link is not valid.');
    // v5: a closed shop's join link is gone (tenants.deleted_at), like every other route of that shop.
    const row = await c.env.DB.prepare(`SELECT p.id, p.tenant_id, p.status FROM programs p JOIN tenants t ON t.id = p.tenant_id WHERE p.join_code = ? AND t.deleted_at IS NULL`).bind(code).first<{ id: string; tenant_id: string; status: string }>();
    if (!row) throw notFound('This join link is not valid.');
    const program = await publicProgram(c.env.DB, c.env.APP_ORIGIN, row.tenant_id, row.id);
    if (!program) throw notFound('This join link is not valid.');
    // v3.2: count the page view by where it came from (?src=poster|website|story|station, ?ref= = a friend)
    const q = new URL(c.req.url).searchParams;
    c.executionCtx.waitUntil(countJoinView(c.env.DB, row.tenant_id, q.get('ref') ? 'friend' : sourceOf(q.get('src'))).catch(() => undefined));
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
    const code = await resolveJoinCode(c.env.DB, c.req.param('code'));
    if (!code) throw notFound('This join link is not valid.');
    const b = await readJson(c.req.raw);
    await requireHuman(c, b, 'join');
    let submitted = b.details ?? {};
    if (typeof submitted === 'object' && !Array.isArray(submitted) && submitted !== null) {
      const fields = submitted as Record<string, unknown>;
      if ('email' in fields || 'birthdayMonth' in fields || 'birthdayDay' in fields) {
        // A stale join page may still submit prompts the shop has since turned off.
        // Derive visibility from the actual shop behind the link, never from the browser.
        const row = await c.env.DB.prepare(
          `SELECT s.json FROM programs p JOIN tenants t ON t.id = p.tenant_id
           LEFT JOIN tenant_settings s ON s.tenant_id = p.tenant_id AND s.section = 'join_page'
           WHERE p.join_code = ? AND t.deleted_at IS NULL`,
        ).bind(code).first<{ json: string | null }>();
        if (!row) throw notFound('This join link is not valid.');
        const parsed = joinPageSection.safeParse(row.json === null ? {} : JSON.parse(row.json));
        // If a settings row isn't readable as settings, collect neither optional field.
        const askBirthday = parsed.success && parsed.data.askBirthday;
        const askEmail = parsed.success && parsed.data.askEmail;
        submitted = { ...fields, ...(!askBirthday && { birthdayMonth: null, birthdayDay: null }), ...(!askEmail && { email: '' }) };
      }
    }
    const d = joinDetails.safeParse(submitted);
    if (!d.success) throw new ApiError(400, 'VALIDATION_FAILED', 'Some details need fixing', d.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
    const r = await joinProgram(c.env.DB, { joinCode: code, cardToken: typeof b.cardToken === 'string' ? b.cardToken : '' });
    if (r.created && d.data.consent) {
      // Personal details are kept only with the separate consent box ticked.
      await c.env.DB.prepare(
        `UPDATE customers SET first_name = ?, birthday_month = ?, birthday_day = ?, email = ?, consent_at = ? WHERE id = (SELECT customer_id FROM members WHERE id = ? AND tenant_id = ?) AND tenant_id = ?`,
      ).bind(d.data.firstName || null, d.data.birthdayMonth, d.data.birthdayDay, d.data.email || null, Date.now(), r.memberId, r.tenantId, r.tenantId).run();
    }
    if (r.created && d.data.marketing) {
      // ROADMAP-2 Phase 1: the separate, optional "Send me offers" tick. Independent of the details tick: offers reach
      // the Wallet card itself, so no name or email is needed for them.
      await setMarketing(c.env.DB, { id: r.memberId, tenant_id: r.tenantId }, true, 'customer');
    }
    if (r.created) {
      // v3.2: where they came from, and the friend who invited them (Bring a friend)
      const cust = await c.env.DB.prepare(`SELECT customer_id FROM members WHERE id = ? AND tenant_id = ?`).bind(r.memberId, r.tenantId).first<{ customer_id: string | null }>();
      if (cust?.customer_id) {
        await c.env.DB.prepare(`UPDATE customers SET source = ? WHERE id = ? AND tenant_id = ?`).bind(sourceOf(b.src), cust.customer_id, r.tenantId).run();
        if (typeof b.ref === 'string' && b.ref.length <= 12) await linkReferral(c.env.DB, r.tenantId, cust.customer_id, b.ref.toUpperCase());
      }
    }
    if (r.created) {
      // The join page's welcome stamp (Join page settings > Welcome stamp): 1 bonus stamp on a NEW stamp card, through the
      // ledger (source 'welcome', ref per card, so a retry adds nothing; not a visit, so no cooldown), then the Wallet sync.
      const v = await publicV2(c.env.DB, r.tenantId);
      if (v.joinPage.welcomeStamp && (await grantWelcomeStamp(c.env.DB, { tenantId: r.tenantId, memberId: r.memberId }))) kickMember(c, r.memberId);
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
  /**
   * v5 Apple Wallet (OFF unless APPLE_WALLET_ENABLED): issue this card's .pkpass. Simulated (unsigned by Apple) until
   * the Pass Type ID certificate exists; the response says so in x-huhperks-apple-mode. Re-issuing rotates the token.
   */
  .post('/card/apple', rateLimit(LIMITS.join), async (c) => {
    if (appleModeOf(c.env) === 'off') throw new ApiError(404, 'NOT_FOUND', 'Not found');
    const m = await needCard(c.env.DB, await readJson(c.req.raw));
    const b = await issueApplePass(c.env, m.tenant_id, m.id);
    if (!b) throw new ApiError(404, 'NOT_FOUND', 'Card not found');
    return new Response(b.bytes as BufferSource, { headers: { 'content-type': 'application/vnd.apple.pkpass', 'content-disposition': 'attachment; filename="card.pkpass"', 'cache-control': 'no-store', 'x-huhperks-apple-mode': appleModeOf(c.env) } });
  })
  /**
   * v3.2: the customer spends their OWN ready reward with a swipe on the card page (shop setting moment.selfRedeem,
   * OFF by default since ROADMAP-2 Phase 1; cards made before keep their setting). Same ledger as the counter (stamps guard, thank-you stamps, outbox, audit as 'customer');
   * idempotent by the client's ref, so a retried swipe never spends two rewards. The page then shows the live ticket.
   */
  .post('/card/redeem', edgeLimit('RL_JOIN', ipKey), rateLimit(LIMITS.join), async (c) => {
    const b = await readJson(c.req.raw);
    const m = await needCard(c.env.DB, b);
    const ref = typeof b.ref === 'string' && REDEEM_REF_RE.test(b.ref) ? b.ref : null;
    if (!ref) throw new ApiError(400, 'VALIDATION_FAILED', 'Missing redeem reference');
    const status = await c.env.DB.prepare(`SELECT status FROM programs WHERE id = ?`).bind(m.program_id).first<{ status: string }>();
    if (status?.status !== 'test' && status?.status !== 'live') throw new ApiError(409, 'PROGRAM_NOT_ACCEPTING', 'This shop has paused its card.');
    const moment = await momentFor(c.env.DB, m.tenant_id, m.program_id);
    if (!moment || !moment.selfRedeem) throw new ApiError(403, 'COUNTER_ONLY', 'Show this card at the counter and the staff will give you your reward.');
    const loc = await c.env.DB.prepare(`SELECT id FROM locations WHERE tenant_id = ? AND archived_at IS NULL ORDER BY position, created_at LIMIT 1`).bind(m.tenant_id).first<{ id: string }>();
    if (!loc) throw new ApiError(409, 'COUNTER_ONLY', 'Show this card at the counter and the staff will give you your reward.');
    const r = await redeemReward(c.env.DB, { tenantId: m.tenant_id, locationId: loc.id, memberId: m.id, redemptionRef: ref, staffUserId: CUSTOMER_ACTOR, actorRole: 'customer', bonusStamps: moment.thankYouStamps });
    kickMember(c, m.id);
    const fresh = (await memberByToken(c.env.DB, b.cardToken as string))!;
    return c.json({ ticket: await ticketJson(r.redemption.id, r.redemption.reward_text, r.redemption.created_at, r.redemption.bonus_stamps ?? 0), duplicate: r.duplicate, ...(await cardJson(c, fresh)) }, r.duplicate ? 200 : 201);
  })
  /** v3.2: "How was your visit?" — private to the shop (Reviews page), at most one rating per card per 12 hours. */
  .post('/card/feedback', rateLimit(LIMITS.join), async (c) => {
    const b = await readJson(c.req.raw);
    const m = await needCard(c.env.DB, b);
    const f = feedbackInput.safeParse({ rating: b.rating, comment: typeof b.comment === 'string' ? b.comment : '' });
    if (!f.success) throw new ApiError(400, 'VALIDATION_FAILED', 'Pick 1 to 5 stars');
    const recent = await c.env.DB.prepare(`SELECT 1 FROM feedback WHERE member_id = ? AND tenant_id = ? AND created_at > ? LIMIT 1`).bind(m.id, m.tenant_id, Date.now() - 12 * 3600_000).first();
    if (recent) throw new ApiError(409, 'ALREADY_RATED', 'Thanks, you already rated this visit.');
    const [cu, settings, asked] = await Promise.all([
      c.env.DB.prepare(`SELECT customer_id, visit_count FROM members WHERE id = ? AND tenant_id = ?`).bind(m.id, m.tenant_id).first<{ customer_id: string | null; visit_count: number }>(),
      loadSettings(c.env.DB, m.tenant_id),
      c.env.DB.prepare(`SELECT 1 FROM feedback WHERE member_id = ? AND tenant_id = ? AND google_prompted_at IS NOT NULL LIMIT 1`).bind(m.id, m.tenant_id).first(),
    ]);
    // ROADMAP-2 Phase 1: NOT gated on the rating (Google forbids asking only happy customers). Every regular with at
    // least afterVisits visits is asked once, after the private rating, whatever the stars. The rating itself stays
    // private to the shop and is never passed to Google. Nothing is ever given for a review (no reward path exists).
    const rv = settings.reviews;
    const askGoogle = googleAskDue(rv, cu?.visit_count ?? 0) && !asked;
    const now = Date.now();
    await c.env.DB.prepare(`INSERT INTO feedback (id, tenant_id, customer_id, member_id, rating, comment, source, google_prompted_at, created_at) VALUES (?, ?, ?, ?, ?, ?, 'card', ?, ?)`)
      .bind(newId('fbk'), m.tenant_id, cu?.customer_id ?? null, m.id, f.data.rating, f.data.comment || null, askGoogle ? now : null, now).run();
    return c.json({ ok: true, ...(askGoogle ? { google: { url: rv.googleLink } } : {}) }, 201);
  })
  /**
   * ROADMAP-2 Phase 1: the customer turns offers and messages on or off from their own card page (withdrawing is as
   * easy as giving). Only their own card's customer, found through the card token; nothing else changes.
   */
  .post('/card/marketing', rateLimit(LIMITS.join), async (c) => {
    const b = await readJson(c.req.raw);
    const m = await needCard(c.env.DB, b);
    if (typeof b.on !== 'boolean') throw new ApiError(400, 'VALIDATION_FAILED', 'Say whether offers are on or off', [{ field: 'on', message: 'Must be true or false' }]);
    await setMarketing(c.env.DB, m, b.on, 'customer');
    const at = await marketingOf(c.env.DB, m);
    return c.json({ marketing: { on: at !== null, at: at ? new Date(at).toISOString() : null } });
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
    // B2: bounded retry with backoff now; a durable pending row (written with the delete) is retried by the cron.
    if (provider) c.executionCtx.waitUntil(expireWithRetry(c.env.DB, provider, { memberId: m.id, tenantId: m.tenant_id }).then(() => undefined));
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
