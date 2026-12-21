// Reward Studio, Available screen: one dot per stamp on the shop's card. It used to draw 8 dots whatever the card
// held (a 6-stamp shop saw 8). The count flows Customer (card.view.required) -> PremiumReward -> RewardFlow, and
// RewardPreview on "When it's full" (the shop's count) -> StudioPhone -> RewardFlow; the grid takes it from --rf-stamps.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RewardFlow, flowDotCount, type RewardFlowProps } from '../../src/web/premium/RewardFlow';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const none = { effect: null, intensity: 'medium', duration: 2, haptics: false } as unknown as RewardFlowProps['celebration'];

function available(stampCount: number): string {
  const props: RewardFlowProps = {
    state: 'available', shopName: 'Dot Barbers', reward: 'A free cut', headline: 'Done', message: 'Well done', selfRedeem: true,
    thankYouStamps: 0, stampCount, colours: { bg: '#1D2B3A', accent: '#E8B04B' }, finish: 'brushed' as RewardFlowProps['finish'],
    seal: false, pattern: false, patternSeed: 'Dot Barbers', celebration: none, palette: ['#E8B04B'], playKey: 1, ticket: null,
    embedded: true, sample: true, onSwipe: () => undefined, onKeep: () => undefined, onDone: () => undefined, hpPrefix: 'test',
  };
  return renderToStaticMarkup(createElement(RewardFlow, props));
}
const dotsIn = (html: string) => {
  const m = html.match(/<span class="hp-rf-dots" data-stamps="(\d+)">((?:<i><\/i>)*)<\/span>/);
  expect(m, 'dots row').not.toBeNull();
  return { attr: Number(m![1]), drawn: ((m![2] ?? '').match(/<i>/g) ?? []).length };
};

describe('Reward Studio Available screen: dots match the card', () => {
  for (const n of [4, 6, 8, 10, 12]) {
    it(`${n}-stamp card draws ${n} dots and sets --rf-stamps:${n}`, () => {
      const html = available(n);
      expect(dotsIn(html)).toEqual({ attr: n, drawn: n });
      expect(html).toContain(`--rf-stamps:${n}`);
    });
  }
  it('flowDotCount clamps to the card limits and falls back to 8', () => {
    expect(flowDotCount(6)).toBe(6);
    expect(flowDotCount(2)).toBe(4);
    expect(flowDotCount(40)).toBe(12);
    expect(flowDotCount(Number.NaN)).toBe(8);
    expect(flowDotCount(undefined)).toBe(8);
  });
  it('no hardcoded 8: the grid reads --rf-stamps and both callers pass the real count', () => {
    expect(read('src/web/premium/RewardFlow.tsx')).not.toMatch(/length:\s*8\b/);
    const css = read('src/web/premium/reward-flow.css');
    expect(css).not.toMatch(/repeat\(8,/);
    expect(css).toMatch(/\.hp-rf-dots\{[^}]*repeat\(var\(--rf-stamps/);
    expect(read('src/web/premium/PremiumReward.tsx')).toMatch(/stampCount=\{p\.stampCount\}/);
    expect(read('src/web/premium/StudioPhone.tsx')).toMatch(/stampCount=\{p\.stampCount\}/);
    expect(read('src/web/pages/Customer.tsx')).toMatch(/stampCount=\{card\.view\.required\}/);
    expect(read('src/web/app/pages/card/reward/RewardPreview.tsx')).toMatch(/stampCount=\{p\.stamps\}/);
  });
});
