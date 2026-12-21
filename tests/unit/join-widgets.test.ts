// Website buttons on /app/join-page (card spec §4.3): every style draws the shop's REAL current card (its colours, a
// kind-correct progress label, the real card picture) instead of the prototype's hard-coded navy/lime "x/12 stamps",
// and the HTML a shop copies is safe: every shop string escaped, https links only, ?src=website, no script, no token.
import { describe, expect, it } from 'vitest';
import { programmePhone } from '../../src/web/app/desk/protoProgramme';
import { cardDesign } from '../../src/shared/schemas/design';
import { contrast, joinHeroUrl, joinWidgetCode, joinWidgetLook, joinWidgetOptions, joinWidgetProgress, type JoinCard } from '../../src/web/app/desk/protoJoin';

const EVIL = '<img src=x onerror=alert(1)>"\'&';
const design = cardDesign.parse({ cardColor: '#7A1F3D', stampColor: '#F2C14E', symbol: 'cup' });
const card: JoinCard = { name: `Café ${EVIL}`, reward: `Free ${EVIL}`, count: 8, design, logoUrl: null };
const JOIN = 'https://perks.example/j/ABC123';
const look = (kind = 'stamps', config: unknown = { stamps: 8 }, d = design) =>
  joinWidgetLook({ kind, config, count: 8, reward: card.reward, design: d, heroUrl: joinHeroUrl(JOIN, { kind, config, count: 8, design: d, shopName: card.name }) });

describe('website buttons', () => {
  it('use the card colours, never the prototype practice brand', () => {
    for (const [key] of joinWidgetOptions) {
      const html = joinWidgetCode(key, JOIN, card, look());
      expect(html, key).not.toMatch(/#17263d|#b7ef20|#c5f747|#192840|#1d304b/i);
      if (key === 'outline') expect(html).toContain('#7A1F3D');
      else if (key === 'button') expect(html).toContain('background:#F2C14E');
      else expect(html, key).toContain('background:#7A1F3D');
    }
  });

  it('keeps text readable: ink on the card, and a light stamp colour gets a card-colour edge on white', () => {
    const l = look('stamps', { stamps: 8 }, cardDesign.parse({ cardColor: '#14141A', stampColor: '#D5FF39' }));
    expect(l.ink).toBe('#FFFFFF');
    expect(contrast(l.accent, l.card)).toBeGreaterThanOrEqual(3);
    expect(l.button).toBe('#D5FF39');
    expect(contrast(l.buttonEdge, '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(contrast(l.onButton, l.button)).toBeGreaterThanOrEqual(4.5);
    // a pale card colour is darkened for the outline style until it reads on white
    const pale = look('stamps', {}, cardDesign.parse({ cardColor: '#F4F1EA', stampColor: '#2D6A4F' }));
    expect(contrast(pale.outline, '#FFFFFF')).toBeGreaterThanOrEqual(3);
  });

  it('shows kind-correct progress', () => {
    expect(joinWidgetProgress('stamps', {}, 8, 'Free coffee').progress).toBe('3/8 stamps');
    expect(joinWidgetProgress('challenge', { days: 30, reward: 'A free coffee' }, 8, 'x')).toEqual({ progress: 'Day 12 of 30', line2: 'A free coffee after 30 days' });
    expect(joinWidgetProgress('points', { rewards: [{ title: 'A free coffee', points: 50 }] }, 8, 'x').progress).toBe('50 points to a free coffee');
    expect(joinWidgetProgress('visit_pack', { visits: 10 }, 8, 'x').progress).toBe('10-visit pack');
    expect(joinWidgetProgress('coupon', { offer: '20% off your next visit' }, 8, 'x').line2).toBe('20% off your next visit');
    const challenge = joinWidgetCode('card', JOIN, card, look('challenge', { days: 30, reward: 'A free coffee', layout: 'count', closedWeekdays: [] }));
    expect(challenge).toContain('Day 12 of 30');
    expect(challenge).not.toMatch(/\d+\/12 stamps/);
  });

  it.each(['weeks', 'calendar', 'count', 'ring', 'stamps'])('exports the same %s artwork as the card editor', (layout) => {
    const config = { days: 30, reward: card.reward, layout, closedWeekdays: [2] };
    const l = joinWidgetLook({ kind: 'challenge', config, count: 8, reward: card.reward, design,
      challengeCard: { card, joinUrl: JOIN } });
    const editor = programmePhone({ kind: 'challenge', config, design, shopName: card.name, member: 'Sample member', platform: 'google', mode: 'setup' });
    expect(l.challengeArtwork.replace(' style="display:block;width:100%;height:auto;font-family:inherit"', '')).toBe(editor.artwork);
    const html = joinWidgetCode('card', JOIN, card, l);
    expect(html).toContain('Day 12 of 30');
    expect(html).toContain('data-day="30"');
    if (layout === 'weeks') {
      expect(html).toContain('STREAK');
      expect(html.match(/data-weekday="/g)).toHaveLength(7);
    }
    if (layout === 'calendar') expect(html).toMatch(/>29<\/text>/);
    expect(html).not.toMatch(/<script|<img src=x|checkout QR|Sample member|\/card#/i);
  });

  it('"Your card" shows the real card picture: the public, design-keyed Wallet hero on the join link origin', () => {
    const html = joinWidgetCode('card', JOIN, card, look());
    const img = /<img src="([^"]+)" width="1032" height="812" alt="([^"]*)"/.exec(html);
    expect(img).not.toBeNull();
    expect(img![1]).toMatch(/^https:\/\/perks\.example\/brand\/wallet\/gen\/v[1-4]\/s-7a1f3d-f2c14e-cup-8-3/);
    expect(img![2]).toBe(`Café ${'&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;'} loyalty card`);
    // a different design is a different picture
    const other = joinWidgetCode('card', JOIN, card, look('stamps', {}, cardDesign.parse({ cardColor: '#102030', stampColor: '#FFFFFF' })));
    expect(other).toMatch(/gen\/v[1-4]\/s-102030-ffffff-/);
  });

  it('copied HTML is inert: escaped shop text, https link with ?src=website, no script, no card token', () => {
    for (const [key] of joinWidgetOptions) {
      const html = joinWidgetCode(key, JOIN, card, look());
      expect(html).not.toContain(EVIL);
      expect(html).not.toMatch(/<script|\son\w+\s*=\s*"|javascript:/i);
      const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
      expect(hrefs).toEqual([`${JOIN}?src=website`]);
      for (const m of html.matchAll(/src="([^"]*)"/g)) expect(m[1]).toMatch(/^https:\/\//);
      expect(html).not.toMatch(/\/card[#/?]|token/i);
    }
    // not https (or a hostile URL): no link and no picture
    for (const bad of ['javascript:alert(1)', 'http://evil.example/j/x', 'data:text/html,x']) {
      const html = joinWidgetCode('card', bad, card, joinWidgetLook({ kind: 'stamps', config: {}, count: 8, reward: 'x', design, heroUrl: joinHeroUrl(bad, { kind: 'stamps', config: {}, count: 8, design, shopName: 'x' }) }));
      expect(html).toContain('href="#"');
      expect(html).not.toContain('<img');
    }
  });
});
