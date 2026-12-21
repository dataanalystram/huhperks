// Reward Studio: the owner's phone preview must NEVER call the redeem API, send a message or update Wallet.
// The preview is RewardPreview (the "When it's full" phone) -> StudioPhone -> RewardFlow -> (MetalCard, Swipe,
// CelebrationLayer, celebrations.mjs), plus the effect gallery's posters. None of these may import the API client or
// reach the network; the page itself only saves its draft, publishes the card and saves the pass message.
// (e2e/reward-studio.spec.ts also records every request while the preview is walked through every state.)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const PAGE = 'src/web/app/pages/card/RewardPage.tsx';
const PREVIEW = ['src/web/app/pages/card/reward/RewardPreview.tsx', 'src/web/app/pages/card/reward/EffectGallery.tsx', 'src/web/app/pages/card/reward/model.ts', 'src/web/premium/StudioPhone.tsx', 'src/web/premium/RewardFlow.tsx', 'src/web/premium/MetalCard.tsx', 'src/web/premium/Swipe.tsx', 'src/web/premium/CelebrationLayer.tsx', 'src/web/premium/celebrations.mjs', 'src/web/app/pages/SetupPrizeWheel.tsx'];
const NETWORK = [/from ['"][^'"]*lib\/api['"]/, /\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /\/api\//, /import\(\s*['"]http/];

describe('studio preview is draw-only', () => {
  for (const f of PREVIEW) {
    it(`${f} has no network access`, () => {
      const src = read(f);
      for (const re of NETWORK) expect(src, `${f} matches ${re}`).not.toMatch(re);
    });
  }
  it('the preview hands RewardFlow local callbacks only (state changes), never a redeem adapter', () => {
    const src = read('src/web/premium/StudioPhone.tsx');
    expect(src).toMatch(/onSwipe=\{\(\) => p\.onState\('processing'\)\}/);
    expect(src).toMatch(/sample\b/);
    expect(src).not.toMatch(/redeem\s*[=:(]/);
  });
  it('the page talks to three endpoints only: its draft section, the programme publish and the pass message', () => {
    const src = read(PAGE);
    const calls = [...src.matchAll(/api(?:<[^>]*>)?\(\s*'(GET|PUT|POST|DELETE)',\s*`([^`]+)`/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c).toMatch(/^PUT \/api\/t\/\$\{tid\}\/(settings\/reward_studio|automations\/reward_ready)$/);
    expect(src).toMatch(/publish\(tid, program!, d\)/);
    expect(src).not.toMatch(/card\/redeem|campaigns|\/messages|\bfetch\s*\(/);
  });
  it('the old studio route only redirects to the merged page', () => {
    const src = read('src/web/app/pages/RewardStudio.tsx');
    expect(src).toMatch(/navigate\('\/app\/reward/);
    expect(src).not.toMatch(/\bapi\b|fetch\s*\(/);
  });
  it('analytics attributes never carry a customer card token', () => {
    for (const f of [...PREVIEW, PAGE, 'src/web/premium/PremiumReward.tsx']) {
      const src = read(f);
      for (const m of src.matchAll(/data-analytics=\{?([^}\s>]+)/g)) expect(m[1], f).not.toMatch(/token|cardToken|#/i);
    }
  });
});
