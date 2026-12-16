// Reward Studio: the owner's phone preview must NEVER call the redeem API, send a message or update Wallet.
// The preview is StudioPhone -> RewardFlow -> (MetalCard, Swipe, CelebrationLayer, celebrations.mjs). None of these may
// import the API client or reach the network; the studio page itself only saves its draft and publishes the card.
// (e2e/reward-studio.spec.ts also records every request while the preview is swiped through all six states.)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const PREVIEW = ['src/web/premium/StudioPhone.tsx', 'src/web/premium/RewardFlow.tsx', 'src/web/premium/MetalCard.tsx', 'src/web/premium/Swipe.tsx', 'src/web/premium/CelebrationLayer.tsx', 'src/web/premium/celebrations.mjs'];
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
  it('the studio page talks to two endpoints only: its draft section and the programme publish', () => {
    const src = read('src/web/app/pages/RewardStudio.tsx');
    const calls = [...src.matchAll(/api(?:<[^>]*>)?\(\s*'(GET|PUT|POST|DELETE)',\s*`([^`]+)`/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c).toMatch(/^PUT \/api\/t\/\$\{tid\}\/settings\/reward_studio$/);
    expect(src).toMatch(/publish\(tid, program!, d\)/);
    expect(src).not.toMatch(/card\/redeem|campaigns|automations|wallet|messages/);
  });
  it('analytics attributes never carry a customer card token', () => {
    for (const f of [...PREVIEW, 'src/web/app/pages/RewardStudio.tsx', 'src/web/premium/PremiumReward.tsx']) {
      const src = read(f);
      for (const m of src.matchAll(/data-analytics=\{?([^}\s>]+)/g)) expect(m[1], f).not.toMatch(/token|cardToken|#/i);
    }
  });
});
