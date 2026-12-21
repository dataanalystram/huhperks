/**
 * Posters and stories (/app/poster), design pass 1 (P6): Ram's prototype poster studio (chatgpt/dist poster-studio.js
 * + .css on main 91fe8c2) with real data. Four styles (Arcade with the shop's skating mascot by default, Paper, Your
 * card, Bold), a real paper sheet with a white printer margin, true A4 / A5 print pages (@page in proto.css), a table
 * tent that shows and prints both faces with a fold line, choices saved per shop (settings.poster), and a 1080x1920
 * story image with rings, a logo circle and auto-fitted type. Scan sources stay server-side (/growth).
 */
import { useEffect, useRef, useState } from 'react';
import { A } from '../../lib/router';
import { api } from '../../lib/api';
import { useShop } from '../shell';
import { useApi } from '../ui';
import { Glyph } from '../pass';
import { useQr } from '../../components/cards';
import type { Growth } from './Shop';
import { earnSummary } from '../../../shared/card-model';
import { patternById, photoTone, type CardDesign } from '../../../shared/schemas/design';
import { POSTER_FORMATS, POSTER_STYLES, type Settings } from '../../../shared/schemas/settings';
import { UI } from '../../../shared/ui-ids';
import { brandKind, shopArcadeArt, STAMP_PATHS } from '../desk/brandArt';
import { MerchantBanner } from './MerchantBanner';
import { cardTextInk } from '../desk/studio';
import '../desk/proto.css';
import '../desk/studio.css';
import './poster.css';

type Format = (typeof POSTER_FORMATS)[number];
type Style = (typeof POSTER_STYLES)[number];
type PosterCfg = Settings['poster'];

const FORMAT_LABEL: Record<Format, string> = { a4: 'A4', a5: 'A5', tent: 'Table tent' };
const FORMAT_NOTE: Record<Format, string> = { a4: '210 × 297 mm · portrait', a5: '148 × 210 mm · portrait', tent: 'One A4 sheet · two faces · fold at the centre' };
const STYLE_LABEL: Record<Style, string> = { arcade: 'Arcade', paper: 'Paper', brand: 'Your card', bold: 'Bold' };
const STYLE_NOTE: Record<Style, string> = {
  arcade: 'Full-colour counter art with your skating mascot.',
  paper: 'White paper, dark ink and a quiet border. Best for everyday printers.',
  brand: 'Uses the colours of your loyalty card.',
  bold: 'A high-visibility lime sign for busy counters.',
};
const DEFAULT_HEADLINE = 'Get your stamp card';

/** Prototype hpPosterTheme: fixed palettes for three styles, the card's own colours for "Your card". */
export function posterTheme(style: Style, design: CardDesign): { base: string; ink: string; accent: string } {
  if (style === 'arcade') return { base: '#181330', ink: '#fff5dc', accent: '#d8f746' };
  if (style === 'paper') return { base: '#ffffff', ink: '#151820', accent: '#151820' };
  if (style === 'bold') return { base: '#cafa40', ink: '#192840', accent: '#1e3a58' };
  const base = design.background === 'photo' ? photoTone(design.photo) ?? design.cardColor : patternById(design.pattern).fixed?.base ?? design.cardColor;
  return { base, ink: cardTextInk(base), accent: design.stampColor };
}

function useShopPoster() {
  const { program, shopName } = useShop();
  const rev = program!.revision!;
  const cfg = rev.config as { stamps?: number; reward?: string };
  const stampKind = rev.kind === 'stamps' || rev.kind === 'spin';
  const summary = earnSummary(rev.kind, rev.config);
  const challenge = rev.kind === 'challenge';
  const defaultHeadline = challenge ? 'Join the challenge' : DEFAULT_HEADLINE;
  const defaultLine = stampKind
    ? `Scan with your camera. ${cfg.reward ?? rev.rewardText} after ${cfg.stamps ?? rev.stampsRequired} ${(cfg.stamps ?? rev.stampsRequired) === 1 ? 'stamp' : 'stamps'}.`
    : `Scan with your camera. ${challenge ? summary.big + ' ' : ''}${summary.line}.`;
  return { rev, shopName, defaultLine, defaultHeadline, joinUrl: program!.joinUrl, art: brandKind(rev.design.symbol, rev.placeType) };
}

function PosterFace({ cfg, back }: { cfg: PosterCfg; back?: boolean }) {
  const { rev, shopName, defaultLine, defaultHeadline, joinUrl, art } = useShopPoster();
  const theme = posterTheme(cfg.style, rev.design);
  const headline = cfg.headline.trim() || defaultHeadline;
  const line = cfg.line.trim() || defaultLine;
  const qr = useQr(`${joinUrl}?src=poster`, 216);
  const style = { ['--poster-base' as string]: theme.base, ['--poster-ink' as string]: theme.ink, ['--poster-accent' as string]: theme.accent };
  return (
    <article
      className={`desk-poster hp-poster-sheet${back ? ' hp-poster-fold-back' : ''}`}
      data-size={cfg.format}
      data-style={cfg.style}
      data-hp-id={back ? UI.poster.sheet.back : UI.poster.sheet.front}
      style={style}
      {...(back ? { 'aria-hidden': true } : { 'aria-label': 'Print preview' })}
    >
      {/* shopArcadeArt builds its SVG from constants only (desk/brandArt.ts), never from shop text */}
      <div className="hp-poster-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: shopArcadeArt(art) }} />
      <div className="hp-poster-business"><span>{rev.logoUrl ? <img className="hp-merchant-logo" src={rev.logoUrl} alt="" /> : <Glyph s={rev.design.symbol} />}</span><b>{shopName}</b></div>
      <div className="hp-poster-type">
        <h2 {...(headline.length > 38 ? { 'data-poster-long': '' } : {})}>{headline}</h2>
        <p {...(line.length > 86 ? { 'data-poster-long': '' } : {})}>{line}</p>
      </div>
      <div className="hp-poster-scan">
        {qr ? <img className="desk-qr-real hp-practice-qr" width={216} height={216} alt={back ? '' : 'QR code for your join page'} src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`} /> : <span className="desk-qr-real" />}
        <strong>Scan to join</strong>
      </div>
      <footer><strong>HuhPerks</strong><span>{joinUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span></footer>
    </article>
  );
}

export function PosterPage() {
  const { tid, settings, setSettings, shopName } = useShop();
  const { rev, defaultLine, defaultHeadline, joinUrl, art } = useShopPoster();
  const { data: growth, error: growthError, reload: reloadGrowth } = useApi<Growth>(`/api/t/${tid}/growth`);
  const saved = settings?.poster ?? { format: 'a5', style: 'arcade', headline: '', line: '' };
  const [cfg, setCfg] = useState<PosterCfg>(() => ({ ...saved, headline: saved.headline || defaultHeadline, line: saved.line || defaultLine }));
  const [feedback, setFeedback] = useState('');
  const [storyMsg, setStoryMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);
  const storyUrl = `${joinUrl}?src=story`;
  const heading = useRef<HTMLHeadingElement>(null);
  const [storyPreview, setStoryPreview] = useState('');
  const storyObject = useRef('');
  const storyLink = useRef<HTMLInputElement>(null);
  const host = joinUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  useEffect(() => {
    let stop = false;
    const timeout = setTimeout(() => {
      void storyPng({ cfg, design: rev.design, shopName, logoUrl: rev.logoUrl, art, defaultLine, defaultHeadline, url: storyUrl, host }).then((blob) => {
        if (stop) return;
        const next = URL.createObjectURL(blob);
        if (storyObject.current) URL.revokeObjectURL(storyObject.current);
        storyObject.current = next;
        setStoryPreview(next);
      }).catch(() => { if (!stop) setStoryPreview(''); });
    }, 220);
    return () => { stop = true; clearTimeout(timeout); };
  }, [cfg, rev.design, rev.logoUrl, shopName, art, defaultLine, defaultHeadline, storyUrl, host]);

  useEffect(() => () => {
    if (storyObject.current) URL.revokeObjectURL(storyObject.current);
  }, []);

  // Save choices per shop, a moment after the last change (headline/line equal to the defaults are stored empty).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const value: PosterCfg = { ...cfg, headline: cfg.headline.trim() === defaultHeadline ? '' : cfg.headline, line: cfg.line.trim() === defaultLine ? '' : cfg.line };
      try {
        const r = await api<{ value: PosterCfg }>('PUT', `/api/t/${tid}/settings/poster`, { value });
        if (settings) setSettings({ ...settings, poster: r.value });
        setFeedback('Saved for next time.');
      } catch (e) {
        setFeedback(e instanceof Error ? e.message : 'Your poster could not be saved.');
      }
    }, 700);
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.format, cfg.style, cfg.headline, cfg.line]);

  const set = <K extends keyof PosterCfg>(k: K, v: PosterCfg[K]) => { setFeedback(''); setCfg((x) => ({ ...x, [k]: v })); };

  const downloadStory = async () => {
    setBusy(true);
    setStoryMsg('');
    try {
      const blob = await storyPng({ cfg, design: rev.design, shopName, logoUrl: rev.logoUrl, art, defaultLine, defaultHeadline, url: storyUrl, host });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'huhperks-story-1080x1920.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setStoryMsg('Story image downloaded.');
    } catch {
      setStoryMsg('The story image could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(storyUrl);
      setStoryMsg('Story link copied.');
    } catch {
      storyLink.current?.focus();
      storyLink.current?.select();
      setStoryMsg('Link selected. Copy it from the field.');
    }
  };

  return (
    <div className="hp-desk hp-studio-page hp-poster-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="poster"><div className="desk-content">
        <section className="join-manager join-manager-refined hp-poster-studio" aria-labelledby="hp-poster-title">
          <MerchantBanner title="Posters and stories" id="hp-poster-title" headingRef={heading}
            sub="Print a sign for your counter, share a story, and see how people find your card." />
          <div className="hp-poster-workbench">
            <section className="join-manager-panel hp-poster-tools" aria-labelledby="hp-print-heading">
              <header className="hp-poster-section-head"><span className="hp-poster-kicker">At the counter</span><h2 id="hp-print-heading">Print a sign</h2><p>Choose a format, then make it yours.</p></header>
              <div>
                <strong>Format</strong>
                <div className="hp-poster-choices" role="group" aria-label="Format">
                  {POSTER_FORMATS.map((f) => <button key={f} type="button" data-poster-format={f} data-hp-id={UI.poster.format[f]} aria-pressed={cfg.format === f} onClick={() => set('format', f)}>{FORMAT_LABEL[f]}</button>)}
                </div>
                <small data-poster-format-note>{FORMAT_NOTE[cfg.format]}</small>
              </div>
              <div>
                <strong>Style</strong>
                <div className="hp-poster-choices" role="group" aria-label="Style">
                  {POSTER_STYLES.map((s) => <button key={s} type="button" data-poster-style={s} data-hp-id={UI.poster.style[s]} aria-pressed={cfg.style === s} onClick={() => set('style', s)}><span className="hp-poster-style-key" aria-hidden="true" />{STYLE_LABEL[s]}</button>)}
                </div>
                <small data-poster-style-note>{STYLE_NOTE[cfg.style]}</small>
              </div>
              <label>Headline<input data-poster-field="headline" data-hp-id={UI.poster.field.headline} maxLength={65} value={cfg.headline} onChange={(e) => set('headline', e.target.value.slice(0, 65))} /></label>
              <label>Line under it<textarea rows={2} data-poster-field="line" data-hp-id={UI.poster.field.line} maxLength={135} value={cfg.line} onChange={(e) => set('line', e.target.value.slice(0, 135))} /></label>
              <button type="button" className="desk-btn" data-hp-id={UI.poster.print} onClick={() => window.print()}>Print or save as PDF</button>
              <small>Use actual size (100%) and turn off browser headers and footers.</small>
              <p data-poster-feedback role="status">{feedback}</p>
            </section>
            <div className="hp-poster-stage">
              <div className="hp-poster-stage-head"><strong>Print preview</strong><span>{FORMAT_LABEL[cfg.format]} · {STYLE_LABEL[cfg.style]}</span></div>
              <figure className={`hp-poster-print-area k-poster--${cfg.format}`} data-size={cfg.format} aria-label="Poster preview">
                {cfg.format === 'tent' && <PosterFace cfg={cfg} back />}
                <PosterFace cfg={cfg} />
              </figure>
              {cfg.format === 'tent' && <small className="hp-poster-fold-note">Fold along the dashed line. The top face prints upside down so both sides read the right way up.</small>}
            </div>
          </div>
          <div className="hp-poster-extras">
            <section className="join-manager-panel hp-poster-story" aria-labelledby="hp-story-heading">
              <div className="hp-poster-story-layout">
                <div className="hp-poster-story-art">
                  {storyPreview ? <img src={storyPreview} width={1080} height={1920} alt="Instagram story preview" /> : <span aria-hidden="true">9:16 story</span>}
                </div>
                <div className="hp-poster-story-body">
                  <header className="hp-poster-section-head"><span className="hp-poster-kicker">On social</span><h2 id="hp-story-heading">Instagram story</h2>
                    <p>Download the 1080 × 1920 image and add your join link as a sticker.</p>
                  </header>
                  <div className="hp-poster-story-actions">
                    <button type="button" className="desk-btn" data-poster-story data-hp-id={UI.poster.story.download} disabled={busy} onClick={downloadStory}>{busy ? 'Making your story…' : 'Download story image'}</button>
                    <button type="button" className="desk-btn desk-btn-alt" data-poster-copy data-hp-id={UI.poster.story.copy} onClick={copy}>Copy story link</button>
                  </div>
                  <label className="hp-poster-story-link"><span>Story link</span><input ref={storyLink} readOnly data-hp-id={UI.poster.story.link} value={storyUrl} onFocus={(e) => e.target.select()} /></label>
                  <p data-poster-story-feedback role="status">{storyMsg}</p>
                  {settings?.details.instagram && <small className="hp-poster-instagram">Instagram: {settings.details.instagram}</small>}
                </div>
              </div>
            </section>
            <section className="join-manager-panel hp-poster-sources" aria-labelledby="hp-sources-heading">
              <header className="hp-poster-section-head"><span className="hp-poster-kicker">{growth ? `Last ${growth.days} days` : 'Join activity'}</span><h2 id="hp-sources-heading">Where customers come from</h2>
                <p>See which codes and links people opened and how many joined.</p>
              </header>
              {growth && growth.sources.length > 0 ? (
                <table className="hp-poster-attribution" data-testid="sources-table">
                  <thead><tr><th scope="col">Source</th><th scope="col">Scans</th><th scope="col">Joined</th><th scope="col">Rate</th></tr></thead>
                  <tbody>{growth.sources.map((r) => <tr key={r.source}><th scope="row">{r.label}</th><td>{r.scans}</td><td>{r.joined}</td><td>{r.scans ? `${Math.round((100 * Math.min(r.joined, r.scans)) / r.scans)}%` : '–'}</td></tr>)}</tbody>
                </table>
              ) : <div className="hp-poster-no-sources">
                <strong>{growth ? 'No scans yet' : growthError ? 'Join activity couldn’t load' : 'Loading join activity…'}</strong>
                {growth ? <p>Put up a sign or share the story link. Activity will show here.</p> : growthError && <button type="button" className="desk-btn desk-btn-alt" onClick={() => void reloadGrowth()}>Try again</button>}
              </div>}
            </section>
          </div>
        </section>
      </div></div></div></div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ story image

/** Prototype hpPosterFitText: shrink from `size` until the text fits `maxLines`, then draw it centred. */
export function fitText(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, maxLines: number, size: number, weight: number): number {
  let lines: string[] = [];
  for (; size >= 20; size -= 2) {
    ctx.font = `${weight} ${size}px Figtree, system-ui, sans-serif`;
    lines = [];
    let line = '';
    for (const word of value.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (ctx.measureText(joined).width <= width) { line = joined; continue; }
      if (line) lines.push(line);
      line = '';
      if (ctx.measureText(word).width > width) {
        for (const c of word) {
          if (line && ctx.measureText(line + c).width > width) { lines.push(line); line = ''; }
          line += c;
        }
      } else line = word;
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) break;
  }
  const unit = size * 1.16;
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, x, y + i * unit, width));
  return size;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}

async function storyPng(o: { cfg: PosterCfg; design: CardDesign; shopName: string; logoUrl: string | null; art: string; defaultLine: string; defaultHeadline: string; url: string; host: string }): Promise<Blob> {
  const theme = posterTheme(o.cfg.style, o.design);
  const headline = o.cfg.headline.trim() || o.defaultHeadline, line = o.cfg.line.trim() || o.defaultLine;
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1920;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = theme.base;
  ctx.fillRect(0, 0, 1080, 1920);
  // ten rings, top right, 12% ink
  ctx.globalAlpha = 0.12;
  ctx.lineWidth = 3;
  ctx.strokeStyle = theme.ink;
  for (let r = 95; r <= 505; r += 44) { ctx.beginPath(); ctx.arc(940, 240, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // logo circle: the uploaded logo, else the brand-art glyph in the poster ink
  ctx.beginPath();
  ctx.arc(540, 162, 54, 0, Math.PI * 2);
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  try {
    const mark = o.logoUrl
      ? await loadImage(o.logoUrl)
      : await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 24 24"><g fill="none" stroke="${theme.ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${STAMP_PATHS[o.art] ?? STAMP_PATHS.custom}</g></svg>`)}`);
    const k = 76 / Math.max(mark.naturalWidth, mark.naturalHeight);
    const w = k * mark.naturalWidth, h = k * mark.naturalHeight;
    ctx.save();
    ctx.beginPath();
    ctx.arc(540, 162, 52, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(mark, 540 - w / 2, 162 - h / 2, w, h);
    ctx.restore();
  } catch {
    /* the ring alone still frames the name */
  }
  ctx.fillStyle = theme.ink;
  fitText(ctx, o.shopName, 540, 245, 900, 2, 54, 750);
  fitText(ctx, headline, 540, 500, 890, 3, 102, 850);
  fitText(ctx, line, 540, 910, 820, 3, 40, 550);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(304, 1120, 472, 472, 30);
  ctx.fill();
  const QR = (await import('qrcode')).default;
  const qc = document.createElement('canvas');
  await QR.toCanvas(qc, o.url, { width: 432, margin: 0 });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qc, 324, 1140, 432, 432);
  ctx.fillStyle = theme.ink;
  fitText(ctx, `HuhPerks · ${o.host}`, 540, 1680, 820, 1, 32, 685);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG unavailable'))), 'image/png'));
}
