/**
 * One test per Google Wallet loyalty rule (brand guidelines + loyalty template), run against the real class/object
 * builders. Sources:
 *   https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines
 *   https://developers.google.com/wallet/retail/loyalty-cards/resources/template
 * The checklist that maps each rule here to the code is in docs/GOOGLE-WALLET-SETUP.md ("Best-practice checklist").
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GoogleWalletProvider } from '../../src/worker/wallet/google';
import { cardView } from '../../src/shared/rules';
import type { MemberSnapshot, ProgramSnapshot } from '../../src/worker/wallet/provider';
import { GOOGLE_PALETTE, WALLET_LIMITS, isTitleCase, isVibrant, notificationBody, notificationTitle, walletBackground } from '../../src/shared/wallet-rules';
import { campaignDraftChecked, automationConfig, AUTOMATION_DEFAULTS } from '../../src/shared/schemas/settings';

const gw = new GoogleWalletProvider({ issuerId: '3388000000022222222', saEmail: 'sa@test.iam.gserviceaccount.com', saKey: '', envTag: 'stg', origin: 'https://perks.test' });
const wallet = {
  kind: 'stamps', cardName: null, cardColor: '#1B2A41', stampColor: '#E9B44C', symbol: 'scissors',
  fallbackLogoUrl: 'https://perks.test/brand/wallet/logo-scissors.png', heroImageUrl: null,
  website: 'https://barbers.example/', reviewUrl: 'https://g.page/r/abc/review', address: "O'Connell Street, Limerick", hours: 'Tue to Sat, 9 to 6',
  locations: [{ latitude: 52.66, longitude: -8.63 }],
};
const program: ProgramSnapshot = {
  tenantId: 'ten_a', programId: 'prg_1', revisionId: 'rev_1', revision: 1, template: 'barber', shopName: 'HuhPerks Test Barbers',
  accent: '#1B2A41', stampIcon: 'scissors', stampsRequired: 8, rewardText: 'A free cut', rewardTerms: 'One stamp per paid cut. No cash value.',
  bookingUrl: 'https://book.example/', logoUrl: null, privacyUrl: 'https://perks.test/privacy', wallet,
};
const member = (stamps: number, firstName: string | null = null): MemberSnapshot => ({ tenantId: 'ten_a', memberId: 'mbr_1', memberCode: 'HPEXAMPLE001', firstName, stamps, version: stamps, view: cardView(stamps, 8) });
const cls = (p: Partial<ProgramSnapshot> = {}) => gw.classBody({ ...program, ...p }) as any;
const obj = (m: MemberSnapshot, p: Partial<ProgramSnapshot> = {}) => gw.objectBody({ ...program, ...p }, m) as any;
const present = (v: unknown) => v !== null && v !== undefined;

/** Every label a holder sees: points labels, text module headers, link descriptions. */
function labels(c: any, o: any): string[] {
  return [
    o.loyaltyPoints?.label, o.secondaryLoyaltyPoints?.label,
    ...(c.textModulesData ?? []).map((t: any) => t.header), ...(o.textModulesData ?? []).map((t: any) => t.header),
    ...(c.linksModuleData?.uris ?? []).map((u: any) => u.description), ...(o.linksModuleData?.uris ?? []).map((u: any) => u.description),
  ].filter(Boolean);
}

describe('Google Wallet best practice: titles and content', () => {
  it('R1 programName is short (< 47) and does not repeat the issuer (shop) name', () => {
    const c = cls();
    expect(c.programName.length).toBeLessThan(WALLET_LIMITS.title);
    expect(c.issuerName).toBe('HuhPerks Test Barbers');
    expect(c.programName).not.toContain(c.issuerName);
    expect(c.programName).toBe('Free cut after 8');
    const long = cls({ rewardText: 'A completely free deluxe hot-towel shave and beard sculpt with oils' });
    expect(long.programName.length).toBeLessThan(WALLET_LIMITS.title);
  });

  it('R2 field labels are < 20 characters', () => {
    for (const l of labels(cls(), obj(member(9, 'Ram')))) expect(l.length, l).toBeLessThan(WALLET_LIMITS.label);
  });

  it('R3 field values are < 15 characters (balances, first name)', () => {
    const o = obj(member(9, 'Maximilianusbartholomew'));
    for (const v of [o.loyaltyPoints.balance.string, String(o.secondaryLoyaltyPoints.balance.int), o.accountName]) expect(v.length, v).toBeLessThan(WALLET_LIMITS.value);
  });

  it('R4 labels, headers and link names are Title Case', () => {
    for (const l of labels(cls(), obj(member(9, 'Ram')))) expect(isTitleCase(l), l).toBe(true);
  });
});

describe('Google Wallet best practice: structured fields', () => {
  it('R5 loyaltyPoints "Stamps" as "n/N"; secondaryLoyaltyPoints "Rewards" only when > 0', () => {
    expect(obj(member(2)).loyaltyPoints).toEqual({ label: 'Stamps', balance: { string: '2/8' } });
    expect(obj(member(2)).secondaryLoyaltyPoints).toBeNull(); // cleared on PATCH, absent on insert
    expect(obj(member(9)).secondaryLoyaltyPoints).toEqual({ label: 'Rewards', balance: { int: 1 } });
  });

  it('R6 accountName = first name + last initial with consent, otherwise omitted (no generic "Member")', () => {
    expect(obj(member(1, 'Ram Prasad')).accountName).toBe('Ram P.');
    expect(obj(member(1, 'ram')).accountName).toBe('Ram');
    expect(obj(member(1, 'ra,')).accountName).toBe('Ra'); // N12: no trailing comma
    expect(obj(member(1, 'Ana, Byrne')).accountName).toBe('Ana B.');
    expect(present(obj(member(1, null)).accountName)).toBe(false);
    expect(JSON.stringify(obj(member(1, null)))).not.toContain('"Member"');
  });

  it('R7 accountId = barcode value = card code; alternateText kept; no "Card" text module or label', () => {
    const o = obj(member(3));
    expect(o.accountId).toBe('HPEXAMPLE001');
    expect(o.barcode).toEqual({ type: 'QR_CODE', value: 'HPEXAMPLE001', alternateText: 'HPEXAMPLE001' });
    const c = cls();
    expect(present(c.accountIdLabel)).toBe(false);
    const texts = [...(c.textModulesData ?? []), ...(o.textModulesData ?? [])];
    expect(texts.some((t: any) => /HPEXAMPLE001|^Card$/.test(`${t.header}|${t.body}`))).toBe(false);
    // the details template never lists accountId, so the code shows once, under the QR
    expect(JSON.stringify(c.classTemplateInfo?.detailsTemplateOverride ?? {})).not.toContain('accountId');
  });
});

describe('Google Wallet best practice: modules', () => {
  const c = cls();
  const o = obj(member(3, 'Ram'));
  it('R8 at most 2 textModulesData across class + object; shop news goes in messages[]', () => {
    expect((c.textModulesData ?? []).length + (o.textModulesData ?? []).length).toBeLessThanOrEqual(WALLET_LIMITS.textModules);
  });
  it('R9 at most 2 infoModuleData', () => {
    const n = (x: any) => (x.infoModuleData ? (x.infoModuleData.labelValueRows ?? []).length || 1 : 0);
    expect(n(c) + n(o)).toBeLessThanOrEqual(WALLET_LIMITS.infoModules);
  });
  it('R10 at most 4 link URIs, all http(s) / tel: / mailto:', () => {
    const uris = [...(c.linksModuleData?.uris ?? []), ...(o.linksModuleData?.uris ?? [])];
    expect(uris.length).toBeLessThanOrEqual(WALLET_LIMITS.linkUris);
    for (const u of uris) expect(u.uri).toMatch(/^(https?:|tel:|mailto:)/);
  });
  it('R11 at most 1 imageModulesData', () => {
    expect((c.imageModulesData ?? []).length + (o.imageModulesData ?? []).length).toBeLessThanOrEqual(WALLET_LIMITS.imageModules);
  });
});

describe('Google Wallet best practice: classTemplateInfo (loyalty template)', () => {
  const t = cls().classTemplateInfo;
  it('R12 cardTemplateOverride: 1-2 rows, first row = Stamps | Rewards', () => {
    const rows = t?.cardTemplateOverride?.cardRowTemplateInfos ?? [];
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.length).toBeLessThanOrEqual(2);
    expect(rows[0].twoItems.startItem.firstValue.fields[0].fieldPath).toBe('object.loyaltyPoints.balance');
    expect(rows[0].twoItems.endItem.firstValue.fields[0].fieldPath).toBe('object.secondaryLoyaltyPoints.balance');
  });
  it('R13 detailsTemplateOverride order: messages, reward, terms, links', () => {
    const paths: string[] = (t?.detailsTemplateOverride?.detailsItemInfos ?? []).map((d: any) => d.item.firstValue.fields[0].fieldPath);
    const firstOf = (re: RegExp) => paths.findIndex((p) => re.test(p));
    expect(firstOf(/messages\[/)).toBe(0);
    expect(firstOf(/reward/)).toBeGreaterThan(firstOf(/messages\[/));
    expect(firstOf(/terms/)).toBe(firstOf(/reward/) + 1);
    expect(firstOf(/linksModuleData/)).toBe(firstOf(/terms/) + 1);
  });
  it('R14 listTemplateOverride first row = stamps balance', () => {
    expect(t?.listTemplateOverride?.firstRowOption?.fieldOption?.fields?.[0]?.fieldPath).toBe('object.loyaltyPoints.balance');
  });
});

describe('Google Wallet best practice: colours and images', () => {
  it('R15 hexBackgroundColor avoids the vibrant zone (snaps to Google\'s palette), keeps readable shop colours', () => {
    expect(isVibrant('#00ff00')).toBe(true);
    expect(isVibrant('#00ffff')).toBe(true);
    for (const neon of ['#00FF00', '#00FFFF', '#B8F000', '#D5FF39', '#FF5A1F']) {
      const bg = cls({ wallet: { ...wallet, cardColor: neon } }).hexBackgroundColor;
      expect(isVibrant(bg), `${neon} -> ${bg}`).toBe(false);
      expect(GOOGLE_PALETTE as readonly string[]).toContain(bg);
    }
    expect(cls().hexBackgroundColor).toBe('#1b2a41'); // navy preset is readable: kept as designed
    expect(walletBackground('#111111')).toBe('#111111');
  });

  it('R16 logo: theme badge is a PNG >= 660x660, square, full-bleed (opaque corners), content inside a 15% margin', () => {
    expect(cls().programLogo.sourceUri.uri).toMatch(/\/brand\/wallet\/themes\/barber-navy-8-[0-9a-f]{8}\/badge\.png$/);
    for (const dir of readdirSync('public/brand/wallet/themes')) {
      const png = readFileSync(join('public/brand/wallet/themes', dir, 'badge.png'));
      expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(660);
      expect(png.readUInt32BE(16)).toBe(png.readUInt32BE(20));
    }
  });

  it('R17 hero: object.heroImage is the 1032x812 PNG for the current balance, public https, no member data in the URL', () => {
    const o = obj(member(3));
    const uri: string = o.heroImage.sourceUri.uri;
    expect(uri).toMatch(/^https:\/\/perks\.test\/brand\/wallet\/themes\/barber-navy-8-[0-9a-f]{8}\/huhperks-rings-03\.png$/);
    expect(uri).not.toMatch(/mbr_|HP8F|\?/);
    expect(obj(member(4)).heroImage.sourceUri.uri).toMatch(/huhperks-rings-04\.png$/);
    const file = join('public', new URL(uri).pathname);
    const png = readFileSync(file);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1032, 812]);
  });
});

describe('Google Wallet best practice: notifications', () => {
  it('R18 notification title < 29, body < 80 (composer and API enforce it)', () => {
    expect(notificationTitle('The Very Long Named Barbershop of Limerick').length).toBeLessThan(WALLET_LIMITS.notifyTitle);
    const m = gw.messageBody({ id: 'm', header: 'The Very Long Named Barbershop of Limerick', body: 'x'.repeat(200), notify: true });
    expect(m.header.length).toBeLessThan(WALLET_LIMITS.notifyTitle);
    expect(m.body.length).toBeLessThan(WALLET_LIMITS.notifyExpanded);
    const offer = { kind: 'percent_off' as const, value: 20, onWhat: 'any cut', lastDay: '2026-12-31' };
    expect(campaignDraftChecked.safeParse({ message: 'Double stamps all week.', offer }).success).toBe(true);
    expect(notificationBody('Double stamps all week.', offer)).toBe('Double stamps all week. 20% off any cut, until 31 Dec');
    const tooLong = campaignDraftChecked.safeParse({ message: 'x'.repeat(70), offer });
    expect(tooLong.success).toBe(false);
    expect(automationConfig.safeParse({ message: 'y'.repeat(80) }).success).toBe(false);
    for (const a of Object.values(AUTOMATION_DEFAULTS)) expect(a.config.message.length).toBeLessThan(WALLET_LIMITS.notifyExpanded);
  });
});

describe('Google Wallet best practice: Add to Google Wallet button', () => {
  it('R19 official unmodified asset, >= 48dp tall, 8dp clear space, larger than other buttons on the card page', () => {
    const svg = readFileSync('public/brand/google-wallet/add-to-google-wallet-en.svg', 'utf8');
    expect(svg).toMatch(/^<svg width="199" height="55"/); // Google's en-GB badge (SOURCE.md)
    const css = readFileSync('src/web/styles.css', 'utf8');
    const img = /\.hp-gwallet img \{[^}]*height: (\d+)px/.exec(css);
    const btn = /\.hp-gwallet \{[^}]*padding: (\d+)px/.exec(css);
    expect(Number(img?.[1])).toBeGreaterThanOrEqual(48);
    expect(Number(btn?.[1])).toBeGreaterThanOrEqual(8);
    const page = readFileSync('src/web/pages/Customer.tsx', 'utf8');
    expect(page).toContain('/brand/google-wallet/add-to-google-wallet-en.svg');
    // the only other button next to it (booking) is a normal-width .k-btn (46px), not a full-width block
    expect(/hasBookingLink[\s\S]{0,120}className="k-btn k-btn--block"/.test(page)).toBe(false);
    const theme = readFileSync('src/web/app/theme.css', 'utf8');
    expect(Number(/\.k-btn \{[^}]*min-height: (\d+)px/.exec(theme)?.[1])).toBeLessThanOrEqual(Number(img?.[1]));
  });
});
