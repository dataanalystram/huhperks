import { CONTRACTS, jsonSchemaOf } from './contracts';
/**
 * OpenAPI 3.1 description of the HuhPerks API. Hand-written and kept in parity with the router by
 * tests/integration/openapi.test.ts (every registered /api route must appear here and vice versa).
 */
type Op = {
  summary: string;
  auth: 'none' | 'session' | 'owner' | 'owner|staff' | 'card-token';
  idempotency?: 'required' | 'optional';
  body?: Record<string, unknown>;
  errors?: string[];
  tag: string;
};

const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });

export const OPS: Record<string, Record<string, Op>> = {
  '/api/config': { get: { tag: 'meta', summary: 'Server mode: wallet mode/label, Apple status, sign-ups', auth: 'none' } },
  '/api/auth/signup': { post: { tag: 'auth', summary: 'Create an owner account and sign in', auth: 'none', body: ref('Signup'), errors: ['VALIDATION_FAILED', 'CONFLICT', 'RATE_LIMITED'] } },
  '/api/auth/login': { post: { tag: 'auth', summary: 'Sign in (rotates the session)', auth: 'none', body: ref('Login'), errors: ['UNAUTHENTICATED', 'RATE_LIMITED'] } },
  '/api/auth/logout': { post: { tag: 'auth', summary: 'Sign out (deletes the session)', auth: 'none' } },
  '/api/auth/me': { get: { tag: 'auth', summary: 'Current user and the shops they belong to', auth: 'none' } },
  '/api/auth/password': { post: { tag: 'auth', summary: 'Change password; signs out other sessions', auth: 'session', errors: ['FORBIDDEN', 'VALIDATION_FAILED'] } },
  '/api/auth/invite/{token}': { get: { tag: 'auth', summary: 'Describe a staff invite (shop name, expiry)', auth: 'none', errors: ['INVITE_INVALID'] } },
  '/api/auth/invite/{token}/accept': { post: { tag: 'auth', summary: 'Accept a staff invite (creates an account if not signed in)', auth: 'none', errors: ['INVITE_INVALID', 'CONFLICT'] } },
  '/api/public/join/{code}': {
    get: { tag: 'customer', summary: 'Public join page data for a counter QR', auth: 'none', errors: ['NOT_FOUND'] },
    post: { tag: 'customer', summary: 'Join with a browser-generated cardToken. Retry-safe: same token, same card.', auth: 'none', body: ref('CardToken'), errors: ['PROGRAM_NOT_ACCEPTING', 'NOT_FOUND', 'RATE_LIMITED'] },
  },
  '/api/public/card': { post: { tag: 'customer', summary: 'View my card', auth: 'card-token', body: ref('CardToken'), errors: ['NOT_FOUND'] } },
  '/api/public/card/save': { post: { tag: 'customer', summary: 'Prepare the wallet pass and get the save URL', auth: 'card-token', body: ref('CardToken'), errors: ['WALLET_UNAVAILABLE', 'PROGRAM_NOT_ACCEPTING'] } },
  '/api/public/station/stamp': { post: { tag: 'customer', summary: 'Counter tablet: stamp the card kept on this phone with the 20-second code (each code gives one stamp on one card)', auth: 'card-token', errors: ['CODE_EXPIRED', 'CODE_USED', 'NO_CARD_HERE', 'COOLDOWN', 'PROGRAM_NOT_ACCEPTING'] } },
  '/api/public/card/redeem': { post: { tag: 'customer', summary: "Spend the card's own ready reward (shop setting); returns the live ticket", auth: 'card-token', body: ref('CardToken'), errors: ['COUNTER_ONLY', 'NO_REWARD_AVAILABLE', 'PROGRAM_NOT_ACCEPTING'] } },
  '/api/public/card/feedback': { post: { tag: 'customer', summary: 'Rate the visit (1-5 stars, private to the shop)', auth: 'card-token', body: ref('CardToken'), errors: ['VALIDATION_FAILED', 'ALREADY_RATED'] } },
  '/api/public/card/booking': { post: { tag: 'customer', summary: "Open the shop's booking link (counted as a link open, not a booking)", auth: 'card-token', body: ref('CardToken') } },
  '/api/public/card/marketing': { post: { tag: 'customer', summary: 'Turn offers and messages from the shop on or off for my card (separate marketing consent, stored with time and wording version)', auth: 'card-token', body: ref('CardToken'), errors: ['VALIDATION_FAILED', 'NOT_FOUND'] } },
  '/api/public/card/delete': { post: { tag: 'customer', summary: 'Delete my card', auth: 'card-token', body: ref('CardToken') } },
  '/api/public/mock-wallet/{objectId}': { get: { tag: 'customer', summary: 'Simulated wallet pass (non-production, mock mode only)', auth: 'none' } },
  '/api/shops': { post: { tag: 'program', summary: 'Create the shop + program from a saved draft (sign-in-on-save)', auth: 'session', idempotency: 'required', body: ref('ShopCreate'), errors: ['VALIDATION_FAILED', 'CONFLICT'] } },
  '/api/t/{tid}/program': {
    get: { tag: 'program', summary: 'Program, current revision, status text, launch checks, join URL', auth: 'owner|staff' },
    put: { tag: 'program', summary: 'Save a new program revision. A design-only kind saved while a counter-ready card is active is kept as that kind\'s saved design (savedAs: design) and the active card does not change.', auth: 'owner', idempotency: 'optional', body: ref('ProgramSave'), errors: ['VALIDATION_FAILED'] },
  },
  '/api/t/{tid}/program/logo': { post: { tag: 'program', summary: 'Upload a logo (PNG/JPEG/WebP, <=256 KB, 64-2048 px). Body is the raw image.', auth: 'owner', errors: ['UNSUPPORTED_MEDIA', 'PAYLOAD_TOO_LARGE'] } },
  '/api/t/{tid}/program/impact': { get: { tag: 'program', summary: 'Preflight a stamp-count change (?stamps=4..12): who becomes reward-ready, who holds more than the new count. Balances are kept.', auth: 'owner', errors: ['VALIDATION_FAILED', 'NOT_FOUND'] } },
  '/api/t/{tid}/shop/name': { put: { tag: 'shop', summary: 'Rename the shop (Shop settings). Saving the card never renames the shop; the card has its own name.', auth: 'owner', errors: ['VALIDATION_FAILED', 'NOT_FOUND', 'RATE_LIMITED'] } },
  '/api/t/{tid}/program/status': { post: { tag: 'program', summary: 'Move to test, live or paused. Live needs a verified Google issuer.', auth: 'owner', errors: ['PUBLISH_BLOCKED'] } },
  '/api/t/{tid}/locations': {
    get: { tag: 'shop', summary: 'List locations', auth: 'owner|staff' },
    post: { tag: 'shop', summary: 'Add a location', auth: 'owner' },
  },
  '/api/t/{tid}/staff': { get: { tag: 'shop', summary: 'Staff and invites', auth: 'owner' } },
  '/api/t/{tid}/invites': { post: { tag: 'shop', summary: 'Create a 72-hour single-use invite link (role staff, or manager by the owner)', auth: 'owner' } },
  '/api/t/{tid}/stations': { get: { tag: 'shop', summary: 'List counter tablets', auth: 'owner' }, post: { tag: 'shop', summary: 'Make this device the counter tablet (device token shown once)', auth: 'owner' } },
  '/api/t/{tid}/members/{id}/gift': { get: { tag: 'shop', summary: 'The gift waiting on a card (A gift on the way)', auth: 'owner|staff' } },
  '/api/t/{tid}/members/{id}/gift/use': { post: { tag: 'shop', summary: 'Give the waiting gift at the counter (once)', auth: 'owner|staff', errors: ['NOT_FOUND', 'FORBIDDEN'] } },
  '/api/t/{tid}/join-page': { put: { tag: 'shop', summary: 'Save the join screen and its visit details together', auth: 'owner', errors: ['VALIDATION_FAILED'] } },
  '/api/t/{tid}/join-link': { put: { tag: 'shop', summary: 'Set a custom join link /j/<slug> (old ones keep working)', auth: 'owner', errors: ['VALIDATION_FAILED', 'CONFLICT'] } },
  '/api/t/{tid}/members/{id}/offers': { get: { tag: 'shop', summary: 'Open offers on a card (from messages with an offer)', auth: 'owner|staff' } },
  '/api/t/{tid}/members/{id}/offers/{oid}/use': { post: { tag: 'shop', summary: 'Mark an offer used at the counter (once)', auth: 'owner|staff', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/growth': { get: { tag: 'shop', summary: 'Bring a friend numbers and where customers come from (90 days)', auth: 'owner' } },
  '/api/t/{tid}/stations/{id}/revoke': { post: { tag: 'shop', summary: 'Switch a counter tablet off', auth: 'owner' } },
  '/api/station/code': { get: { tag: 'customer', summary: 'Counter tablet: the current 20-second stamp code (x-station-token)', auth: 'none' } },
  '/api/t/{tid}/invites/{id}/revoke': { post: { tag: 'shop', summary: 'Revoke an unused invite', auth: 'owner' } },
  '/api/t/{tid}/staff/{userId}/revoke': { post: { tag: 'shop', summary: 'Remove a staff member (immediate)', auth: 'owner' } },
  '/api/t/{tid}/lookup': { post: { tag: 'counter', summary: 'Find a card by the code in its pass. Never awards a stamp.', auth: 'owner|staff', body: ref('Lookup'), errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/members/{id}/checkin': { post: { tag: 'counter', summary: 'Challenge card: check in for today (one per shop-local day; counts after the card\'s wait)', auth: 'owner|staff', errors: ['NOT_FOUND', 'NOT_A_CHALLENGE', 'CONFLICT'] } },
  '/api/t/{tid}/members/{id}/claim': { post: { tag: 'counter', summary: 'Challenge card: give the reward once the last day counts (once)', auth: 'owner|staff', errors: ['NOT_FOUND', 'NOT_A_CHALLENGE', 'NOT_READY', 'COUNTS_LATER', 'FORBIDDEN'] } },
  '/api/t/{tid}/visits': { post: { tag: 'counter', summary: 'Confirm one paid visit (+1 stamp). One stamp per checkoutRef per location.', auth: 'owner|staff', idempotency: 'required', body: ref('Visit'), errors: ['NOT_FOUND', 'CONFLICT', 'CARD_KIND_NO_STAMPS', 'IDEMPOTENCY_KEY_REUSED'] } },
  '/api/t/{tid}/visits/{id}/reverse': { post: { tag: 'counter', summary: 'Undo a visit (staff: own location, within 30 min)', auth: 'owner|staff', body: ref('Reason'), errors: ['ALREADY_REVERSED', 'STAMP_ALREADY_SPENT', 'FORBIDDEN'] } },
  '/api/t/{tid}/redemptions': { post: { tag: 'counter', summary: 'Redeem one ready reward (one-time per redemptionRef)', auth: 'owner|staff', idempotency: 'required', body: ref('Redeem'), errors: ['NO_REWARD_AVAILABLE', 'NOT_FOUND'] } },
  '/api/t/{tid}/redemptions/{id}/reverse': { post: { tag: 'counter', summary: 'Owner: reverse a mistaken redemption', auth: 'owner', body: ref('Reason'), errors: ['ALREADY_REVERSED'] } },
  '/api/t/{tid}/redemptions/by-ref/{ref}': { get: { tag: 'counter', summary: 'Owner or staff: check the reference on a customer\'s reward card (Reward Studio; this shop only, read-only)', auth: 'owner|staff' } },
  '/api/t/{tid}/activity': { get: { tag: 'dashboard', summary: 'Recent visits and redemptions (staff: own location)', auth: 'owner|staff' } },
  '/api/t/{tid}/dashboard': { get: { tag: 'dashboard', summary: '30-day counts: paid visits vs booking-link opens, rewards, wallet sync, checkout timing', auth: 'owner' } },
  '/api/t/{tid}/audit': { get: { tag: 'dashboard', summary: 'Last 100 audit events', auth: 'owner' } },
  '/api/t/{tid}/export': { get: { tag: 'dashboard', summary: 'Export shop data (JSON, or ?format=csv for visits)', auth: 'owner' } },
  '/api/t/{tid}/members/{id}/delete': { post: { tag: 'dashboard', summary: 'Delete a customer card', auth: 'owner' } },
  '/api/t/{tid}/settings': { get: { tag: 'v2', summary: 'Shop settings sections (details, money, join_page, messaging, friends, reviews), automations (owner) and first location', auth: 'owner|staff' } },
  '/api/t/{tid}/settings/{section}': { put: { tag: 'v2', summary: 'Save one settings section ({value}); validated by src/shared/schemas/settings.ts', auth: 'owner', errors: ['VALIDATION_FAILED', 'NOT_FOUND'] } },
  '/api/t/{tid}/automations/{kind}': { put: { tag: 'v2', summary: 'Turn an automation on/off and set its message + bonus stamps', auth: 'owner', errors: ['VALIDATION_FAILED', 'NOT_FOUND'] } },
  '/api/t/{tid}/today': { get: { tag: 'v2', summary: 'Today: who is in today, last 7 days of visits, latest event', auth: 'owner|staff' } },
  '/api/t/{tid}/programs/vip-counts': { get: { tag: 'v2', summary: 'What they earn: how many active cards are Silver and Gold now under the published stamp/spin VIP levels (enabled false and zero counts when VIP is off or the kind has none)', auth: 'owner' } },
  '/api/t/{tid}/members': { get: { tag: 'v2', summary: 'Customers list: ?q= name or card code, ?status= quick group, ?visitStatus=all|ready|today|repeat|vip, ?sort=recent|name|stamps, ?page= 25 rows and total', auth: 'owner|staff', errors: ['VALIDATION_FAILED'] } },
  '/api/t/{tid}/members/{id}': { get: { tag: 'v2', summary: 'Customer detail + timeline from ledger_events', auth: 'owner|staff', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/members/{id}/messages': { get: { tag: 'v2', summary: 'Messages this card was sent (campaigns, notices, automatic messages, reward alerts), newest first; ?limit 1-50, ?cursor', auth: 'owner', errors: ['NOT_FOUND', 'VALIDATION_FAILED'] } },
  '/api/t/{tid}/members/{id}/activity': { get: { tag: 'v2', summary: 'Stamp, visit and reward history of a card, newest first; ?limit 1-50, ?cursor, ?filter=all|visits|rewards', auth: 'owner|staff', errors: ['NOT_FOUND', 'VALIDATION_FAILED'] } },
  '/api/t/{tid}/numbers': { get: { tag: 'v2', summary: 'Numbers for ?days=7|30|90: new regulars, come again, people, weekly visits, segments, estimates', auth: 'owner', errors: ['VALIDATION_FAILED'] } },
  '/api/t/{tid}/campaigns': {
    get: { tag: 'v2', summary: 'Audience counts, messages (draft/scheduled/sent + delivered count), automations, quiet hours, wallet sending mode', auth: 'owner' },
    post: { tag: 'v2', summary: 'Save a message (audience, message, offer, sendAt, repeatRule). With send:true it is sent to Wallet now (or scheduled when sendAt is later)', auth: 'owner', errors: ['VALIDATION_FAILED', 'WALLET_UNAVAILABLE', 'CONFLICT'] },
  },
  '/api/t/{tid}/dev/wallet/{memberId}': { get: { tag: 'dev', summary: 'Non-production: read a pass and its class back from the wallet provider (Google GET)', auth: 'owner', errors: ['NOT_FOUND', 'WALLET_UNAVAILABLE'] } },
  '/api/t/{tid}/campaigns/{id}/send': { post: { tag: 'v2', summary: 'Send a saved message to Wallet: one addMessage per saved pass of a customer who gave the separate marketing consent (a service notice reaches every saved pass), for every audience (batched, cron finishes; no class-wide campaign messages). TEXT_AND_NOTIFY unless quiet hours or 3 alerts/pass/24h reached', auth: 'owner', errors: ['NOT_FOUND', 'CONFLICT', 'WALLET_UNAVAILABLE'] } },
  '/api/t/{tid}/campaigns/{id}/delete': { post: { tag: 'v2', summary: 'Delete a draft', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/campaigns/{id}/cancel': { post: { tag: 'v2', summary: 'Cancel a scheduled message before it is sent (scheduled -> cancelled)', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/campaigns/{id}/withdraw': { post: { tag: 'v2', summary: 'Withdraw a sent message: take it off every pass or class that got it; the history row stays (withdrawn_at)', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/locations/{id}': { put: { tag: 'v2', summary: 'Edit a location: name, address, map point, lock-screen message', auth: 'owner', errors: ['VALIDATION_FAILED', 'NOT_FOUND'] } },
  '/api/t/{tid}/locations/stats': { get: { tag: 'v2', summary: 'Locations with 30-day visit counts', auth: 'owner' } },
  '/api/t/{tid}/feedback': { get: { tag: 'v2', summary: 'Private customer reviews + Google review prompt settings', auth: 'owner' } },
  '/api/t/{tid}/feedback/{id}/reply': { post: { tag: 'v2', summary: 'Answer a review', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/team': { get: { tag: 'v2', summary: 'Team members, stamps this month, per-person permissions', auth: 'owner' } },
  '/api/t/{tid}/staff/{userId}/permissions': { put: { tag: 'v2', summary: 'Set per-person permissions (redeem, bonus, sell, reports)', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/wallet/retry': { post: { tag: 'dashboard', summary: 'Re-queue failed wallet updates', auth: 'owner' } },
  '/api/t/{tid}/wallet/process': { post: { tag: 'dashboard', summary: 'Process pending wallet updates now', auth: 'owner', errors: ['WALLET_UNAVAILABLE'] } },
  '/api/t/{tid}/dev/mock-wallet-faults': { post: { tag: 'dev', summary: 'Non-production: make the next N mock wallet calls fail', auth: 'owner' } },
  // ---------------------------------------------------------------- v5
  '/api/auth/invite/describe': { post: { tag: 'auth', summary: 'Describe a staff invite; the token is in the JSON body (HP-SEC-06)', auth: 'none', errors: ['INVITE_INVALID'] } },
  '/api/auth/invite/accept': { post: { tag: 'auth', summary: 'Accept a staff invite; the token is in the JSON body (HP-SEC-06)', auth: 'none', errors: ['INVITE_INVALID', 'CONFLICT'] } },
  '/api/auth/recovery-codes': { post: { tag: 'auth', summary: 'Make 8 one-time recovery codes (shown once; old ones void). Needs the current password', auth: 'session', errors: ['FORBIDDEN'] } },
  '/api/auth/reset': { post: { tag: 'auth', summary: 'Reset a forgotten password with email + one recovery code; ends every session', auth: 'none', errors: ['UNAUTHENTICATED', 'RATE_LIMITED', 'VALIDATION_FAILED'] } },
  '/api/auth/account/delete': { post: { tag: 'auth', summary: 'Delete my account (owners close their shop first)', auth: 'session', errors: ['FORBIDDEN', 'CONFLICT'] } },
  '/api/public/card/apple': { post: { tag: 'customer', summary: 'Apple Wallet .pkpass for this card (OFF unless enabled; simulated until Apple certificates exist)', auth: 'card-token', body: ref('CardToken'), errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/events': { get: { tag: 'integrations', summary: 'Domain events (append-only log, public ids), ?after=<cursor>&limit<=200', auth: 'owner' } },
  '/api/t/{tid}/webhooks': {
    get: { tag: 'integrations', summary: 'Webhook endpoints and event types', auth: 'owner' },
    post: { tag: 'integrations', summary: 'Add a webhook (https). The signing secret is shown once', auth: 'owner', errors: ['VALIDATION_FAILED', 'CONFLICT', 'FEATURE_UNAVAILABLE'] },
  },
  '/api/t/{tid}/webhooks/{id}/rotate': { post: { tag: 'integrations', summary: 'Rotate the signing secret (new key version)', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/webhooks/{id}/disable': { post: { tag: 'integrations', summary: 'Switch a webhook off', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/webhooks/{id}/deliveries': { get: { tag: 'integrations', summary: 'Last 50 deliveries with attempts and status', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/integrations': { get: { tag: 'integrations', summary: 'Connected providers (Google Wallet, Apple Wallet, webhooks)', auth: 'owner' } },
  '/api/t/{tid}/media': {
    get: { tag: 'shop', summary: 'Own photos (EU D1)', auth: 'owner' },
    post: { tag: 'shop', summary: 'Upload a photo: PNG/JPEG/WebP, <= 200 KB, 16-2048 px. Body is the raw image', auth: 'owner', errors: ['UNSUPPORTED_MEDIA', 'PAYLOAD_TOO_LARGE', 'VALIDATION_FAILED'] },
  },
  '/api/t/{tid}/media/{id}': { get: { tag: 'shop', summary: 'A photo (tenant-scoped, private cache)', auth: 'owner|staff', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/media/{id}/delete': { post: { tag: 'shop', summary: 'Delete a photo', auth: 'owner', errors: ['NOT_FOUND'] } },
  '/api/t/{tid}/shop/close': {
    get: { tag: 'shop', summary: 'Whether a fresh export exists (needed before closing)', auth: 'owner' },
    post: { tag: 'shop', summary: 'Close the shop (export in the last 24 h + type the shop name). Personal data purged after 30 days', auth: 'owner', errors: ['VALIDATION_FAILED', 'CONFLICT'] },
  },
};

export function openapi(origin: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [p, methods] of Object.entries(OPS)) {
    paths[p] = {};
    for (const [m, op] of Object.entries(methods)) {
      const params = [...p.matchAll(/\{(\w+)\}/g)].map((x) => ({ name: x[1], in: 'path', required: true, schema: { type: 'string' } }));
      if (op.idempotency) params.push({ name: 'Idempotency-Key', in: 'header', required: op.idempotency === 'required', schema: { type: 'string' } } as never);
      paths[p]![m] = {
        tags: [op.tag],
        summary: op.summary,
        'x-auth': op.auth,
        security: op.auth === 'none' || op.auth === 'card-token' ? [] : [{ session: [] }],
        parameters: params,
        ...(() => {
          // v5: request/response schemas come from the route contracts (src/worker/contracts.ts), the same zod
          // schemas the contract test validates against; hand-written component refs stay for older clients.
          const k = `${m.toUpperCase()} ${p}`;
          const ct = CONTRACTS[k];
          const req = ct ? jsonSchemaOf(ct.request) : null;
          const body = op.body ?? req;
          return body ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } } : {};
        })(),
        'x-contract': CONTRACTS[`${m.toUpperCase()} ${p}`]?.strict ? 'strict' : 'legacy',
        responses: {
          '200': (() => {
            const ct = CONTRACTS[`${m.toUpperCase()} ${p}`];
            const sch = ct ? jsonSchemaOf(ct.response) : null;
            return sch ? { description: 'OK', content: { 'application/json': { schema: sch } } } : { description: 'OK' };
          })(),
          default: { description: `Error. Possible codes: ${(op.errors ?? ['BAD_REQUEST']).join(', ')}`, content: { 'application/json': { schema: ref('Error') } } },
        },
      };
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'HuhPerks API',
      version: '1.0.0',
      description:
        'Stamp-card loyalty for independent shops. Mutating requests need Origin = server origin and a JSON body. ' +
        'Errors always use {"error":{"code","message","fields?","retryable"}}. Agents: see AGENTS.md.',
    },
    servers: [{ url: origin }],
    paths,
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: '__Host-hp_session' } },
      schemas: {
        Error: {
          type: 'object',
          required: ['error'],
          properties: { error: { type: 'object', required: ['code', 'message', 'retryable'], properties: { code: { type: 'string' }, message: { type: 'string' }, retryable: { type: 'boolean' }, fields: { type: 'array', items: { type: 'object', properties: { field: { type: 'string' }, message: { type: 'string' } } } } } } },
        },
        Signup: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 10 }, displayName: { type: 'string' } } },
        Login: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } },
        CardToken: { type: 'object', required: ['cardToken'], properties: { cardToken: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$', description: '32 random bytes, base64url, generated by the customer browser' } } },
        Program: {
          type: 'object',
          required: ['template', 'shopName', 'accent', 'stampIcon', 'stampsRequired', 'rewardText', 'rewardTerms'],
          properties: {
            template: { enum: ['barber', 'cafe', 'beauty'] },
            shopName: { type: 'string', minLength: 2, maxLength: 40 },
            accent: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$' },
            stampIcon: { enum: ['scissors', 'comb', 'cup', 'bean', 'mark', 'leaf'] },
            stampsRequired: { type: 'integer', minimum: 3, maximum: 20 },
            rewardText: { type: 'string', minLength: 3, maxLength: 60 },
            rewardTerms: { type: 'string', minLength: 10, maxLength: 300 },
            bookingUrl: { type: ['string', 'null'], format: 'uri' },
          },
        },
        ShopCreate: { type: 'object', required: ['program'], properties: { program: ref('Program'), locationName: { type: 'string' } } },
        ProgramSave: { type: 'object', required: ['program'], properties: { program: ref('Program'), logoAssetId: { type: ['string', 'null'] } } },
        Lookup: { type: 'object', required: ['code'], properties: { code: { type: 'string', example: 'HP7KQ2M9XTRA' } } },
        Visit: { type: 'object', required: ['memberId', 'checkoutRef'], properties: { memberId: { type: 'string' }, checkoutRef: { type: 'string', description: 'Stable id of this checkout (receipt no. or a client UUID kept across retries)' }, locationId: { type: 'string' }, timing: { type: 'object', properties: { msScanToConfirm: { type: 'integer' }, method: { enum: ['camera', 'manual'] } } } } },
        Redeem: { type: 'object', required: ['memberId', 'redemptionRef'], properties: { memberId: { type: 'string' }, redemptionRef: { type: 'string' }, locationId: { type: 'string' } } },
        Reason: { type: 'object', required: ['reason'], properties: { reason: { type: 'string', maxLength: 120 } } },
      },
    },
  };
}
