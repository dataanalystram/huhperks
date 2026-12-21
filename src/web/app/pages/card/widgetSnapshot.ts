/**
 * "Your card" website widget (card spec §4.3, owner decision 2026-12-19): the card on the shop's website must look
 * like the hub's card (/app/card). The hub draws the ported pass (protoProgramme.ts programmeWallet, studio.tsx
 * studioFrameParts) with the app's CSS; a website can't load that CSS or run React. So the editor draws the SAME
 * pass offscreen (HubPass) and this module turns the drawn element into self-contained HTML: every element's
 * computed style written inline, no class, no script, no external CSS.
 *
 * Safety (the output is pasted on third-party sites and shown in a sandboxed iframe):
 *   - tags: HTML elements all become <span> (display comes from the computed style); SVG keeps an allow-list of
 *     drawing elements; anything else (script, style, foreignObject, iframe, a, button, input, details …) is dropped
 *   - attributes: an allow-list only (SVG geometry and paint, aria-hidden, a few data-* markers with word values);
 *     never on*, class, style from the source
 *   - text and attribute values are escaped; url() only as a local #id reference (ids get a per-snapshot prefix)
 *   - images: only https: (or local http for a dev server) absolute URLs, made absolute against the join link's origin
 *   - style values: no url(…) except local #ids, no expression/javascript, no `<`, `>` or quotes
 */

const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'use', 'title']);
const DROP_TAGS = new Set(['script', 'style', 'link', 'meta', 'iframe', 'object', 'embed', 'foreignobject', 'template', 'noscript', 'button', 'input', 'select', 'textarea', 'details', 'summary', 'form', 'video', 'audio', 'canvas', 'a']);
const SVG_ATTRS = new Set(['viewBox', 'preserveAspectRatio', 'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'width', 'height', 'points', 'transform',
  'fill', 'stroke', 'stroke-width', 'stroke-opacity', 'fill-opacity', 'opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
  'fill-rule', 'clip-rule', 'text-anchor', 'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'letter-spacing', 'offset', 'stop-color', 'stop-opacity',
  'gradientUnits', 'gradientTransform', 'patternUnits', 'patternContentUnits', 'patternTransform', 'clipPathUnits', 'maskUnits', 'maskContentUnits', 'spreadMethod',
  'id', 'clip-path', 'mask', 'href', 'xlink:href', 'vector-effect', 'paint-order', 'textLength', 'lengthAdjust', 'dx', 'dy', 'rotate', 'aria-hidden']);

/** HTML boxes: everything that draws the pass. Inherited ones are written only where they change. */
const BOX_PROPS = ['display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'box-sizing', 'float', 'clear',
  'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
  'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip', 'background-origin',
  'box-shadow', 'opacity', 'transform', 'transform-origin', 'filter', 'backdrop-filter', 'mix-blend-mode', 'isolation', 'overflow-x', 'overflow-y', 'clip-path',
  'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'order', 'justify-content', 'align-items', 'align-content', 'align-self', 'justify-items', 'justify-self',
  'grid-template-columns', 'grid-template-rows', 'grid-template-areas', 'grid-auto-flow', 'grid-auto-columns', 'grid-auto-rows', 'grid-column-start', 'grid-column-end', 'grid-row-start', 'grid-row-end',
  'row-gap', 'column-gap', 'vertical-align', 'text-overflow', 'text-decoration-line', 'text-decoration-color', 'text-decoration-style', 'text-shadow',
  'min-width', 'max-width', 'min-height', 'max-height', 'object-fit', 'object-position', 'aspect-ratio', '-webkit-line-clamp', '-webkit-box-orient', 'outline-style'];
const INHERITED = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant-numeric', 'font-feature-settings', 'line-height', 'letter-spacing', 'word-spacing',
  'text-transform', 'text-align', 'white-space', 'overflow-wrap', 'word-break', 'hyphens', 'visibility', 'text-rendering', '-webkit-font-smoothing', 'font-kerning', 'direction'];
const SVG_PAINT = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity',
  'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'visibility', 'stop-color', 'stop-opacity', 'transform', 'transform-origin', 'paint-order'];
const SVG_GEOMETRY = ['x', 'y', 'width', 'height', 'r', 'rx', 'ry', 'cx', 'cy'];
const BLOCKY = /^(block|flex|grid|inline-block|inline-flex|inline-grid|list-item|flow-root|table|-webkit-box)$/;

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s: string) => escText(s).replace(/"/g, '&quot;');

/** A style value we are willing to write: no markup, no quotes that could end the attribute, url() only to a local id. */
function safeValue(v: string, ids: Map<string, string>): string | null {
  if (/[<>]|expression\(|javascript:|@import|\\/i.test(v)) return null;
  let bad = false;
  const out = v.replace(/url\(\s*(["']?)([^"')]*)\1\s*\)/gi, (_m, _q, u: string) => {
    const id = u.startsWith('#') ? ids.get(u.slice(1)) : undefined;
    if (!id) { bad = true; return ''; }
    return `url(#${id})`;
  });
  if (bad) return null;
  return out.replace(/"/g, "'");
}

/** The image URL a website may load: absolute, https: (or a local dev server over http). */
export function widgetImageUrl(src: string, origin: string): string | null {
  try {
    const u = new URL(src, origin);
    if (u.username || u.password) return null;
    if (u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) return u.href;
  } catch { /* not a URL */ }
  return null;
}

/** UA defaults for a bare <span> (a clean document: none of the app's CSS). */
let baselineCache: Record<string, string> | null = null;
function baseline(): Record<string, string> {
  if (baselineCache) return baselineCache;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const out: Record<string, string> = {};
  try {
    const doc = frame.contentDocument!;
    const span = doc.createElement('span');
    doc.body.appendChild(span);
    const cs = frame.contentWindow!.getComputedStyle(span);
    for (const k of BOX_PROPS) out[k] = cs.getPropertyValue(k);
  } finally { frame.remove(); }
  baselineCache = out;
  return out;
}

export interface SnapshotOptions {
  /** the join link's origin: relative image URLs become absolute against it */
  origin: string;
  /** leave these elements out (e.g. the sample QR) */
  skip?: (el: Element) => boolean;
  /** an id prefix that makes this snapshot's SVG ids unique on the host page */
  idPrefix?: string;
  /** tests: the computed style source and the bare-span baseline (the browser's by default) */
  styleOf?: (el: Element) => CSSStyleDeclaration;
  baseline?: Record<string, string>;
}
const SVG_NS = 'http://www.w3.org/2000/svg';
const rectOf = (el: Element) => (typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { width: 0, height: 0 });

/**
 * Self-contained HTML for `root` as it is drawn now. The root keeps its drawn width (the pass is a fixed-width card,
 * like the hub's); boxes keep their drawn widths so text wraps where it wraps in the app.
 */
export function snapshotCard(root: Element, o: SnapshotOptions): string {
  const base = o.baseline ?? baseline();
  const getComputedStyle = o.styleOf ?? ((el: Element) => window.getComputedStyle(el));
  const prefix = o.idPrefix ?? `hpw${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  const ids = new Map<string, string>();
  for (const el of [root, ...root.querySelectorAll('[id]')]) if (el.id && el.namespaceURI === SVG_NS) ids.set(el.id, `${prefix}-${el.id.replace(/[^A-Za-z0-9_-]/g, '')}`);

  const walk = (el: Element, parent: CSSStyleDeclaration | null, isRoot: boolean): string => {
    const tag = el.tagName.toLowerCase();
    if (DROP_TAGS.has(tag) || o.skip?.(el)) return '';
    const cs = getComputedStyle(el);
    if (cs.display === 'none') return '';
    const svg = el.namespaceURI === SVG_NS;
    if (svg && !SVG_TAGS.has(tag)) return '';
    const decl: string[] = [];
    const put = (k: string, v: string) => { const s = safeValue(v, ids); if (s != null && s !== '') decl.push(`${k}:${s}`); };
    let attrs = '';
    // harmless data-* markers (layout, day numbers) stay so the drawing can be inspected; never classes (a host
    // site's CSS could match them) and only short word values
    for (const a of Array.from(el.attributes)) if (/^data-(challenge-[a-z-]+|day|layout|kind|stamp-[a-z-]+|state)$/.test(a.name) && /^[\w .:-]{0,40}$/.test(a.value)) attrs += ` ${a.name}="${escAttr(a.value)}"`;
    if (svg) {
      for (const a of Array.from(el.attributes)) {
        if (!SVG_ATTRS.has(a.name)) continue;
        let v = a.value;
        if (a.name === 'id') { v = ids.get(v) ?? ''; if (!v) continue; }
        else if (a.name === 'href' || a.name === 'xlink:href') { const id = v.startsWith('#') ? ids.get(v.slice(1)) : undefined; if (!id) continue; v = `#${id}`; }
        else { const s = safeValue(v, ids); if (s == null) continue; v = s; }
        attrs += ` ${a.name === 'xlink:href' ? 'href' : a.name}="${escAttr(v)}"`;
      }
      for (const k of SVG_PAINT) {
        const v = cs.getPropertyValue(k);
        if (!v || (parent && parent.getPropertyValue(k) === v && k !== 'transform' && k !== 'opacity')) continue;
        if ((k === 'transform' && v === 'none') || (k === 'opacity' && v === '1') || k === 'transform-origin' && cs.getPropertyValue('transform') === 'none') continue;
        put(k, v);
      }
      if (tag === 'svg') { const w = sized(el, cs, getComputedStyle); put('width', w); put('height', w.endsWith('%') && el.hasAttribute('viewBox') ? 'auto' : `${rectOf(el).height}px`); put('display', cs.display); put('overflow', cs.overflow); if (cs.position !== 'static') { for (const k of ['position', 'top', 'right', 'bottom', 'left', 'z-index']) put(k, cs.getPropertyValue(k)); } for (const k of ['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'vertical-align', 'flex-shrink', 'max-width']) if (cs.getPropertyValue(k) !== base[k]) put(k, cs.getPropertyValue(k)); }
      else for (const k of SVG_GEOMETRY) if (!el.hasAttribute(k)) { const v = cs.getPropertyValue(k); if (v && v !== 'auto' && v !== '0px') put(k, v); }
    } else if (tag === 'img') {
      const src = widgetImageUrl((el as HTMLImageElement).getAttribute('src') ?? '', o.origin);
      if (!src) return '';
      attrs = ` src="${escAttr(src)}" alt=""`;
      const r = rectOf(el), s = scaleOf(el);
      put('width', `${r.width / s}px`); put('height', `${r.height / s}px`);
      for (const k of BOX_PROPS) { const side = /^border-(top|right|bottom|left)-width$/.exec(k)?.[1]; if (k !== 'display' && (cs.getPropertyValue(k) !== base[k] || (side && cs.getPropertyValue(`border-${side}-style`) !== 'none'))) put(k, cs.getPropertyValue(k)); }
      put('display', cs.display === 'inline' ? 'inline-block' : cs.display);
      return `<img${attrs} style="${decl.join(';')}">`;
    } else {
      for (const k of BOX_PROPS) {
        const v = cs.getPropertyValue(k);
        if (isRoot && /^margin-/.test(k)) continue;
        // heights follow the content: the pass is drawn without its QR, so boxes sized for it (min-height, px row
        // tracks resolved from auto) would leave a gap
        if (k === 'min-height' || k === 'grid-template-rows' || k === 'grid-auto-rows' || ((k === 'min-width' || k === 'max-height') && v === 'auto')) continue;
        // a side with a border style always gets its width (a reset's `0 solid` would otherwise draw medium borders)
        const side = /^border-(top|right|bottom|left)-width$/.exec(k)?.[1];
        if (side && cs.getPropertyValue(`border-${side}-style`) !== 'none') { put(k, v); continue; }
        if (k === 'grid-template-columns' && /^[\d.]+px( [\d.]+px)*$/.test(v)) { put(k, v.split(' ').map((t) => `minmax(0,${parseFloat(t)}fr)`).join(' ')); continue; }
        if (v !== base[k] || k === 'display' || k === 'box-sizing') put(k, v);
      }
      for (const k of INHERITED) { const v = cs.getPropertyValue(k); if (isRoot || !parent || parent.getPropertyValue(k) !== v) put(k, v); }
      // boxes keep their drawn width so text wraps where it wraps in the app; a box holding text itself sizes to its
      // text (as in the app), so a rounding hair never wraps a label
      const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent?.trim());
      // a one-word label ("STAMPS", "DAY") never breaks mid-word when the pass scales down
      if (ownText && !/\s/.test((el.textContent ?? '').trim()) && cs.whiteSpace === 'normal') put('white-space', 'nowrap');
      if (isRoot) decl.push(`width:min(100%,${Math.round(rectOf(el).width * 100) / 100}px)`, 'margin:0');
      else if (BLOCKY.test(cs.display) && !ownText) {
        const w = sized(el, cs, getComputedStyle);
        put('width', w);
        // a fixed-size piece (seal, stamp, icon) keeps its shape when a narrow website column squeezes the row
        if (w.endsWith('px') && /flex/.test(getComputedStyle(el.parentElement ?? el).display)) put('flex-shrink', '0');
        if (w.endsWith('px') && !el.textContent?.trim()) put('height', `${Math.round((rectOf(el).height / scaleOf(el)) * 100) / 100}px`);
      }
    }
    const inner = Array.from(el.childNodes).map((n) => n.nodeType === 3 ? escText(n.textContent ?? '') : n.nodeType === 1 ? walk(n as Element, cs, false) : '').join('');
    const outTag = svg ? (tag === 'lineargradient' ? 'linearGradient' : tag === 'radialgradient' ? 'radialGradient' : tag === 'clippath' ? 'clipPath' : tag) : 'span';
    const ns = tag === 'svg' ? ' xmlns="http://www.w3.org/2000/svg"' : '';
    return `<${outTag}${ns}${attrs}${decl.length ? ` style="${escAttr(decl.join(';'))}"` : ''}>${inner}</${outTag}>`;
  };
  return walk(root, null, true);
}

/**
 * A box's width in the snapshot: big boxes (120 px and up) as a share of their parent's content box, so the whole
 * pass scales down with the root (min(100%, its drawn width)) on a narrow website column; small ones (icons, seals,
 * stamps) keep their drawn px.
 */
function sized(el: Element, cs: CSSStyleDeclaration, styleOf: (el: Element) => CSSStyleDeclaration = (e) => window.getComputedStyle(e)): string {
  const w = rectOf(el).width;
  const parent = el.parentElement;
  if (w >= 120 && parent) {
    const pc = styleOf(parent);
    // a grid item's % resolves against its grid area (already proportional): let it fill the area as it does in the app
    if (/grid/.test(pc.display) && cs.position !== 'absolute' && /^(normal|stretch|auto)$/.test(cs.justifySelf)) return 'auto';
    const n = (k: string) => parseFloat(pc.getPropertyValue(k)) || 0;
    const abs = cs.position === 'absolute';
    const inner = rectOf(parent).width - n('border-left-width') - n('border-right-width') - (abs ? 0 : n('padding-left') + n('padding-right'));
    if (inner > 0) return `${Math.round((w / inner) * 10000) / 100}%`;
  }
  return `${Math.round(w * 100) / 100}px`;
}

/** The element's drawn scale (an ancestor may scale the pass to fit; the snapshot keeps the unscaled size). */
function scaleOf(el: Element): number {
  const h = el as HTMLElement;
  const w = (h.offsetWidth ?? 0) || 0;
  const r = rectOf(el).width;
  return w > 0 && r > 0 ? r / w : 1;
}
