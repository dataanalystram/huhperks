/**
 * React host for the ported card-kind showcase (chatgpt/dist/card-kind.js studioKindChooser + studioKindPaint and its
 * click / keydown / pointer swipe / horizontal wheel handlers). The markup and class names are the prototype's; the
 * faces come from protoKinds.ts. Browsing never changes the card: only the action button does (onUse).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProgramKind } from '../../../shared/schemas/programs';
import type { CardDraft } from '../cardState';
import { useShopZone } from '../shell';
import { sampleCouponIssueDay } from '../../../shared/coupon-calendar';
import { CARD_SAMPLE_MEMBER, kindPosition, protoKindId, studioKindArt, studioKindTypes, type KindCard } from './protoKinds';

export function StudioKindChooser({ drafts, current, onUse, currency }: {
  drafts: Record<ProgramKind, CardDraft>; current: ProgramKind; onUse: (draft: CardDraft) => void;
  currency: string;
}) {
  const total = studioKindTypes.length;
  const couponIssueDay = sampleCouponIssueDay(useShopZone());
  const [index, setIndex] = useState(() => Math.max(0, studioKindTypes.findIndex(([k]) => k === current)));
  const scene = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const ignoreUntil = useRef(0);
  const focusNext = useRef(false);
  const faces = useMemo(() => studioKindTypes.map(([kind], i) => {
    const d = drafts[kind];
    const stamp = drafts.stamps.config as { stamps: number; reward: string };
    const face: KindCard = { name: d.shopName, count: stamp.stamps, reward: stamp.reward,
      design: d.design, logoUrl: d.logoUrl, member: CARD_SAMPLE_MEMBER, config: d.config, currency, couponIssueDay };
    return studioKindArt(face, i);
  }), [drafts, currency, couponIssueDay]);
  const [key, title, description] = studioKindTypes[index]!;
  const mine = key === current;
  const choose = (i: number, focusCard = false) => { focusNext.current = focusCard; setIndex(((i % total) + total) % total); };

  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    scene.current?.querySelector<HTMLElement>(`[data-studio-kind-card="${index}"]`)?.focus({ preventScroll: true });
  }, [index]);

  // A horizontal trackpad gesture advances one card, without trapping vertical page scroll (needs passive: false).
  useEffect(() => {
    const el = scene.current;
    if (!el) return;
    let amount = 0, time = 0, locked = false;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.3) return;
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      if (now - time > 180) { amount = 0; locked = false; }
      time = now;
      if (locked) return;
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1;
      amount += e.deltaX * scale;
      if (Math.abs(amount) >= 50) { locked = true; setIndex((x) => (x + (amount > 0 ? 1 : -1) + total) % total); }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [total]);

  return (
    <div
      className="studio-kind-gallery" role="region" aria-label="Card type carousel" data-kind-selected={protoKindId(key)}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const i = e.key === 'Home' ? 0 : e.key === 'End' ? total - 1 : index + (e.key === 'ArrowRight' ? 1 : -1);
        choose(i, !!(e.target as Element).closest?.('[data-studio-kind-card]'));
      }}
    >
      <p className="studio-kind-deck-intro">Explore nine card types. Browsing won’t change your active card.</p>
      <div
        ref={scene} className="studio-kind-scene" aria-label="Card previews" tabIndex={0}
        onPointerDown={(e) => { if (e.isPrimary && (e.pointerType !== 'mouse' || e.button === 0)) pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; }}
        onPointerCancel={(e) => { if (pointer.current?.id === e.pointerId) pointer.current = null; }}
        onPointerUp={(e) => {
          const t = pointer.current;
          if (!t || t.id !== e.pointerId) return;
          pointer.current = null;
          const dx = e.clientX - t.x, dy = e.clientY - t.y;
          if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.25) { ignoreUntil.current = performance.now() + 350; choose(index + (dx < 0 ? 1 : -1)); }
        }}
      >
        {studioKindTypes.map(([k, t], i) => {
          const d = kindPosition(i, index, total);
          return (
            <button
              key={k} type="button" className="studio-kind-pass" data-studio-kind-card={i} data-kind-type={protoKindId(k)} data-position={String(d)}
              aria-label={`Preview ${t}`} aria-current={d === 0 ? 'true' : undefined} aria-hidden={Math.abs(d) > 2 ? 'true' : 'false'} tabIndex={d === 0 ? 0 : -1}
              onClick={(e) => { if (performance.now() < ignoreUntil.current) { e.preventDefault(); return; } choose(i); }}
              // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: studioKindArt() escapes every shop value (esc) and builds the rest from constants (protoKinds.ts)
              dangerouslySetInnerHTML={{ __html: faces[i]! }}
            />
          );
        })}
      </div>
      <div className="studio-kind-meta">
        <div aria-live="polite" aria-atomic="true">
          <span id="studio-kind-state" className="studio-kind-label">{mine ? 'Your card now' : 'Design preview'}</span>
          <strong id="studio-kind-name">{title}</strong>
          <p id="studio-kind-description">{description}</p>
        </div>
        <div className="studio-kind-nav">
          <button type="button" className="studio-kind-arrow" aria-label="Previous card type" onClick={() => choose(index - 1)}>‹</button>
          <button type="button" className="desk-btn" data-studio-kind-action onClick={() => onUse(drafts[key])}>{mine ? 'Keep this card' : 'Use this card'}</button>
          <button type="button" className="studio-kind-arrow" aria-label="Next card type" onClick={() => choose(index + 1)}>›</button>
        </div>
        <div className="studio-kind-dots" role="group" aria-label="Jump to a card type">
          {studioKindTypes.map(([k, t], i) => (
            <button key={k} type="button" data-studio-kind-dot={i} aria-label={`${t} card`} title={t} aria-pressed={i === index} onClick={() => choose(i)} />
          ))}
        </div>
      </div>
    </div>
  );
}
