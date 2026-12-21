// card-section (join): the "Your card" website widget writes the hub's drawn pass out as self-contained HTML
// (src/web/app/pages/card/widgetSnapshot.ts). The output is pasted on third-party sites, so whatever the drawn DOM
// holds, the snapshot carries no script, handler, class, foreign URL or markup from a value.
import { describe, expect, it } from 'vitest';
import { parseHTML } from 'linkedom';
import { snapshotCard, widgetImageUrl } from '../../src/web/app/pages/card/widgetSnapshot';
import { joinWidgetCode, joinWidgetLook, type JoinCard } from '../../src/web/app/desk/protoJoin';

const HOSTILE = '<div id="root">'
  + '<span onclick="steal()" class="x" style="color:red">Hi <b>&lt;img src=x onerror=alert(1)&gt;</b></span>'
  + '<script>alert(1)</script><style>body{display:none}</style>'
  + '<img src="javascript:alert(1)"><img src="/brand/logo.png"><img src="http://evil.example/p.png">'
  + '<a href="https://evil.example">x</a><button>b</button><iframe src="https://evil.example"></iframe>'
  + '<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs>'
  + '<rect fill="url(#g)" onload="x()" width="5" height="5" data-day="3" data-evil="1"/>'
  + '<rect fill="url(https://evil.example/#a)" width="5" height="5"/>'
  + '<foreignObject><div>bad</div></foreignObject><use href="https://evil.example/#x"/><use href="#g"/></svg>'
  + '</div>';

/** A computed style that tries to smuggle things in through values. */
const styleOf = () => {
  const v: Record<string, string> = {
    display: 'block', color: 'rgb(1, 2, 3)', 'background-image': 'url(https://evil.example/t.png)',
    'font-family': '"Evil</style><script>"', 'box-shadow': 'expression(alert(1))', fill: 'url("#g")', 'white-space': 'normal',
  };
  return { getPropertyValue: (k: string) => v[k] ?? '', display: 'block', position: 'static', whiteSpace: 'normal', justifySelf: 'auto', overflow: 'visible' } as unknown as CSSStyleDeclaration;
};

describe('widget snapshot (the hub pass as website HTML)', () => {
  const { document } = parseHTML(`<!doctype html><html><body>${HOSTILE}</body></html>`);
  const html = snapshotCard(document.getElementById('root')!, { origin: 'https://perks.example', idPrefix: 't', styleOf, baseline: {} });

  it('keeps no script, handler, class, link, control, frame or foreign object', () => {
    expect(html).not.toMatch(/<script|<style|<iframe|<a[\s>]|<button|foreignObject|<[^>]*\son\w+=|<[^>]*\sclass=|javascript:|expression\(/i);
    expect(html).not.toMatch(/data-evil/);
    expect(html).toContain('data-day="3"');
  });
  it('escapes text: a value that looks like markup stays text', () => {
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toMatch(/<img src=x/);
  });
  it('loads images only from https (made absolute against the join link) and never a foreign url() in styles', () => {
    expect(html).toContain('src="https://perks.example/brand/logo.png"');
    expect(html).not.toMatch(/evil\.example/);
    expect(html).not.toMatch(/background-image/);
  });
  it('keeps local SVG references, prefixed so two widgets on one page never clash', () => {
    expect(html).toContain('id="t-g"');
    expect(html).toMatch(/fill:url\(#t-g\)|fill="url\(#t-g\)"/);
    expect(html).toContain('href="#t-g"');
  });
  it('assigns independent default SVG prefixes and keeps references local', () => {
    const options = { origin: 'https://perks.example', styleOf, baseline: {} };
    const first = snapshotCard(document.getElementById('root')!, options);
    const second = snapshotCard(document.getElementById('root')!, options);
    const firstId = first.match(/id="(hpw[0-9a-f]{16}-g)"/)?.[1];
    const secondId = second.match(/id="(hpw[0-9a-f]{16}-g)"/)?.[1];
    expect(firstId).toBeDefined();
    expect(secondId).toBeDefined();
    expect(firstId).not.toBe(secondId);
    expect(first).toContain(`href="#${firstId}"`);
    expect(second).toContain(`href="#${secondId}"`);
  });
  it('image URLs: https anywhere, http only for a local dev server', () => {
    expect(widgetImageUrl('/a.png', 'https://perks.example')).toBe('https://perks.example/a.png');
    expect(widgetImageUrl('http://evil.example/a.png', 'https://perks.example')).toBeNull();
    expect(widgetImageUrl('/a.png', 'http://localhost:8788')).toBe('http://localhost:8788/a.png');
    expect(widgetImageUrl('data:image/svg+xml,<svg onload=alert(1)>', 'https://perks.example')).toBeNull();
    expect(widgetImageUrl('https://u:p@perks.example/a.png', 'https://perks.example')).toBeNull();
  });
});

describe('"Your card" with the hub pass', () => {
  const card: JoinCard = { name: 'Open Shelf <Books>', reward: 'A free coffee', count: 8, design: { cardColor: '#1F3A2E', stampColor: '#E8B04B' } as JoinCard['design'] };
  const look = joinWidgetLook({ kind: 'stamps', config: { stamps: 8 }, count: 8, reward: 'A free coffee', design: card.design });
  look.cardHtml = '<span style="width:min(100%,370px);margin:0">pass</span>';
  const code = joinWidgetCode('card', 'https://perks.example/j/ABC', card, look);
  it('is the pass, sized like the hub, plus the call to action, on the website link (?src=website)', () => {
    expect(code).toMatch(/^<a href="https:\/\/perks\.example\/j\/ABC\?src=website" target="_blank" rel="noopener noreferrer"/);
    expect(code).toContain('max-width:370px');
    expect(code).toContain('<span aria-hidden="true" style="display:block;max-width:100%"><span style="width:min(100%,370px);margin:0">pass</span></span>');
    expect(code).toContain('Get your card');
    expect(code).not.toMatch(/<img|\/brand\/wallet\/gen/);
  });
});
