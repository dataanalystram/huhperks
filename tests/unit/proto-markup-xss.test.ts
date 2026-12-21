// The ported prototype surfaces build HTML strings that React sets with dangerouslySetInnerHTML (studio.tsx
// StudioFrame, CardPages #full-effect / join phone / widget preview, KindChooser, Customer join mark). This proves a
// hostile shop name, reward, member name or URL lands in that markup as TEXT, never as a tag, attribute or script URL,
// in every builder: the hub + designer face (studio.tsx), the reward moment (protoMoment.ts), the kind picker
// (protoKinds.ts), the join page (protoJoin.ts), the programme phone of the other eight kinds (protoProgramme.ts) and
// the card art (proto-card.ts).
import { describe, expect, it } from 'vitest';
import { cardDesign, type CardDesign } from '../../src/shared/schemas/design';
import { challengeProgress, esc, renderStampArt, safeImageUrl, safeLinkUrl } from '../../src/shared/proto-card';
import { studioFrameParts } from '../../src/web/app/desk/studio';
import { fullTicketCard, momentPanelHtml, type MomentStage } from '../../src/web/app/desk/protoMoment';
import { studioKindArt, studioKindTypes } from '../../src/web/app/desk/protoKinds';
import {
  customerJoinPhoneMarkup, joinInstagram, joinSuccessMarkup, joinWidgetCode, joinWidgetOptions, joinWidgetPreview, merchantBranding,
  type JoinSettings,
} from '../../src/web/app/desk/protoJoin';
import { PROGRAMME_KINDS, customerProgrammePhone, customerProgrammeState, programmeConfig, programmePhone, type ProgrammeKind } from '../../src/web/app/desk/protoProgramme';
import programmeDemo from '../../src/web/app/desk/programme-demo.json';

const EVIL = '<img src=x onerror=alert(1)>';
const EVIL_ATTR = '" onmouseover="alert(1)" x="';
const BAD_URLS = ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'data:image/svg+xml;base64,PHN2Zz4=', 'vbscript:msgbox(1)', '//evil.example/x.png', '/\\evil.example/x.png', 'http://evil.example/x.png'];

const design = (o: Partial<CardDesign> = {}): CardDesign => cardDesign.parse({ stampStyle: 'logo', watermark: true, ...o });

/** Every real tag in the markup with its attributes. Escaped text cannot contain '<' (esc() turns it into &lt;), so each '<name' is a tag the builder wrote. */
function tags(html: string): { name: string; attrs: Record<string, string> }[] {
  const out: { name: string; attrs: Record<string, string> }[] = [];
  for (const m of html.matchAll(/<([a-zA-Z][\w:-]*)([^>]*)>/g)) {
    const attrs: Record<string, string> = {};
    for (const a of m[2]!.matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1]!.toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    out.push({ name: m[1]!.toLowerCase(), attrs });
  }
  return out;
}
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** The text a browser would show: tags removed, entities decoded. */
const text = (html: string) => decode(html.replace(/<[^>]*>/g, ''));

const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction', 'srcset'];
function expectInert(html: string, label: string) {
  expect(html, `${label}: raw payload tag`).not.toContain('<img src=x');
  for (const t of tags(html)) {
    for (const [k, v] of Object.entries(t.attrs)) {
      expect(k.startsWith('on'), `${label}: <${t.name} ${k}> event handler attribute`).toBe(false);
      if (URL_ATTRS.includes(k) && v) {
        const u = decode(v).trim();
        expect(/^(https:\/\/|\/(?![/\\])|#|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u), `${label}: <${t.name} ${k}="${u}">`).toBe(true);
      }
    }
    expect(t.name, `${label}: script tag`).not.toBe('script');
  }
}

describe('ported markup builders render hostile shop values as text', () => {
  it('hub + designer face (studio.tsx studioFrameParts), Apple and Google, in and out of the studio', () => {
    for (const platform of ['apple', 'google'] as const) for (const inStudio of [false, true]) for (const logoUrl of [null, ...BAD_URLS]) {
      const f = studioFrameParts({
        platform, inStudio, design: design(), shopName: EVIL, title: EVIL, reward: EVIL, rule: EVIL, logoUrl, n: 3, count: 8,
        member: EVIL, code: EVIL_ATTR, updates: [{ kicker: EVIL, title: EVIL, text: EVIL }],
      });
      const label = `studio ${platform} inStudio=${inStudio} logo=${logoUrl}`;
      expectInert(f.inner, label);
      expect(text(f.inner), label).toContain(EVIL);
      expect(f.inner).toContain(esc(EVIL));
      expect(f.inner).toContain('class="hp-pass-updates"');
    }
  });

  it('reward moment (protoMoment.ts) at every stage, with the person and the copy tokens', () => {
    const card = { name: EVIL, reward: EVIL, count: 6, design: design(), logoUrl: 'javascript:alert(1)' };
    for (const stage of ['reveal', 'confirming', 'redeemed'] as MomentStage[]) for (const effect of ['finale', 'foil', 'confetti', 'rain'] as const) {
      const html = momentPanelHtml({ stage, card, copy: { effect, headline: `{name} ${EVIL}`, message: `{reward} {visits} ${EVIL}`, bonus: 1 }, person: EVIL, animate: true, receiptTime: EVIL });
      expectInert(html, `moment ${stage} ${effect}`);
      expect(text(html)).toContain(EVIL);
    }
    const ticket = fullTicketCard(card, true, true);
    expectInert(ticket, 'ticket');
    expect(text(ticket)).toContain(EVIL);
  });

  it('kind picker (protoKinds.ts) for every kind face', () => {
    studioKindTypes.forEach((_, i) => {
      for (const logoUrl of [null, 'javascript:alert(1)', 'https://cdn.example/logo.png']) {
        const html = studioKindArt({ name: EVIL, count: 8, reward: EVIL, design: design(), logoUrl, member: EVIL }, i);
        expectInert(html, `kind ${i}`);
        expect(text(html)).toContain(EVIL);
      }
    });
  });

  it('join page (protoJoin.ts): customer phone, success screen, widget code and preview', () => {
    const card = { name: EVIL, reward: EVIL, count: 8, design: design(), logoUrl: 'javascript:alert(1)' };
    const s: JoinSettings = { headline: EVIL, welcome: EVIL, welcomeStamp: true, birthday: true, email: true, hours: EVIL, instagram: joinInstagram(`${EVIL}`), address: `${EVIL} 1 Main St` };
    const phone = customerJoinPhoneMarkup(card, s);
    expectInert(phone, 'join phone');
    expect(text(phone)).toContain(EVIL);
    expect(joinInstagram('javascript:alert(1)')).toBe('');
    expect(joinInstagram('https://www.instagram.com/open.shelf/')).toBe('open.shelf');
    // the Maps link is a fixed https origin with an encoded query: the address can never break out of it
    const maps = tags(phone).find((t) => t.name === 'a' && t.attrs.href?.startsWith('https://www.google.com/maps/'));
    expect(maps?.attrs.href).not.toMatch(/[<>"]/);
    const ig = customerJoinPhoneMarkup(card, { ...s, instagram: joinInstagram('@open.shelf') });
    expect(tags(ig).some((t) => t.name === 'a' && t.attrs.href === 'https://www.instagram.com/open.shelf/')).toBe(true);

    for (const surface of ['phone', 'page'] as const) {
      const ok = joinSuccessMarkup(card, { surface, firstName: EVIL, balance: 1, bonus: true, backHref: 'javascript:alert(1)' });
      expectInert(ok, `join success ${surface}`);
      expect(text(ok)).toContain(EVIL);
    }

    for (const [key] of joinWidgetOptions) {
      for (const url of BAD_URLS) {
        const code = joinWidgetCode(key, url, card);
        expectInert(code, `widget ${key} ${url}`);
        expect(tags(code)[0]!.attrs.href).toBe('#');
      }
      const good = joinWidgetPreview(key, 'https://perks.example/j/abc', card);
      expectInert(good, `widget preview ${key}`);
      expect(tags(joinWidgetCode(key, 'https://perks.example/j/abc', card))[0]!.attrs.href).toBe('https://perks.example/j/abc?src=website');
      if (key === 'card' || key === 'banner') expect(text(good)).toContain(EVIL);
    }
    expectInert(merchantBranding(card), 'merchant branding');
    expect(merchantBranding(card)).not.toContain('<img');
  });

  it('programme phone (protoProgramme.ts) for every other kind, both platforms, setup and start, with hostile settings', () => {
    // every string a shop can save is hostile; numbers arrive as strings that try to break out of an attribute
    const hostile: Record<ProgrammeKind, unknown> = {
      challenge: { days: EVIL_ATTR, reward: EVIL, countAfterMinutes: EVIL_ATTR, restPerWeek: 1, restTotal: 3, closedWeekdays: [EVIL, 2], reminderHour: EVIL_ATTR, layout: EVIL_ATTR },
      spin: { stamps: EVIL_ATTR, firstStampFree: true, reward: EVIL, line: EVIL, prizes: [{ title: EVIL, odds: EVIL_ATTR }, { title: EVIL, odds: 'rarely' }] },
      points: { earnBy: EVIL, pointsPerEuro: EVIL_ATTR, pointsPerVisit: 10, rewards: [{ title: EVIL, points: EVIL_ATTR }, { title: EVIL, points: 300 }] },
      levels: { levels: [{ name: EVIL, after: 0, perk: EVIL }, { name: EVIL, after: EVIL_ATTR, perk: EVIL }, { name: EVIL, after: 9, perk: null }] },
      prepaid: { amountsCents: [EVIL_ATTR, 5000], bonusPercent: EVIL_ATTR },
      membership: { period: EVIL, visits: EVIL_ATTR, priceCents: EVIL_ATTR, planName: EVIL },
      visit_pack: { visits: EVIL_ATTR, priceCents: 9000, validDays: EVIL_ATTR, packName: EVIL },
      coupon: { offer: `20% off ${EVIL}`, days: EVIL_ATTR, smallPrint: EVIL },
    };
    // colours that are not #rrggbb must never reach a style attribute (the saved design is validated, this is the second line)
    const badColours = { cardColor: 'red;background:url(javascript:alert(1))', stampColor: '#fff" onload="x', lineColor: 'expression(alert(1))' } as unknown as Partial<CardDesign>;
    for (const kind of PROGRAMME_KINDS) for (const platform of ['apple', 'google'] as const) for (const mode of ['setup', 'start'] as const) for (const editor of [true, false]) {
      const cases: [CardDesign, string | null][] = [
        ...[null, 'https://cdn.example/logo.png', ...BAD_URLS].map((u): [CardDesign, string | null] => [design(), u]),
        ...[design({ stampStyle: 'seal' }), design({ background: 'photo' }), design({ stampStyle: 'symbol' }), { ...design(), ...badColours } as CardDesign].map((d): [CardDesign, string | null] => [d, 'https://cdn.example/logo.png']),
      ];
      for (const [d, logoUrl] of cases) {
        const f = programmePhone({ kind, config: hostile[kind], design: d, shopName: EVIL, logoUrl, member: EVIL, platform, mode, editor, practice: mode === 'setup' ? 3 : null });
        const label = `programme ${kind} ${platform} ${mode} editor=${editor} logo=${logoUrl}`;
        expectInert(f.inner, label);
        expect(text(f.inner), label).toContain(EVIL);
        expect(f.inner, label).toContain(esc(EVIL));
        for (const [k, v] of Object.entries(f.style)) expect(v, `${label} ${k}`).toMatch(/^#[0-9a-f]{6}$/);
        for (const t of tags(f.inner)) if (t.attrs.style) expect(t.attrs.style, `${label} <${t.name} style>`).toMatch(/^--programme-progress:(?:100|[1-9]?[0-9])%$/);
        if (logoUrl === 'https://cdn.example/logo.png') expect(f.inner, label).toContain('src="https://cdn.example/logo.png"');
        else expect(tags(f.inner).filter((t) => t.name === 'img')).toEqual([]);
      }
    }
  }, 60_000);

  it('customer card face (customerProgrammePhone) for every other kind: hostile settings, member, code and QR stay inert', () => {
    const hostile: Record<ProgrammeKind, unknown> = {
      challenge: { days: EVIL_ATTR, reward: EVIL, countAfterMinutes: EVIL_ATTR, closedWeekdays: [EVIL], layout: EVIL_ATTR }, spin: { stamps: EVIL_ATTR, line: EVIL, prizes: [{ title: EVIL, odds: EVIL_ATTR }] },
      points: { rewards: [{ title: EVIL, points: EVIL_ATTR }] }, levels: { levels: [{ name: EVIL, after: 0, perk: EVIL }, { name: EVIL, after: 2, perk: EVIL }] },
      prepaid: { amountsCents: [EVIL_ATTR], bonusPercent: EVIL_ATTR }, membership: { period: EVIL, visits: EVIL_ATTR, planName: EVIL }, visit_pack: { visits: EVIL_ATTR, validDays: EVIL_ATTR, packName: EVIL }, coupon: { offer: EVIL, days: EVIL_ATTR },
    };
    const qrs = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><path d="M1 1h1"/></svg>', `<img src=x onerror=alert(1)>`, '<svg onload="alert(1)"></svg>', '<svg><script>alert(1)</script></svg>'];
    for (const kind of PROGRAMME_KINDS) for (const svg of qrs) for (const logoUrl of [null, 'https://cdn.example/logo.png', ...BAD_URLS]) {
      const f = customerProgrammePhone({ kind, config: hostile[kind], design: design(), shopName: EVIL, logoUrl, member: EVIL, progress: { visits: 3, filled: 2, challenge: { status: 'pending', done: 4, days: 30, todayDone: false, countsAtText: EVIL, startWeekday: 2 } }, qr: { svg, code: EVIL } });
      const label = `customer ${kind} qr=${svg.slice(0, 14)} logo=${logoUrl}`;
      expectInert(f.inner, label);
      expect(f.inner, label).not.toContain('<script');
      expect(f.inner, label).not.toMatch(/<svg[^>]*\sonload=/);
      expect(f.inner, label).not.toContain('SAMPLE · NOT SCANNABLE');
      expect(text(f.inner), label).toContain(EVIL);
      if (svg === qrs[0]) expect(f.inner, label).toContain('viewBox="0 0 29 29"');
    }
  }, 60_000);

  it('customer card state: never a sample customer\'s progress (the prototype start state, or the real visits/stamps/days)', () => {
    const cfg = (k: ProgrammeKind) => programmeConfig(k, (programmeDemo as { kinds: Record<string, { config: unknown }> }).kinds[k]!.config);
    const fresh = { visits: 0, filled: 0, challenge: null };
    expect(customerProgrammeState('membership', cfg('membership'), fresh).view[0]).toBe('Not started');
    expect(customerProgrammeState('visit_pack', cfg('visit_pack'), fresh).view[0]).toBe('Not issued');
    expect(customerProgrammeState('coupon', cfg('coupon'), fresh).view[0]).toBe('Not issued');
    expect(customerProgrammeState('points', cfg('points'), fresh).view[0]).toBe('0');
    expect(customerProgrammeState('prepaid', cfg('prepaid'), fresh).view[0]).toBe('€0.00');
    // even with visits on the card: these kinds have no counter flow yet, so nothing was started, issued or earned
    for (const k of ['membership', 'visit_pack', 'coupon', 'points', 'prepaid'] as const) expect(customerProgrammeState(k, cfg(k), { visits: 9, filled: 9, challenge: null }).view).toEqual(customerProgrammeState(k, cfg(k), fresh).view);
    const lv = cfg('levels');
    expect(customerProgrammeState('levels', lv, fresh).view[0]).toBe(lv.levels[0]!.name);
    expect(customerProgrammeState('levels', lv, { visits: lv.levels[1]!.after, filled: 0, challenge: null }).view[0]).toBe(lv.levels[1]!.name);
    expect(customerProgrammeState('spin', cfg('spin'), { visits: 5, filled: 2, challenge: null }).view[0]).toBe(`2 / ${cfg('spin').target}`);
    const ch = cfg('challenge');
    expect(customerProgrammeState('challenge', ch, fresh).view).toEqual([`0 / ${ch.length}`, 'Check in today']);
    expect(customerProgrammeState('challenge', ch, { visits: 0, filled: 0, challenge: { status: 'active', done: 4, days: ch.length, todayDone: true, countsAtText: null, startWeekday: 0 } }).view).toEqual([`4 / ${ch.length}`, 'Today counted']);
    expect(customerProgrammeState('challenge', ch, { visits: 0, filled: 0, challenge: { status: 'pending', done: 4, days: ch.length, todayDone: false, countsAtText: '7:05 am', startWeekday: 0 } }).view[1]).toBe('Counts at 7:05 am');
  });

  it('programme demo settings (programme-demo.json) are real saved configs and map onto the prototype model', async () => {
    const { parseKindConfig } = await import('../../src/shared/schemas/programs');
    for (const kind of PROGRAMME_KINDS) {
      const k = (programmeDemo.kinds as Record<string, { config: unknown; design?: Partial<CardDesign> }>)[kind]!;
      expect(parseKindConfig(kind, k.config).ok, kind).toBe(true);
      expect(cardDesign.safeParse({ ...programmeDemo.design, ...(k.design ?? {}) }).success, kind).toBe(true);
    }
    const c = programmeConfig('points', programmeDemo.kinds.points.config);
    expect(c.tiers).toEqual([{ cost: 200, name: 'Free coffee' }]);
    expect(programmeConfig('coupon', { offer: '€5 off any cake', smallPrint: 'Cakes & pastries only' })).toMatchObject({ offer: '€5 off any cake', smallPrint: 'Cakes & pastries only' });
  });

  it('card art (proto-card.ts): stamp band, photo backdrop and challenge art', () => {
    for (const logoUrl of [null, ...BAD_URLS]) {
      for (const d of [design(), design({ background: 'photo' }), design({ stampStyle: 'seal' })]) {
        const html = renderStampArt({ design: d, n: 4, count: 8, shopName: EVIL, logoUrl }, { interactive: true, idPrefix: EVIL_ATTR });
        expectInert(html, `band ${logoUrl}`);
      }
      for (const layout of ['weeks', 'calendar', 'count', 'ring', 'stamps']) {
        const html = challengeProgress(layout, 10, 4, { base: '#1c2a42', accent: '#d5ff39', name: EVIL, branding: logoUrl, mark: 'logo', previewTiming: { time: EVIL } });
        expectInert(html, `challenge ${layout} ${logoUrl}`);
      }
    }
  });
});

describe('URL guards for ported markup', () => {
  it('links: https:, same-site paths and the loopback dev origin only', () => {
    expect(safeLinkUrl('https://perks.example/j/a?x=1')).toBe('https://perks.example/j/a?x=1');
    expect(safeLinkUrl('/app/card')).toBe('/app/card');
    expect(safeLinkUrl('http://localhost:8788/j/a')).toBe('http://localhost:8788/j/a');
    for (const u of [...BAD_URLS, 'mailto:owner', 'https:', '', null, 42]) expect(safeLinkUrl(u), String(u)).toBe('');
    expect(safeLinkUrl('data:image/png;base64,AAAA')).toBe('');
  });
  it('images: the link rules plus inline raster data URLs, never SVG or HTML data', () => {
    expect(safeImageUrl('https://perks.example/media/ast_1')).toBe('https://perks.example/media/ast_1');
    expect(safeImageUrl('/brand/bg/topography.webp')).toBe('/brand/bg/topography.webp');
    expect(safeImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    for (const u of BAD_URLS) expect(safeImageUrl(u), u).toBe('');
  });
});
