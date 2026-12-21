/**
 * Route contracts (v5): one request schema and one response schema (zod 4) for EVERY /api route.
 * tests/integration/contracts.test.ts fails when a registered route has no contract, and validates live responses of
 * the strict ones. openapi.ts renders these schemas into requestBody / responses (z.toJSONSchema), so OpenAPI and the
 * validation are the same source.
 *
 * `strict: true`  = the full shape is pinned (v5 routes and the core counter/auth routes).
 * `strict: false` = legacy v1-v4 route: the request schema is what the handler validates today (zod or field checks),
 *                   the response is pinned only as "a JSON object". Tightening these is tracked in OPEN-ISSUES (Z1).
 */
import { z } from 'zod';
import { campaignDraft, automationConfig, joinPageSave, detailsSection, joinPageSection } from '../shared/schemas/settings';
import { MAX_BILL_CENTS } from '../shared/stamp-earning';
import { counterSection, webhookCreate, eventsResponse, webhookEndpoint, mediaMeta, eventsQuery } from '../shared/schemas/v5';

export const errorEnvelope = z.object({
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean(), fields: z.array(z.object({ field: z.string(), message: z.string() })).optional() }),
});

const none = z.undefined().describe('no body');
const raw = z.custom<Uint8Array>().describe('raw bytes (image upload)');
const obj = z.looseObject({});
const cardToken = z.object({ cardToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).loose();
const ok = z.object({ ok: z.literal(true) }).loose();
const user = z.object({ id: z.string(), email: z.string(), displayName: z.string() });
const shopRef = z.object({ tenantId: z.string(), role: z.string(), locationId: z.string().nullable(), name: z.string() });
const memberJson = z.object({ id: z.string(), stamps: z.number().int() }).loose();
/** design-2: a Challenge card's state (src/worker/services/challenge.ts stateOf). */
const challengeJson = z.object({
  status: z.enum(['none', 'active', 'pending', 'ready', 'broken', 'redeemed', 'closed']), day: z.number().int(), done: z.number().int(), days: z.number().int(), toGo: z.number().int(),
  todayDone: z.boolean(), countsAt: z.number().nullable(), countsAtText: z.string().nullable(), restLeft: z.number().int(), endsTonight: z.boolean(), lastDay: z.string().nullable(),
  layout: z.string(), reward: z.string(), closedWeekdays: z.array(z.number().int()), startWeekday: z.number().int().nullable(),
}).loose();

export interface Contract { request: z.ZodType; response: z.ZodType; strict: boolean }
const legacy = (request: z.ZodType = obj): Contract => ({ request, response: obj, strict: false });
const strict = (request: z.ZodType, response: z.ZodType): Contract => ({ request, response, strict: true });

export const CONTRACTS: Record<string, Contract> = {
  'GET /api/config': strict(none, z.object({ env: z.string(), walletMode: z.string(), walletLabel: z.string(), appleWallet: z.string(), signupEnabled: z.boolean(), turnstileSiteKey: z.string().nullable(), auth: obj })),
  'POST /api/auth/signup': strict(z.object({ email: z.string(), password: z.string(), displayName: z.string().optional(), turnstileToken: z.string().optional() }).loose(), z.object({ user, shops: z.array(shopRef) })),
  'POST /api/auth/login': strict(z.object({ email: z.string(), password: z.string(), turnstileToken: z.string().optional() }).loose(), z.object({ user, shops: z.array(shopRef) })),
  'POST /api/auth/logout': strict(obj, ok),
  'GET /api/auth/me': strict(none, z.object({ user: user.nullable(), shops: z.array(shopRef) })),
  'GET /api/auth/invite/{token}': legacy(none),
  'POST /api/auth/invite/{token}/accept': legacy(),
  'POST /api/auth/invite/describe': strict(z.object({ token: z.string() }), z.object({ shopName: z.string(), role: z.string(), expiresAt: z.number() })),
  'POST /api/auth/invite/accept': strict(z.object({ token: z.string(), email: z.string().optional(), password: z.string().optional(), displayName: z.string().optional() }), z.object({ ok: z.literal(true), tenantId: z.string(), shops: z.array(shopRef) })),
  'POST /api/auth/password': strict(z.object({ current: z.string(), next: z.string() }), ok),
  'POST /api/auth/recovery-codes': strict(z.object({ current: z.string() }), z.object({ codes: z.array(z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/)).length(8) })),
  'POST /api/auth/reset': strict(z.object({ email: z.string(), code: z.string(), password: z.string(), turnstileToken: z.string().optional() }), z.object({ ok: z.literal(true), codesLeft: z.number().int() })),
  'POST /api/auth/account/delete': strict(z.object({ current: z.string() }), z.object({ deleted: z.literal(true) })),
  'GET /api/public/join/{code}': legacy(none),
  'POST /api/public/join/{code}': legacy(cardToken),
  'POST /api/public/card': legacy(cardToken),
  'POST /api/public/card/save': strict(cardToken, z.object({ saveUrl: z.string(), mode: z.string(), label: z.string() })),
  'POST /api/public/card/apple': strict(cardToken, raw),
  'POST /api/public/card/redeem': legacy(cardToken),
  'POST /api/public/card/feedback': legacy(cardToken),
  'POST /api/public/card/booking': legacy(cardToken),
  'POST /api/public/card/marketing': strict(cardToken.extend({ on: z.boolean() }), z.object({ marketing: z.object({ on: z.boolean(), at: z.string().nullable() }) })),
  'POST /api/public/card/delete': legacy(cardToken),
  'GET /api/public/mock-wallet/{objectId}': legacy(none),
  'POST /api/public/station/stamp': legacy(),
  'GET /api/station/code': legacy(none),
  'POST /api/shops': legacy(),
  'GET /api/t/{tid}/program': legacy(none),
  'PUT /api/t/{tid}/program': legacy(z.looseObject({ counter: counterSection.optional() })),
  'GET /api/t/{tid}/programs/vip-counts': strict(none, z.object({ revisionId: z.string().nullable(), enabled: z.boolean(), silver: z.number().int().nonnegative(), gold: z.number().int().nonnegative() })),
  'POST /api/t/{tid}/program/logo': legacy(raw),
  // card-section (19 Dec 2026): stamp-count preflight (query ?stamps=4..12) and the shop's own name
  'GET /api/t/{tid}/program/impact': strict(none, z.object({ impact: z.union([
    z.object({ applies: z.literal(false), kind: z.string() }),
    z.object({ applies: z.literal(true), kind: z.enum(['stamps', 'spin']), currentStamps: z.number().int(), proposedStamps: z.number().int(), members: z.number().int(), readyNow: z.number().int(), becomeReady: z.number().int(), aboveNew: z.number().int(), rule: z.literal('keep'), message: z.string() }),
  ]) })),
  'PUT /api/t/{tid}/shop/name': strict(z.object({ name: z.string().min(2).max(40) }), z.object({ shop: z.object({ id: z.string(), name: z.string() }) })),
  'POST /api/t/{tid}/program/status': strict(z.object({ status: z.enum(['test', 'live', 'paused']) }), z.object({ program: z.object({ status: z.string(), joinCode: z.string().nullable() }).loose() })),
  'GET /api/t/{tid}/locations': strict(none, z.object({ locations: z.array(z.object({ id: z.string(), name: z.string() }).loose()) })),
  'POST /api/t/{tid}/locations': strict(z.object({ name: z.string(), address: z.string().nullable().optional() }).loose(), z.object({ id: z.string(), name: z.string(), address: z.string().nullable() })),
  'GET /api/t/{tid}/staff': strict(none, z.object({ staff: z.array(obj), invites: z.array(obj) })),
  'POST /api/t/{tid}/invites': strict(z.object({ label: z.string(), role: z.enum(['staff', 'manager']).optional() }).loose(), z.object({ id: z.string(), inviteUrl: z.string().regex(/\/invite#[A-Za-z0-9_-]+$/), expiresAt: z.number() })),
  'POST /api/t/{tid}/invites/{id}/revoke': strict(obj, ok),
  'POST /api/t/{tid}/staff/{userId}/revoke': strict(obj, ok),
  'POST /api/t/{tid}/lookup': strict(z.object({ code: z.string() }).loose(), z.object({ member: memberJson.extend({ memberCode: z.string(), visitCount: z.number().int() }) })),
  'PUT /api/t/{tid}/join-page': strict(joinPageSave, z.object({ join_page: joinPageSection, details: detailsSection })),
  'PUT /api/t/{tid}/join-link': strict(z.object({ slug: z.string() }), z.object({ joinUrl: z.string(), slug: z.string() })),
  'GET /api/t/{tid}/members/{id}/offers': strict(none, z.object({ offers: z.array(obj) })),
  'POST /api/t/{tid}/members/{id}/offers/{oid}/use': strict(obj, ok),
  'GET /api/t/{tid}/members/{id}/gift': strict(none, z.object({ gift: z.unknown() })),
  'POST /api/t/{tid}/members/{id}/gift/use': strict(z.object({ giftId: z.string() }), ok),
  'POST /api/t/{tid}/members/{id}/checkin': strict(obj, z.object({ outcome: z.enum(['started', 'counted', 'pending', 'already', 'closed', 'ready']), restarted: z.boolean(), challenge: challengeJson })),
  'POST /api/t/{tid}/members/{id}/claim': strict(obj, z.object({ challenge: challengeJson })),
  'POST /api/t/{tid}/visits': strict(
    z.object({ memberId: z.string(), checkoutRef: z.string(), locationId: z.string().optional(), quantity: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(), spendCents: z.number().int().min(0).max(MAX_BILL_CENTS).optional().describe('Required for per-amount earning; the server computes the award'), stampAgain: z.boolean().optional(), timing: obj.optional() }).loose(),
    z.object({ visit: z.object({ id: z.string(), status: z.string(), createdAt: z.number(), checkoutRef: z.string(), quantity: z.number().int(), doubled: z.boolean() }), duplicate: z.boolean(), member: memberJson, friendBonus: z.boolean(), gift: z.unknown(), giftEarnedNow: z.boolean() }),
  ),
  'POST /api/t/{tid}/visits/{id}/reverse': strict(z.object({ reason: z.string() }), z.object({ visit: z.object({ id: z.string(), status: z.literal('reversed') }), member: memberJson })),
  'POST /api/t/{tid}/redemptions': strict(z.object({ memberId: z.string(), redemptionRef: z.string() }).loose(), z.object({ redemption: z.object({ id: z.string(), rewardText: z.string(), stampsUsed: z.number().int(), bonusStamps: z.number().int(), createdAt: z.number() }), duplicate: z.boolean(), member: memberJson })),
  'POST /api/t/{tid}/redemptions/{id}/reverse': strict(z.object({ reason: z.string() }), z.object({ redemption: z.object({ id: z.string(), status: z.literal('reversed') }), member: memberJson })),
  'GET /api/t/{tid}/redemptions/by-ref/{ref}': strict(none, z.object({ redemption: z.object({ reference: z.string(), reward: z.string(), status: z.enum(['redeemed', 'reversed']), source: z.enum(['customer', 'staff']), redeemedAtIso: z.string(), expiresAt: z.number(), live: z.boolean(), cardTail: z.string() }) })),
  'GET /api/t/{tid}/activity': strict(none, z.object({ visits: z.array(obj), redemptions: z.array(obj) })),
  'GET /api/t/{tid}/dashboard': legacy(none),
  'GET /api/t/{tid}/audit': strict(none, z.object({ events: z.array(obj) })),
  'GET /api/t/{tid}/export': legacy(none),
  'POST /api/t/{tid}/members/{id}/delete': strict(obj, z.object({ deleted: z.literal(true) })),
  'POST /api/t/{tid}/wallet/retry': strict(obj, z.object({ requeued: z.number().int() })),
  'GET /api/t/{tid}/settings': legacy(none),
  'PUT /api/t/{tid}/settings/{section}': legacy(z.object({ value: z.unknown() })),
  'PUT /api/t/{tid}/automations/{kind}': strict(z.object({ enabled: z.boolean(), config: automationConfig }), z.object({ kind: z.string(), enabled: z.boolean(), config: automationConfig })),
  'GET /api/t/{tid}/today': legacy(none),
  'GET /api/t/{tid}/members': legacy(none),
  'GET /api/t/{tid}/members/{id}': legacy(none),
  'GET /api/t/{tid}/members/{id}/messages': strict(none, z.object({ limit: z.number().int().min(1).max(50), nextCursor: z.string().nullable(), messages: z.array(z.object({
    id: z.string(), at: z.number(), atIso: z.string(), sentAt: z.string().nullable(), channel: z.literal('wallet'),
    type: z.enum(['message', 'everyone', 'notice', 'welcome', 'birthday', 'slipping_away', 'win_back', 'review_request', 'reward_alert', 'streak_reminder', 'automatic']),
    text: z.string().nullable(), status: z.enum(['queued', 'sent', 'failed', 'skipped', 'withdrawn']), alert: z.boolean(), reason: z.string().nullable(),
  })) })),
  'GET /api/t/{tid}/members/{id}/activity': strict(none, z.object({ limit: z.number().int().min(1).max(50), nextCursor: z.string().nullable(), activity: z.array(z.object({
    id: z.string(), kind: z.string(), quantity: z.number().int(), at: z.number(), atIso: z.string(), by: z.string().nullable(), sourceId: z.string().nullable(), meta: obj,
  })) })),
  'GET /api/t/{tid}/numbers': legacy(none),
  'GET /api/t/{tid}/campaigns': legacy(none),
  'POST /api/t/{tid}/campaigns': legacy(campaignDraft.extend({ send: z.boolean().optional() })),
  'POST /api/t/{tid}/campaigns/{id}/send': legacy(),
  'POST /api/t/{tid}/campaigns/{id}/delete': legacy(),
  'POST /api/t/{tid}/campaigns/{id}/cancel': legacy(),
  'POST /api/t/{tid}/campaigns/{id}/withdraw': strict(obj, z.object({ withdrawn: z.literal(true), withdrawnAt: z.number(), removed: z.number().int(), failures: z.array(z.string()), pending: z.number().int() })),
  'PUT /api/t/{tid}/locations/{id}': legacy(),
  'GET /api/t/{tid}/locations/stats': legacy(none),
  'GET /api/t/{tid}/feedback': legacy(none),
  'POST /api/t/{tid}/feedback/{id}/reply': strict(z.object({ text: z.string() }), ok),
  'GET /api/t/{tid}/growth': legacy(none),
  'GET /api/t/{tid}/team': legacy(none),
  'PUT /api/t/{tid}/staff/{userId}/permissions': legacy(),
  'POST /api/t/{tid}/stations': legacy(),
  'GET /api/t/{tid}/stations': legacy(none),
  'POST /api/t/{tid}/stations/{id}/revoke': legacy(),
  'GET /api/t/{tid}/events': strict(eventsQuery, eventsResponse),
  'GET /api/t/{tid}/webhooks': strict(none, z.object({ available: z.boolean(), eventTypes: z.array(z.string()), endpoints: z.array(webhookEndpoint) })),
  'POST /api/t/{tid}/webhooks': strict(webhookCreate, z.object({ endpoint: webhookEndpoint, secret: z.string().regex(/^whsec_[A-Za-z0-9_-]{43}$/) })),
  'POST /api/t/{tid}/webhooks/{id}/rotate': strict(obj, z.object({ endpoint: webhookEndpoint, secret: z.string().regex(/^whsec_[A-Za-z0-9_-]{43}$/) })),
  'POST /api/t/{tid}/webhooks/{id}/disable': strict(obj, z.object({ disabled: z.literal(true) })),
  'GET /api/t/{tid}/webhooks/{id}/deliveries': strict(none, z.object({ deliveries: z.array(z.object({ id: z.string(), eventId: z.string(), status: z.enum(['pending', 'delivering', 'succeeded', 'dead']), attempts: z.number().int() }).loose()) })),
  'GET /api/t/{tid}/integrations': strict(none, z.object({ shop: z.string().regex(/^shop_/), builtIn: z.array(z.object({ provider: z.string(), status: z.string() }).loose()), connected: z.array(obj) })),
  'GET /api/t/{tid}/media': strict(none, z.object({ backend: z.literal('d1-eu'), maxBytes: z.number().int(), media: z.array(mediaMeta) })),
  'POST /api/t/{tid}/media': strict(raw, z.object({ media: mediaMeta, url: z.string() })),
  'GET /api/t/{tid}/media/{id}': strict(none, raw),
  'POST /api/t/{tid}/media/{id}/delete': strict(obj, z.object({ deleted: z.literal(true) })),
  'GET /api/t/{tid}/shop/close': strict(none, z.object({ shopName: z.string(), exportedRecently: z.boolean(), purgeAfterDays: z.number() })),
  'POST /api/t/{tid}/shop/close': strict(z.object({ confirmName: z.string() }), z.object({ closed: z.literal(true), purgeAfterDays: z.number() })),
  'POST /api/t/{tid}/dev/mock-wallet-faults': legacy(z.object({ remaining: z.number().int() })),
  'GET /api/t/{tid}/dev/wallet/{memberId}': legacy(none),
  'POST /api/t/{tid}/wallet/process': legacy(),
};

/** JSON Schema for OpenAPI (raw bodies are described, not schema'd). */
export function jsonSchemaOf(s: z.ZodType): Record<string, unknown> | null {
  if (s.description?.startsWith('raw') || s.description === 'no body') return null;
  try {
    return z.toJSONSchema(s, { unrepresentable: 'any', io: 'input' }) as Record<string, unknown>;
  } catch {
    return { type: 'object' };
  }
}
