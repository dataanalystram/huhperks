import { describe, expect, it } from 'vitest';
import { EMBED_STYLES, embedSnippet } from '../../src/shared/embed';

const base = { joinUrl: 'https://x.test/j/ABC123', shopName: 'Fern <b>"Hair"</b>', cardColor: '#3B1F4A', stampColor: '#D6336C', stamps: 8, reward: 'A free blow-dry', logoUrl: null };
describe('website buttons', () => {
  it('5 read-only styles, each linking to the join page with src=website, in the card colours', () => {
    expect(EMBED_STYLES.map((s) => s[1])).toEqual(['Your card', 'Button', 'Outline', 'Banner', 'Corner']);
    for (const [id] of EMBED_STYLES) {
      const h = embedSnippet(id, base);
      expect(h).toContain('href="https://x.test/j/ABC123?src=website"');
      expect(h).not.toMatch(/<script|javascript:|onerror|onclick/i);
      expect(h).not.toContain('<b>');
      expect(h.includes('#3B1F4A') || h.includes('#D6336C')).toBe(true);
    }
    expect(embedSnippet('card', base)).toContain('8 stamps get you a free blow-dry.');
    expect(embedSnippet('corner', base)).toContain('position:fixed;right:24px;bottom:24px');
    const other = embedSnippet('button', { ...base, stampColor: '#2D6BFF' });
    expect(other).toContain('#2D6BFF');
  });
  it('drops a logo URL that is not plain http(s)', () => {
    expect(embedSnippet('banner', { ...base, logoUrl: 'javascript:alert(1)' })).not.toContain('javascript:');
    expect(embedSnippet('banner', { ...base, logoUrl: 'https://x.test/logo.png' })).toContain('src="https://x.test/logo.png"');
  });
});
