/**
 * "Buttons for your website" (v3.2, FV parity): read-only HTML snippets a shop pastes into an HTML/Embed block.
 * Self-contained: inline styles only, no script, no external CSS. Every colour comes from the card's own theme
 * (card colour, stamp colour and the ink that reads on each); every word from the shop's card. Each link opens the
 * join page with ?src=website, so joins show as "Your website" on the Posters page.
 */
import { inkOn } from './schemas/design';

export const EMBED_STYLES = [
  ['card', 'Your card'],
  ['button', 'Button'],
  ['outline', 'Outline'],
  ['banner', 'Banner'],
  ['corner', 'Corner'],
] as const;
export type EmbedStyle = (typeof EMBED_STYLES)[number][0];

export interface EmbedInput {
  joinUrl: string;
  shopName: string;
  cardColor: string;
  stampColor: string;
  stamps: number | null; // stamps on a full card (stamp kinds), else null
  reward: string;
  logoUrl: string | null; // absolute https URL, or null for the initial seal
  cta?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const safeUrl = (u: string | null) => (u && /^https?:\/\/[^\s"'<>]+$/.test(u) ? u : null);

export function embedSnippet(style: EmbedStyle, i: EmbedInput): string {
  const href = esc(`${i.joinUrl}${i.joinUrl.includes('?') ? '&' : '?'}src=website`);
  const card = i.cardColor, stamp = i.stampColor, ink = inkOn(card), stampInk = inkOn(stamp);
  const name = esc(i.shopName);
  const cta = esc(i.cta ?? 'Get our stamp card');
  const font = 'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
  const logo = safeUrl(i.logoUrl);
  const seal = (px: number) =>
    logo
      ? `<img src="${esc(logo)}" alt="" width="${px}" height="${px}" style="width:${px}px;height:${px}px;border-radius:50%;object-fit:cover;background:${stamp};flex:none">`
      : `<span style="width:${px}px;height:${px}px;border-radius:50%;background:${stamp};color:${stampInk};display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:${Math.round(px * 0.45)}px;flex:none">${esc((i.shopName.trim()[0] ?? '?').toUpperCase())}</span>`;
  const line = i.stamps ? `${i.stamps} stamps get you ${esc(i.reward.charAt(0).toLowerCase() + i.reward.slice(1))}.` : esc(i.reward);
  switch (style) {
    case 'card': {
      const n = Math.min(i.stamps ?? 0, 12);
      const dots = Array.from({ length: n }, (_, k) => `<span style="width:22px;height:22px;border-radius:50%;border:2px solid ${stamp};${k === 0 ? `background:${stamp};` : ''}display:inline-block"></span>`).join('');
      return `<a href="${href}" target="_blank" rel="noopener" style="display:inline-flex;flex-direction:column;gap:12px;width:340px;max-width:100%;box-sizing:border-box;padding:20px;border-radius:20px;background:${card};color:${ink};text-decoration:none;${font}"><span style="display:flex;align-items:center;gap:10px;font-weight:800;font-size:17px">${seal(36)}${name}</span>${n ? `<span style="display:flex;flex-wrap:wrap;gap:6px">${dots}</span>` : ''}<span style="font-size:14px;opacity:.85">${line}</span><span style="align-self:flex-start;padding:10px 16px;border-radius:999px;background:${stamp};color:${stampInk};font-weight:800;font-size:14px">${cta}</span></a>`;
    }
    case 'button':
      return `<a href="${href}" target="_blank" rel="noopener" style="display:inline-block;padding:14px 22px;border-radius:999px;background:${stamp};color:${stampInk};font-weight:800;font-size:16px;text-decoration:none;${font}">${cta}</a>`;
    case 'outline':
      return `<a href="${href}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:12px 20px;border-radius:999px;border:2px solid ${card};color:${card === '#FFFFFF' ? '#111111' : card};background:transparent;font-weight:800;font-size:16px;text-decoration:none;${font}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 14h2"/></svg>${cta}</a>`;
    case 'banner':
      return `<a href="${href}" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:14px;width:100%;box-sizing:border-box;padding:14px 18px;border-radius:16px;background:${card};color:${ink};text-decoration:none;${font}">${seal(46)}<span style="flex:1;min-width:0"><strong style="display:block;font-size:16px">${name}</strong><span style="font-size:14px;opacity:.85">${line}</span></span><span style="padding:10px 16px;border-radius:999px;background:${stamp};color:${stampInk};font-weight:800;font-size:14px;white-space:nowrap">${cta}</span></a>`;
    case 'corner':
      return `<a href="${href}" target="_blank" rel="noopener" style="position:fixed;right:24px;bottom:24px;z-index:2147483000;display:inline-flex;align-items:center;gap:10px;padding:10px 16px 10px 10px;border-radius:999px;background:${card};color:${ink};box-shadow:0 8px 24px rgba(0,0,0,.25);font-weight:800;font-size:15px;text-decoration:none;${font}">${seal(36)}${cta}</a>`;
  }
}
