import { describe, expect, it } from 'vitest';
import { programmePhone } from '../../src/web/app/desk/protoProgramme';
import { PROTO_SYMBOLS, renderStampArt } from '../../src/shared/proto-card';
import { cardDesign } from '../../src/shared/schemas/design';

describe('etched browser stamp watermarks', () => {
  for (const cardColor of ['#111111', '#F6F4EE']) {
    it(`keeps the mark consistent, subdued and behind the stamps on both Wallet layouts (${cardColor})`, () => {
      const design = cardDesign.parse({ cardColor, pattern: 'rings', symbol: 'heart', watermark: true });
      const base = { kind: 'spin', config: { stamps: 8 }, design, shopName: 'Open Shelf', member: 'Sample Member', mode: 'setup' } as const;
      const apple = programmePhone({ ...base, platform: 'apple' }).artwork;
      const google = programmePhone({ ...base, platform: 'google' }).artwork;
      expect(apple).toEqual(google);
      const etched = apple.match(/<g data-stamp-watermark="symbol"[\s\S]*?<\/svg><\/g><\/g>/)?.[0];
      expect(etched).toContain(PROTO_SYMBOLS.heart);
      expect(etched).toContain('opacity=".25"');
      expect(etched).toMatch(/stroke="#[a-f0-9]{6}"/i);
      expect(etched).not.toContain('<circle');
      expect(apple.indexOf('data-stamp-watermark')).toBeLessThan(apple.indexOf('data-slot="1"'));
    });
  }

  it('keeps initials outlined, uses a quieter logo, and suppresses etching on a photo', () => {
    const design = cardDesign.parse({ watermark: true, stampStyle: 'seal' });
    const data = { shopName: 'Open Shelf', n: 1, count: 8 };
    const initials = renderStampArt({ ...data, design });
    expect(initials).toMatch(/data-stamp-watermark="initials".*<text[^>]+fill="none"[^>]+>OS<\/text>/);
    const logo = renderStampArt({ ...data, design: { ...design, stampStyle: 'logo' }, logoUrl: '/media/ast_preview' });
    expect(logo).toMatch(/data-stamp-watermark="logo".*opacity=".20"><image[^>]+href="\/media\/ast_preview"/);
    expect(renderStampArt({ ...data, design: { ...design, background: 'photo' } })).not.toContain('data-stamp-watermark');
  });
});
