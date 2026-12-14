// v5 unit tests: Apple pass.json builder (same design model as Google), .pkpass manifest/zip, public ids,
// webhook signatures, cooldown helpers, Apple images, D1 hero decision (preview == server).
import { describe, expect, it } from 'vitest';
import { buildPassJson, rgb, APPLE_LIMITS, APPLE_IMAGES } from '../../src/worker/wallet/apple/passjson';
import { buildPkpass, MockPassSigner, unzipStore, sha1Hex, crc32, UnconfiguredPkcs7Signer } from '../../src/worker/wallet/apple/pkpass';
import { toPublicId, fromPublicId, internalisePath, isPublicId, ENTITY_IDS } from '../../src/shared/ids';
import { deriveSecret, signPayload, verifySignature, webhookUrlProblem, webhookBackoffMs, secretFingerprint } from '../../src/worker/services/webhooks';
import { effectiveCooldownMinutes, cooldownLabel, counterSection } from '../../src/shared/schemas/v5';
import { cardView } from '../../src/shared/rules';
import type { ProgramSnapshot, MemberSnapshot } from '../../src/worker/wallet/provider';

const cfg = { passTypeIdentifier: 'pass.com.huhbyte.perks.test', teamIdentifier: 'TEAM123456', webServiceURL: 'https://perks.test/apple' };
const program: ProgramSnapshot = {
  template: 'barber', shopName: 'Quay Street Barbers', accent: '#c8a24a', stampIcon: 'scissors', stampsRequired: 8,
  rewardText: 'Free cut', rewardTerms: 'One per visit. Not with other offers.', bookingUrl: 'https://book.example.ie/qsb',
  tenantId: 'ten_AAAAAAAAAAAAAAAAAAAAAA', programId: 'prg_AAAAAAAAAAAAAAAAAAAAAA', revisionId: 'rev_x', revision: 1, logoUrl: null, privacyUrl: 'https://perks.test/privacy',
  wallet: { kind: 'stamps', cardName: null, cardColor: '#1b2a41', stampColor: '#c8a24a', fallbackLogoUrl: 'https://perks.test/logo.png', heroImageUrl: null, website: 'https://qsb.example.ie', reviewUrl: null, address: '1 Quay St, Galway', hours: 'Tue-Sat 9-6', locations: Array.from({ length: 12 }, (_, i) => ({ latitude: 53.27 + i / 1000, longitude: -9.05 })) },
};
const member = (stamps: number, firstName: string | null = null): MemberSnapshot => ({ tenantId: program.tenantId, memberId: 'mbr_BBBBBBBBBBBBBBBBBBBBBB', memberCode: 'HP7KQ2M9XT', firstName, stamps, version: stamps, view: cardView(stamps, 8) });
const auth = { serialNumber: 'apl0123456789abcdef0123456789abcdef', authenticationToken: 'A'.repeat(43) };

describe('Apple pass.json builder', () => {
  it('has every required key and maps the design model', () => {
    const p = buildPassJson(cfg, program, member(3), auth);
    for (const k of ['description', 'formatVersion', 'organizationName', 'passTypeIdentifier', 'serialNumber', 'teamIdentifier']) expect(p, k).toHaveProperty(k);
    expect(p.formatVersion).toBe(1);
    expect(p.organizationName).toBe('Quay Street Barbers');
    expect(p.backgroundColor).toBe('rgb(27, 42, 65)');
    expect(p.storeCard.headerFields[0]).toMatchObject({ key: 'stamps', value: '3/8', changeMessage: 'You now have %@ stamps' });
    expect(p.barcodes).toEqual([{ format: 'PKBarcodeFormatQR', message: 'HP7KQ2M9XT', messageEncoding: 'iso-8859-1', altText: 'HP7KQ2M9XT' }]);
    expect(p.webServiceURL).toBe('https://perks.test/apple');
    expect(p.sharingProhibited).toBe(true);
    expect(p.locations).toHaveLength(APPLE_LIMITS.locations);
    expect(p.storeCard.backFields.map((f) => f.key)).toEqual(['reward', 'terms', 'booking', 'website', 'address', 'hours', 'privacy', 'card']);
  });
  it('shows the first name only with consent and Rewards only when ready, within the field limits', () => {
    expect(buildPassJson(cfg, program, member(3), auth).storeCard.secondaryFields).toEqual([]);
    const full = buildPassJson(cfg, program, member(8, 'Ana'), auth);
    expect(full.storeCard.secondaryFields.map((f) => f.key)).toEqual(['name', 'rewards']);
    expect(full.storeCard.primaryFields[0]!.label).toBe('Reward ready');
    expect(full.storeCard.secondaryFields.length).toBeLessThanOrEqual(APPLE_LIMITS.secondaryFields);
    expect(full.storeCard.headerFields.length).toBeLessThanOrEqual(APPLE_LIMITS.headerFields);
  });
  it('refuses a short token or a non-alphanumeric serial, and bad colours', () => {
    expect(() => buildPassJson(cfg, program, member(1), { ...auth, authenticationToken: 'short' })).toThrow();
    expect(() => buildPassJson(cfg, program, member(1), { ...auth, serialNumber: 'apl-1' })).toThrow();
    expect(() => rgb('red')).toThrow();
  });
  it('declares the HIG image sizes for a store card (icon required, strip instead of a hero)', () => {
    expect(APPLE_IMAGES['icon.png']).toMatchObject({ w: 38, h: 38, required: true });
    expect(APPLE_IMAGES['strip.png']).toMatchObject({ w: 375, h: 144 });
  });
});

describe('.pkpass bundle', () => {
  it('manifest holds the SHA-1 of every file; the zip round-trips; the mock signature says it is simulated', async () => {
    const pass = buildPassJson(cfg, program, member(2), auth);
    const b = await buildPkpass(pass, { 'icon.png': new Uint8Array([1, 2, 3]) }, new MockPassSigner());
    const files = unzipStore(b.bytes);
    expect(Object.keys(files).sort()).toEqual(['icon.png', 'manifest.json', 'pass.json', 'signature']);
    const m = JSON.parse(new TextDecoder().decode(files['manifest.json']));
    expect(m['icon.png']).toBe(await sha1Hex(new Uint8Array([1, 2, 3])));
    expect(m['pass.json']).toBe(await sha1Hex(files['pass.json']!));
    expect(new TextDecoder().decode(files.signature)).toMatch(/SIMULATED.*kid=simulated/);
    expect(b.signer).toEqual({ kind: 'mock', alg: 'mock-pkcs7', kid: 'simulated' });
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('the real signer slot refuses until the certificates exist', async () => {
    await expect(new UnconfiguredPkcs7Signer().sign()).rejects.toThrow(/not configured/);
  });
});

describe('public ids', () => {
  it('swap prefixes both ways and keep the 128-bit suffix', () => {
    expect(toPublicId('ten_abcdefghijklmnopqrstuv')).toBe('shop_abcdefghijklmnopqrstuv');
    expect(toPublicId('mbr_abcdefghijklmnopqrstuv')).toBe('crd_abcdefghijklmnopqrstuv');
    expect(fromPublicId('crd_abcdefghijklmnopqrstuv')).toBe('mbr_abcdefghijklmnopqrstuv');
    expect(fromPublicId('loc_abcdefghijklmnopqrstuv')).toBe('loc_abcdefghijklmnopqrstuv');
    expect(isPublicId('card', 'crd_abcdefghijklmnopqrstuv')).toBe(true);
    expect(toPublicId('nonsense')).toBe('nonsense');
    const pubs = Object.values(ENTITY_IDS).map((e) => e.public);
    expect(new Set(pubs).size).toBe(pubs.length);
  });
  it('rewrites only exact 22-char public ids in /api paths (tokens and codes are left alone)', () => {
    expect(internalisePath('/api/t/shop_abcdefghijklmnopqrstuv/members/crd_abcdefghijklmnopqrstuv')).toBe('/api/t/ten_abcdefghijklmnopqrstuv/members/mbr_abcdefghijklmnopqrstuv');
    const token = 'crd_' + 'x'.repeat(39);
    expect(internalisePath(`/api/auth/invite/${token}`)).toBe(`/api/auth/invite/${token}`);
    expect(internalisePath('/j/shop_abcdefghijklmnopqrstuv')).toBe('/j/shop_abcdefghijklmnopqrstuv');
  });
});

describe('webhook signatures', () => {
  it('derive per-endpoint secrets, sign with t + kid + alg, verify in constant time inside the replay window', async () => {
    const master = 'm'.repeat(48);
    const s1 = await deriveSecret(master, 'whk_a', 1);
    expect(s1).not.toBe(await deriveSecret(master, 'whk_a', 2));
    expect(s1).not.toBe(await deriveSecret(master, 'whk_b', 1));
    expect(await secretFingerprint(s1)).toMatch(/^sha256:[0-9a-f]{64}$/);
    const t = Math.floor(Date.now() / 1000);
    const h = await signPayload(s1, '{"a":1}', t, 'whk_a.v1');
    expect(h).toMatch(/^t=\d+,kid=whk_a\.v1,alg=hmac-sha256,v1=[0-9a-f]{64}$/);
    expect(await verifySignature(s1, '{"a":1}', h, t + 10)).toBe(true);
    expect(await verifySignature(s1, '{"a":2}', h, t)).toBe(false);
    expect(await verifySignature(s1, '{"a":1}', h, t + 301)).toBe(false);
    expect(await verifySignature(s1, '{"a":1}', h.replace('hmac-sha256', 'none'), t)).toBe(false);
  });
  it('refuse unsafe urls; backoff grows and is capped', () => {
    expect(webhookUrlProblem('https://hooks.shop.ie/x')).toBeNull();
    for (const u of ['http://a.ie', 'https://10.0.0.1/', 'https://[::1]/', 'https://localhost/', 'https://a.local/', 'https://a.ie:8443/']) expect(webhookUrlProblem(u), u).not.toBeNull();
    expect(webhookBackoffMs(1)).toBe(60_000);
    expect(webhookBackoffMs(2)).toBe(120_000);
    expect(webhookBackoffMs(50)).toBe(6 * 3600_000);
  });
});

describe('counter cooldown helpers (D2)', () => {
  it('shop setting wins; null falls back to the card; 0 is off; range 0..7 days', () => {
    expect(effectiveCooldownMinutes({ cooldownMinutes: 0 }, { cooldownHours: 4 })).toBe(0);
    expect(effectiveCooldownMinutes({ cooldownMinutes: 90 }, { cooldownHours: 4 })).toBe(90);
    expect(effectiveCooldownMinutes({ cooldownMinutes: null }, { cooldownHours: 4 })).toBe(240);
    expect(effectiveCooldownMinutes(null, null)).toBe(0);
    expect(cooldownLabel(0)).toBe('off');
    expect(cooldownLabel(90)).toBe('1 hour 30 minutes');
    expect(cooldownLabel(240)).toBe('4 hours');
    expect(counterSection.safeParse({ cooldownMinutes: 10081 }).success).toBe(false);
    expect(counterSection.parse({})).toEqual({ cooldownMinutes: null });
  });
});
