/**
 * Card hub (/app/card) and the card designer (/app/card/design?part=…): sticky live pass preview with
 * Apple/Google toggle and "Publish changes" while dirty; setting tiles per kind open one focused part at
 * a time with Done / "Next: …" chaining; the kind picker is a coverflow of live previews of all 8 kinds.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { useCurrency, useShop } from '../shell';
import { Field, Icon, Options, Seg, Slider, Status, Switch, plural, useApi, useSaver } from '../ui';
import { Glyph, Pass, PrizeWheel, MiniQr, SYMBOL_LABEL, CardArt, SYMBOLS } from '../pass';
import { useQr } from '../../components/cards';
import { effectName } from './CardPages';
import { CARD_DESIGN_PATH, draftFrom, keepDraft, keptDraft, kindDefaults, presetDesign, publish, uploadLogo, type CardDraft } from '../cardState';
import { KIND_META, KIND_ORDER, PARTS, PART_LABEL, earnSummary, fillPlaceholders, partValue, placeById, euro, type PartId } from '../../../shared/card-model';
import { BACKGROUNDS, CARD_SWATCHES, PATTERNS, PATTERN_LABELS, PHOTOS, PHOTO_LABELS, inkOn, patternById, photoThumbUrl, photoUrl, PRESETS, STAMP_SWATCHES, STAMP_SYMBOLS, type CardDesign } from '../../../shared/schemas/design';
import { MAX_CARD_STAMPS, MIN_CARD_STAMPS, prizeChances, type KindConfig, type ProgramKind } from '../../../shared/schemas/programs';
import { dominantColours, logoPairs } from '../../../shared/logoColours';
import { programTitle } from '../../../shared/wallet-rules';
import { StudioFrame, StampStage, bentoSummary, TILE_KEY } from '../desk/studio';
import { StudioKindChooser } from '../desk/KindChooser';
import { LiveCardArtwork, ProgrammeFrame } from '../desk/ProgrammeFrame';
import { ProgrammeScope } from '../desk/ProgrammeScope';
import { isProgrammeKind } from '../desk/protoProgramme';
import { sampleFilled } from '../../../shared/card-scene';
import { FitBox } from '../fit';
import { cardInitials, protoPassTitle } from '../../../shared/proto-card';
import { UI } from '../../../shared/ui-ids';
import { usePreviewPlatform } from '../previewPlatform';
import '../desk/proto.css';
import '../desk/studio.css';
import './hub-platform.css';
import './card-editor-preview.css';

/** Who a studio sample face shows (prototype hpPracticeMember): the shop's most recent customer, else a sample member. */
interface SampleRow { name: string | null; code: string }
export function useSampleMember(tid: string): { name: string; code: string } {
  const list = useApi<{ members: SampleRow[] }>(`/api/t/${tid}/members?status=everyone`);
  const m = list.data?.members?.[0];
  return m ? { name: m.name || `Card ${m.code.slice(-4)}`, code: m.code } : { name: 'Sample member', code: 'HP-SAMPLE' };
}

/** The member line on a programme phone (prototype "Ram (sample)"): the shop's latest customer, marked as a sample. */
export const sampleName = (who: { name: string; code: string }) => (who.code === 'HP-SAMPLE' ? who.name : `${who.name} (sample)`);

// ================================================================== hub
/** Fit the complete Apple face to the actual desktop space, including longer programme faces.
 * Phones and landscape retain natural page scrolling rather than shrinking the text. */
function HubAppleFit({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outer = box.current;
    const inner = face.current;
    const stage = outer?.parentElement;
    if (!outer || !inner || !stage) return;
    const desktop = matchMedia('(min-width: 851px) and (min-height: 680px)');
    const measure = () => {
      const height = inner.offsetHeight;
      const top = outer.getBoundingClientRect().top + window.scrollY;
      const style = getComputedStyle(stage);
      const caption = outer.nextElementSibling?.getBoundingClientRect().height ?? 0;
      const footer = caption + (parseFloat(style.rowGap) || 0) + (parseFloat(style.paddingBottom) || 0) + 8;
      const room = document.documentElement.clientHeight - top - footer;
      const scale = desktop.matches && height > 0 ? Math.max(.72, Math.min(1, room / height)) : 1;
      outer.style.height = scale < 1 ? `${Math.ceil(height * scale)}px` : '';
      inner.style.transform = scale < 1 ? `scale(${scale})` : '';
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    if (outer.previousElementSibling) observer.observe(outer.previousElementSibling);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return <div ref={box} className="card-hub-apple-fit"><div ref={face} className="card-hub-apple-fit-face">{children}</div></div>;
}

/** Keep the device still; only its own screen moves. Native wheel/touch/keyboard scrolling stays available. */
function HubGooglePreview({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLElement | null>(null);
  const [position, setPosition] = useState<'fits' | 'more' | 'end'>('fits');

  useLayoutEffect(() => {
    const screen = box.current?.querySelector<HTMLElement>('.wallet-google-viewport');
    if (!screen) return;
    viewport.current = screen;
    const update = () => {
      const remaining = screen.scrollHeight - screen.clientHeight;
      setPosition(remaining <= 2 ? 'fits' : remaining - screen.scrollTop <= 2 ? 'end' : 'more');
    };
    screen.id = 'card-hub-google-screen';
    update();
    const observer = new ResizeObserver(update);
    observer.observe(screen);
    Array.from(screen.children).forEach(child => observer.observe(child));
    screen.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      screen.removeEventListener('scroll', update);
      viewport.current = null;
    };
  }, [children]);

  function scrollPreview() {
    const screen = viewport.current;
    if (!screen) return;
    screen.scrollTo({
      top: position === 'end' ? 0 : screen.scrollHeight - screen.clientHeight,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  return <>
    <div ref={box} className="card-hub-google-stage">{children}</div>
    <div className="card-hub-google-footer">
      <small>Sample only · Not scannable</small>
      {position !== 'fits' && <button type="button" className="card-hub-scroll"
        data-scroll-direction={position === 'end' ? 'up' : 'down'}
        aria-controls="card-hub-google-screen" onClick={scrollPreview}>
        {position === 'end' ? 'Back to top' : 'Scroll for details'}
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>}
    </div>
  </>;
}

export function CardHubPage() {
  const { tid, program, shopName } = useShop();
  const rev = program!.revision!;
  const nums = useApi<{ cards: number; inWalletPct: number }>(`/api/t/${tid}/numbers?days=30`);
  const cards = nums.data?.cards ?? 0;
  const inWallet = Math.round((cards * (nums.data?.inWalletPct ?? 0)) / 100);
  const earn = earnSummary(rev.kind, rev.config);
  const cfg = rev.config as any;
  const reward = cfg.reward ?? cfg.line ?? rev.rewardText;
  const stampKind = rev.kind === 'stamps' || rev.kind === 'spin';
  const total = stampKind ? (cfg.stamps as number) : 1;
  const n = stampKind ? sampleFilled(total) : 0;
  const effect = cfg.moment?.effect as string | undefined;
  const qr = useQr(program!.joinUrl, 216);
  const who = useSampleMember(tid);
  const [wallet, setWallet] = usePreviewPlatform();
  const arrow = <small aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l8-8M6 4h6v6" /></svg></small>;
  const preview = rev.kind === 'stamps' || !isProgrammeKind(rev.kind) ? (
            <StudioFrame
              platform={wallet}
              kind={rev.kind}
              design={rev.design}
              shopName={shopName}
              title={protoPassTitle(shopName, rev.kind, rev.design.cardName)}
              inStudio={wallet === 'google'}
              reward={reward}
              rule={earn.line}
              logoUrl={rev.logoUrl}
              n={n}
              count={total}
              member={who.name}
              code={who.code}
            />
            ) : (
              // every other kind: the ported programme phone, as the prototype's setup stepper draws it, on the remembered Wallet
              <ProgrammeScope kind={rev.kind} variant="hub">
                <ProgrammeFrame kind={rev.kind} config={rev.config} design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} member={sampleName(who)} platform={wallet} mode="setup" />
              </ProgrammeScope>
            );
  return (
    <div className="hp-desk hp-studio-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <section className="card-hub" aria-label="Your card overview" data-hub-wallet={wallet}>
          <div className="card-hub-preview studio-workspace">
            <div className="card-hub-toolbar">
              <div className="card-hub-intro">
                <h1 tabIndex={-1}>Your card</h1>
                <p>{nums.data ? `${plural(cards, 'person has', 'people have')} it, ${inWallet} in their Wallet.` : '\u00a0'}</p>
              </div>
              <div className="card-hub-platform" role="group" aria-label="Wallet preview" data-hp-id={UI.previewPlatform.hubGroup}>
                {(['apple', 'google'] as const).map((k) => (
                  <button key={k} type="button" data-hub-preview={k} aria-label={k === 'apple' ? 'Apple Wallet' : 'Google Wallet'} aria-pressed={wallet === k} onClick={() => setWallet(k)} data-hp-id={k === 'apple' ? UI.previewPlatform.hubApple : UI.previewPlatform.hubGoogle}>
                    {k === 'apple' ? 'Apple' : 'Google'}
                  </button>
                ))}
              </div>
            </div>
            {wallet === 'apple' ? <>
              <HubAppleFit>{preview}</HubAppleFit>
              <small>Sample only · Not scannable</small>
            </> : <HubGooglePreview>{preview}</HubGooglePreview>}
          </div>
          <div className="card-hub-actions">
            <A className="card-hub-tile" data-hub-tile="design" href="/app/card/design"><span>Change your card</span><strong>{shopName}</strong><span className="hub-seal" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[rev.design.symbol]}</svg></span>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="earn" href="/app/programs"><span>What they earn</span><div className="hub-earn-summary"><strong>{earn.big}</strong><span>{rev.kind === 'stamps' ? `${total === 1 ? 'stamp' : 'stamps'} · ${reward}` : earn.line}</span></div>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="full" href="/app/reward"><span>When it’s full</span><strong>{stampKind ? effectName(effect) : 'Reward moment'}</strong><span className="hub-art" aria-hidden="true">✷</span>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="join" href="/app/join-page"><span>The page they join on</span><strong>Join link, buttons and preview</strong><span className="hub-art" aria-hidden="true">✷</span>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="print" href="/app/poster"><span>Print the code</span><strong>Counter sign and poster</strong><span className="hub-qr" aria-hidden="true">{qr && <img className="hp-practice-qr" width={216} height={216} alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`} />}</span>{arrow}</A>
          </div>
        </section>
      </div></div></div></div>
    </div>
  );
}

// ================================================================== designer
export function DesignPage() {
  const { tid, program, setProgram } = useShop();
  const rev = program!.revision!;
  const { search, path } = useLocation();
  // v5: each part has its own URL (/app/card/design/stamps); the older ?part= links keep working.
  const part = ((path.match(/^\/app\/card\/design\/([a-z]+)$/)?.[1] ?? search.get('part')) as PartId | null) ?? null;
  // design-2: pick up an unpublished draft the setup stepper left for this shop (same tab)
  const [d, setD] = useState<CardDraft>(() => keptDraft(tid) ?? draftFrom(rev));
  const saved = useMemo(() => JSON.stringify(draftFrom(rev)), [rev]);
  const dirty = JSON.stringify(d) !== saved;
  const [wallet, setWallet] = usePreviewPlatform();
  const [stage, setStage] = useState<'auto' | 'empty' | 'mid' | 'full' | `n${number}`>('auto');
  const saver = useSaver();
  const nums = useApi<{ cards: number }>(`/api/t/${tid}/numbers?days=30`);
  const cards = nums.data?.cards ?? 0;
  const heading = useRef<HTMLHeadingElement>(null);
  const who = useSampleMember(tid);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    addEventListener('beforeunload', h);
    return () => removeEventListener('beforeunload', h);
  }, [dirty]);
  useEffect(() => {
    heading.current?.focus();
  }, [part]);

  // design-2: every kind but Stamps sets up through the stepper; the draft travels with it (sessionStorage)
  const toSetup = (k: ProgramKind, x: CardDraft, step?: string) => { keepDraft(tid, x); navigate(`/app/card/setup/${k}${step ? `/${step}` : ''}`); };
  const open = (p: PartId | null) => (p && p !== 'kind' && d.kind !== 'stamps' ? toSetup(d.kind, d, p) : navigate(`/app/card/design${p ? `/${p}` : ''}`, { replace: false }));
  const parts = PARTS[d.kind];
  const set = (fn: (x: CardDraft) => CardDraft) => {
    saver.setStatus(null);
    setD((x) => fn(structuredClone(x)));
  };
  const cfg = d.config as any;
  const stampKind = d.kind === 'stamps' || d.kind === 'spin';
  const partFilled = part === 'reward' && stampKind ? cfg.stamps - 1 : part === 'gift' && cfg.gift?.on ? cfg.gift.atStamp ?? Math.round(cfg.stamps / 2) : undefined;
  // Preview at a chosen balance: empty, halfway or full (the reward-ready state); "auto" follows the part being edited.
  const partSample = stampKind && stage !== 'auto' ? (stage === 'empty' ? 0 : stage === 'full' ? cfg.stamps : stage === 'mid' ? Math.floor(cfg.stamps / 2) : Math.min(cfg.stamps, Number(stage.slice(1)))) : partFilled;

  const doPublish = () =>
    saver.run(async () => {
      const p = await publish(tid, program!, d);
      setProgram(p);
      keepDraft(tid, null);
      setD(draftFrom(p.revision!));
    }, 'Published. Cards in Wallets update within a few minutes.');
  /** Done (every part): publish what is set (parts never opened keep their defaults) and return to the designer overview. */
  const doDone = async () => {
    if (!dirty) { keepDraft(tid, null); navigate(CARD_DESIGN_PATH); return; }
    const ok = await saver.run(async () => {
      const p = await publish(tid, program!, d);
      setProgram(p);
      keepDraft(tid, null);
      setD(draftFrom(p.revision!));
    }, 'Published. Cards in Wallets update within a few minutes.');
    if (ok) navigate(CARD_DESIGN_PATH);
  };

  const useKind = (k: ProgramKind) => {
    toSetup(k, k === d.kind ? d : { ...d, kind: k, config: kindDefaults(k, d.placeType, d) });
  };

  const idx = part ? parts.indexOf(part) : -1;
  const next = idx >= 0 && idx < parts.length - 1 ? parts[idx + 1]! : null;
  const shopLabel = d.shopName || rev.shopName;
  const total = stampKind ? (cfg.stamps as number) : null;
  // Tap a stamp to preview a balance (sample only, nothing is stamped); otherwise follow the part being edited.
  const shown = stampKind ? Math.min(total!, partSample ?? sampleFilled(total!)) : 0;
  const tapSlot = (tap: number) => { const n = tap === shown ? 0 : tap; setStage(n === 0 ? 'empty' : n >= total! ? 'full' : `n${n}`); };
  // The kind showcase's Stamps face reads the shop's stamp card (or the stamp card it would get); the others show the prototype's samples.
  const stampCfg = (d.kind === 'stamps' ? d.config : kindDefaults('stamps', d.placeType, d)) as { stamps: number; reward?: string };
  const kindCard = { name: shopLabel, count: stampCfg.stamps, reward: stampCfg.reward ?? '', design: d.design, logoUrl: d.logoUrl, member: sampleName(who) };
  const reward = stampKind ? (cfg.reward ?? cfg.line ?? '') : partValue(parts[1]!, d.kind, d.config, { name: shopLabel });
  // Ram's prototype title ("<Shop> stamp card"); see protoPassTitle for how it relates to the real pass title.
  const title = protoPassTitle(shopLabel, d.kind, d.design.cardName);
  // design-2: stamp-like kinds draw the studio phone; every other kind draws its one shared pass (a single Google
  // phone or the Apple card), never a pass nested inside the studio phone.
  const frame = d.kind !== 'stamps' && isProgrammeKind(d.kind) ? (
    // every other kind: the ported programme dashboard face (program-studio.js programmeWallet), in its start state
    <ProgrammeScope kind={d.kind} variant="dashboard">
      <ProgrammeFrame kind={d.kind} config={d.config} design={d.design} shopName={shopLabel} logoUrl={d.logoUrl} member={sampleName(who)} platform={wallet} mode="start" editor />
    </ProgrammeScope>
  ) : (
    <StudioFrame
      platform={wallet}
      kind={d.kind}
      design={d.design}
      shopName={shopLabel}
      title={title}
      reward={reward}
      rule={stampKind ? `One stamp per paid visit. Collect ${total} stamps for ${reward}.` : earnSummary(d.kind, d.config).line}
      logoUrl={d.logoUrl}
      n={shown}
      count={total ?? 1}
      member={who.name}
      code={who.code}
      inStudio
      onSlot={stampKind ? tapSlot : undefined}
    />
  );

  return (
    <div className="hp-desk hp-studio-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <div className="card-editor-bento studio-workspace studio-bento-layout studio-shared-layout">
          <article id="card-editor-live-preview" className="desk-panel desk-mobile-studio studio-shared-preview" aria-label="Live preview">
            <div className="studio-preview-header studio-preview-toolbar">
              <A className="studio-preview-back" href={part ? '/app/card/design' : '/app/card'} aria-label={part ? 'Back to your card' : 'Back to Your card'}>
                <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </A>
              <div className="desk-filter" role="group" aria-label="Wallet preview">
                {(['apple', 'google'] as const).map((k) => (
                  <button key={k} type="button" data-card-preview={k} aria-label={`${k === 'apple' ? 'Apple' : 'Google'} Wallet`} aria-pressed={wallet === k} onClick={() => setWallet(k)}>
                    <span aria-hidden="true">{k === 'apple' ? 'Apple' : 'Google'}</span>
                  </button>
                ))}
              </div>
            </div>
            <div id="studio-frame" className="studio-frame" tabIndex={-1} aria-live="polite">{frame}</div>
            <p className="studio-note">
              {d.kind === 'stamps' ? (wallet === 'google' ? 'Tap the stamps to preview progress. This is the picture Google Wallet shows. No real stamps are added.' : 'Tap a stamp to preview progress. Apple Wallet is a design preview for now. No real stamps are added.') : wallet === 'apple' ? 'Apple Wallet is a design preview for now.' : 'The pass as Google Wallet lists it.'}
            </p>
            <p className="studio-note">{cards === 0 ? 'Nobody has this card yet.' : `${plural(cards, 'person has', 'people have')} this card.`}</p>
          </article>
          <div className="studio-side">
            <form className="desk-panel studio-bento-form" id="desk-card-form" data-studio-view={part ?? 'overview'} noValidate onSubmit={(e) => { e.preventDefault(); if (dirty) doPublish(); }}>
              {!part ? (
                <>
                  <h2 id="studio-bento-title" ref={heading} tabIndex={-1}>Change your card</h2>
                  <div id="studio-overview" className="studio-bento-grid" role="group" aria-label="Card settings">
                    {parts.map((p) => {
                      const v = partValue(p, d.kind, d.config, { name: shopLabel });
                      return (
                        <button key={p} type="button" className="studio-bento-tile" data-studio-tile={TILE_KEY[p] ?? 'reward'} data-part={p} aria-label={`${PART_LABEL[p]}${v && !['colours', 'background', 'stamp'].includes(p) ? `: ${v}` : ''}`} onClick={() => open(p)}>
                          <span className="studio-tile-label">{PART_LABEL[p]}</span>
                          {bentoSummary(p, { design: d.design, shopName: shopLabel, logoUrl: d.logoUrl, count: (cfg.stamps ?? cfg.visits ?? 0) as number, value: v })}
                          <span className="studio-tile-arrow" aria-hidden="true">›</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="studio-focus-nav">
                    <button type="button" onClick={() => open(null)}>‹ Back to your card</button>
                    <span id="studio-focus-position">{String(idx + 1).padStart(2, '0')} / {String(parts.length).padStart(2, '0')} · {PART_LABEL[part]}</span>
                  </div>
                  {part === 'kind' ? (
                  <fieldset data-studio-panel="kind">
                    <legend ref={heading as unknown as React.RefObject<HTMLLegendElement>} tabIndex={-1}>Which card fits your shop?</legend>
                    <StudioKindChooser card={kindCard} current={rev.kind} onUse={useKind} />
                  </fieldset>
                  ) : (
                  <fieldset data-studio-panel={TILE_KEY[part] ?? part} className="k-part hp-studio-part">
                    {part === 'stamp' ? (
                      <>
                        <legend><h1 id="part-h" ref={heading} tabIndex={-1}>What is your stamp?</h1></legend>
                        <StampStage
                          design={d.design}
                          shopName={shopLabel}
                          logoUrl={d.logoUrl}
                          onSymbol={(sym) => set((x) => { x.design.symbol = sym; return x; })}
                          onStyle={(st) => set((x) => { x.design.stampStyle = st; return x; })}
                          onAddLogo={() => open('name')}
                        />
                      </>
                    ) : (
                      <PartEditor part={part} d={d} set={set} headingRef={heading} tid={tid}
                        artwork={part === 'background' && <LiveCardArtwork kind={d.kind} config={d.config} design={d.design} shopName={shopLabel} logoUrl={d.logoUrl}
                          platform={wallet} mode="start" stampCount={total ?? 1} stampBalance={shown} />} />
                    )}
                  </fieldset>
                  )}
                  <div className="studio-focus-actions desk-actions">
                    <button type="button" className="desk-btn desk-btn-alt" aria-label={dirty ? 'Done: publish these settings and finish' : 'Done: finish'} disabled={saver.busy} onClick={doDone} data-hp-id={UI.card.designer.done}>Done</button>
                    {next && <button type="button" className="desk-btn" onClick={() => open(next)}>Next: {PART_LABEL[next]} →</button>}
                  </div>
                </>
              )}
              <div className="desk-actions studio-save-actions">
                <button className="desk-btn" type="submit" disabled={!dirty || saver.busy}>{dirty ? 'Publish changes' : 'Published'}</button>
                <button type="button" className="desk-btn desk-btn-alt" disabled={!dirty || saver.busy} onClick={() => { saver.setStatus(null); keepDraft(tid, null); setD(draftFrom(rev)); }}>Discard edits</button>
              </div>
              <p id="studio-save-status" className="studio-note" role="status">{saver.status?.text ?? (dirty ? 'Edits stay in the preview until you publish them.' : 'Cards in Wallets show what is published.')}</p>
            </form>
            <article className="desk-panel card-style-utility">
              <span>See it in use</span>
              <A className="desk-btn desk-btn-alt" href="/app/poster">Counter sign</A>
              <A className="desk-btn desk-btn-alt" href="/app/stamp">Stamp a card</A>
              <A className="desk-btn desk-btn-alt" href="/app/reward">When it is full</A>
              <A className="desk-btn desk-btn-alt" href="/app/join-page">Join preview</A>
            </article>
          </div>
        </div>
      </div></div></div></div>
    </div>
  );
}

const TILE_TONE: Partial<Record<PartId, string>> = { kind: 'k-tile--dark', stamps: 'k-tile--lime', pack: 'k-tile--lime', visits: 'k-tile--lime', reward: 'k-tile--cream', offer: 'k-tile--cream', prizes: 'k-tile--cream', rewards: 'k-tile--cream', levels: 'k-tile--cream', gift: 'k-tile--sand', days: 'k-tile--sand', bonus: 'k-tile--sand', price: 'k-tile--sand', earn: 'k-tile--sand', topups: 'k-tile--cream', background: 'k-tile--dark', stamp: 'k-tile--sage', print: 'k-tile--sage' };

function SettingTile({ part, d, onOpen }: { part: PartId; d: CardDraft; onOpen: () => void }) {
  const v = partValue(part, d.kind, d.config, { name: d.shopName });
  let art: ReactNode = null;
  if (part === 'colours') art = <span className="k-dots k-dots--big"><i style={{ background: d.design.cardColor }} /><i style={{ background: d.design.stampColor }} /><i style={{ background: '#F6F4EE' }} /></span>;
  if (part === 'background') art = <span className="k-tile-bg" aria-hidden="true"><CardArt design={{ ...d.design, cardColor: '#222222', stampColor: '#777777', watermark: false }} /></span>;
  if (part === 'stamp') art = <span className="k-art"><span className="k-seal" style={{ width: 84, height: 84, background: d.design.stampColor, color: '#111' }}><Glyph s={d.design.symbol} /></span></span>;
  if (part === 'kind') art = <span className="k-art" style={{ opacity: 0.8 }}><Glyph s={d.kind === 'spin' ? 'wheel' : d.kind === 'coupon' ? 'gift' : d.kind === 'points' ? 'bolt' : 'star'} size={64} /></span>;
  if (part === 'gift') art = <span className="k-art" style={{ opacity: 0.35 }}><Glyph s="gift" size={72} /></span>;
  const big = part === 'stamps' || part === 'pack';
  return (
    <button type="button" className={`k-tile k-settile ${TILE_TONE[part] ?? ''}`} onClick={onOpen} aria-label={`${PART_LABEL[part]}${v && part !== 'colours' && part !== 'background' && part !== 'stamp' ? `: ${v}` : ''}`}>
      {art}
      <span className="k-tile-label" style={{ position: 'relative' }}>{PART_LABEL[part]}</span>
      {part !== 'colours' && part !== 'background' && part !== 'stamp' && <span className={`k-value${big ? ' k-value--big' : ''}`} style={{ position: 'relative' }}>{v}</span>}
      {part === 'background' && <span className="k-value" style={{ position: 'relative', fontSize: '1rem' }}>{d.design.background === 'photo' ? PHOTO_LABELS[d.design.photo] : PATTERN_LABEL[d.design.pattern]}</span>}
      {part === 'stamps' && <span className="k-art k-pips">{Array.from({ length: (d.config as any).stamps }, (_, i) => <i key={i} />)}</span>}
    </button>
  );
}

const PATTERN_LABEL = PATTERN_LABELS;

// ================================================================== kind picker (coverflow)
export function KindPicker({ draft, current, cards, onUse, onBack, cta, footer }: { draft: CardDraft; current: ProgramKind | null; cards: number; onUse: (k: ProgramKind) => void; onBack?: () => void; cta?: string; footer?: ReactNode }) {
  const [i, setI] = useState(Math.max(0, KIND_ORDER.indexOf(draft.kind)));
  const k = KIND_ORDER[i]!;
  const step = (n: number) => setI((x) => (x + n + KIND_ORDER.length) % KIND_ORDER.length);
  const start = useRef<number | null>(null);
  const configs = useMemo(() => Object.fromEntries(KIND_ORDER.map((kk) => [kk, kk === draft.kind ? draft.config : kindDefaults(kk, draft.placeType, draft)])), [draft]);
  return (
    <section className="k-flow" aria-labelledby="kind-h" onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}>
      {onBack && (
        <span style={{ alignSelf: 'flex-start' }}>
          <button type="button" className="k-roundbtn" onClick={onBack} aria-label="Back to your card"><Icon name="back" /></button>
        </span>
      )}
      <h1 id="kind-h">Which card fits your shop?</h1>
      <span
        className="k-flow-stage"
        role="group"
        aria-label="Card kinds"
        onPointerDown={(e) => (start.current = e.clientX)}
        onPointerUp={(e) => { if (start.current != null && Math.abs(e.clientX - start.current) > 45) step(e.clientX < start.current ? 1 : -1); start.current = null; }}
      >
        {KIND_ORDER.map((kk, j) => {
          // nearest way round the ring (9 kinds since the Challenge: a fixed 8 put two cards in the middle)
          const n = KIND_ORDER.length;
          let off = (((j - i) % n) + n) % n;
          if (off > n / 2) off -= n;
          const abs = Math.abs(off);
          return (
            <button
              key={kk}
              type="button"
              className="k-flow-card"
              tabIndex={off === 0 ? 0 : -1}
              aria-hidden={off !== 0}
              aria-label={off === 0 ? `${KIND_META[kk].name}, shown` : KIND_META[kk].name}
              onClick={() => setI(j)}
              style={{ transform: `translateX(calc(-50% + ${off * 62}%)) translateZ(${-abs * 140}px) rotateY(${off * -24}deg) scale(${1 - abs * 0.08})`, opacity: abs > 2 ? 0 : 1 - abs * 0.3, zIndex: 10 - abs, filter: abs ? 'saturate(.7)' : 'none' }}
            >
              <Pass scene kind={kk} config={configs[kk]!} design={kk === draft.kind ? draft.design : presetDesign(kk, draft.design)} shopName={draft.shopName} logoUrl={draft.logoUrl} />
            </button>
          );
        })}
      </span>
      <span className="k-flow-meta" aria-live="polite">
        {k === current && <span className="k-badge k-badge--dark">Your card now</span>}
        <h2>{KIND_META[k].name}</h2>
        <p>{KIND_META[k].blurb}</p>
      </span>
      <span className="k-flow-ctl">
        <button type="button" className="k-btn k-btn--round" aria-label="Card before" onClick={() => step(-1)}><Icon name="back" /></button>
        <button type="button" className="k-btn k-btn--lime" onClick={() => onUse(k)}>{cta ?? (k === current ? 'Keep this card' : 'Use this card')}</button>
        <button type="button" className="k-btn k-btn--round" aria-label="Next card" onClick={() => step(1)}><Icon name="next" /></button>
      </span>
      {footer ?? <p className="k-help">{cards === 0 ? 'Nobody has your card yet, so you can change the kind freely.' : `${plural(cards, 'person has', 'people have')} your card. Change the kind and theirs changes too.`}</p>}
    </section>
  );
}

// ================================================================== part editors
type Setter = (fn: (x: CardDraft) => CardDraft) => void;

export function PartEditor({ part, d, set, headingRef, tid, wheelInPreview = false, artwork }: { part: PartId; wheelInPreview?: boolean; d: CardDraft; set: Setter; headingRef: React.RefObject<HTMLHeadingElement | null>; tid: string | null; artwork?: ReactNode }) {
  const c = d.config as any;
  const { symbol: cur } = useCurrency();
  const place = placeById(d.placeType);
  const H = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
    <>
      <h1 id="part-h" ref={headingRef} tabIndex={-1}>{children}</h1>
      {sub && <p className="k-part-sub">{sub}</p>}
    </>
  );
  const cfg = (fn: (c: any) => void) => set((x) => { fn(x.config as any); return x; });
  const des = (fn: (dd: CardDesign) => void) => set((x) => { fn(x.design); return x; });

  switch (part) {
    case 'stamps':
      return (
        <>
          <H sub="Any number from 4 to 12.">{d.kind === 'spin' ? 'How many stamps to a spin?' : 'How many stamps fill the card?'}</H>
          <span className="k-readout" aria-live="polite">{c.stamps}<small>stamps</small></span>
          <Slider label="Stamps on a full card" min={MIN_CARD_STAMPS} max={MAX_CARD_STAMPS} value={c.stamps} onChange={(n) => cfg((x) => { x.stamps = n; if (x.gift?.atStamp && x.gift.atStamp > n - 1) x.gift.atStamp = Math.round(n / 2); })} />
          <Switch label="First stamp free" sub="New members get one stamp if the welcome stamp is enabled on your join page." checked={c.firstStampFree} onChange={(v) => cfg((x) => (x.firstStampFree = v))} />
          {d.kind === 'spin' && (
            <Field label="The line under the stamps">
              <input className="k-input" value={c.line} maxLength={60} onChange={(e) => cfg((x) => (x.line = e.target.value))} />
            </Field>
          )}
        </>
      );
    case 'reward':
      return (
        <>
          <H sub={`The reward for ${c.stamps} stamps.`}>What do they get when it&apos;s full?</H>
          <Options label="Reward" value={place.rewards.includes(c.reward) ? c.reward : null} options={place.rewards.map((r) => [r, r])} onChange={(v) => cfg((x) => (x.reward = v))} />
          <Field label="Or write your own">
            <input className="k-input" placeholder="Your own reward" maxLength={60} value={place.rewards.includes(c.reward) ? '' : c.reward} onChange={(e) => cfg((x) => (x.reward = e.target.value || place.rewards[0]))} />
          </Field>
        </>
      );
    case 'prizes': {
      const ch = prizeChances(c.prizes);
      return (
        <>
          <H sub="Two to six prizes on the wheel. Every spin wins one.">What can they win?</H>
          {c.prizes.map((p: { title: string; odds: string }, i: number) => (
            <span key={i} className="k-prizerow">
              <Field label={`Prize ${i + 1}`}>
                <input className="k-input" value={p.title} maxLength={40} onChange={(e) => cfg((x) => (x.prizes[i].title = e.target.value))} />
              </Field>
              <Field label="Frequency">
                <select className="k-select" aria-label={`Frequency for prize ${i + 1}`} value={p.odds} onChange={(e) => cfg((x) => (x.prizes[i].odds = e.target.value))}>
                  <option value="very_often">Very often</option><option value="often">Often</option><option value="sometimes">Sometimes</option><option value="rarely">Rarely</option>
                </select>
              </Field>
              <span className="k-badge">{ch[i]}%</span>
              <button type="button" className="k-link" disabled={c.prizes.length <= 2} onClick={() => cfg((x) => x.prizes.splice(i, 1))} aria-label={`Remove ${p.title || `prize ${i + 1}`}`}>Remove</button>
            </span>
          ))}
          <span className="k-actions">
            <button type="button" className="k-btn" disabled={c.prizes.length >= 6} onClick={() => cfg((x) => x.prizes.push({ title: '', odds: 'sometimes' }))}><Icon name="plus" size={18} /> Add a prize</button>
          </span>
          <p className="k-help">Every spin wins a prize. Customers see these chances on their card.</p>
          {!wheelInPreview && <span className="hp-inline-wheel"><PrizeWheel prizes={c.prizes.map((p: { title: string }) => p.title || '…')} chances={ch} colour={d.design.stampColor} /></span>}
        </>
      );
    }
    case 'gift': {
      const at = c.gift.atStamp ?? Math.round(c.stamps / 2);
      return (
        <>
          <H sub={`Something small before stamp ${c.stamps} keeps people coming.`}>A small gift on the way?</H>
          <Options label="Gift on the way" cols={2} value={c.gift.on ? 'yes' : 'no'} options={[['yes', 'Yes, add a gift'], ['no', 'No gift']]} onChange={(v) => cfg((x) => { x.gift.on = v === 'yes'; if (x.gift.on && !x.gift.atStamp) x.gift.atStamp = Math.round(x.stamps / 2); })} />
          {c.gift.on && (
            <>
              <Field label="What is the gift?">
                <input className="k-input" placeholder={place.gift} maxLength={40} value={c.gift.text === 'A small treat' ? '' : c.gift.text} onChange={(e) => cfg((x) => (x.gift.text = e.target.value || 'A small treat'))} />
              </Field>
              <span className="k-field">
                <span>At which stamp?</span>
                <strong aria-live="polite">{at} of {c.stamps}{at === Math.round(c.stamps / 2) ? ', the middle' : ''}</strong>
                <Slider label="The stamp that earns the gift" min={2} max={c.stamps - 1} value={at} onChange={(n) => cfg((x) => (x.gift.atStamp = n))} />
              </span>
            </>
          )}
        </>
      );
    }
    case 'earn':
      return (
        <>
          <H>How do they earn points?</H>
          <Options label="How they earn" cols={2} value={c.earnBy} options={[['spend', 'By what they spend'], ['visit', 'The same every visit']]} onChange={(v) => cfg((x) => (x.earnBy = v))} />
          {c.earnBy === 'spend' ? (
            <>
              <span className="k-readout">{c.pointsPerEuro}<small>{c.pointsPerEuro === 1 ? 'point' : 'points'} for every {cur}1</small></span>
              <Slider label={`Points for every ${cur}1 spent`} min={1} max={10} value={c.pointsPerEuro} onChange={(n) => cfg((x) => (x.pointsPerEuro = n))} />
              <p className="k-help">Whoever is at the counter types the bill when they scan the card.</p>
            </>
          ) : (
            <>
              <span className="k-readout">{c.pointsPerVisit}<small>points a visit</small></span>
              <Slider label="Points for each visit" min={5} max={50} step={5} value={c.pointsPerVisit} onChange={(n) => cfg((x) => (x.pointsPerVisit = n))} ticks={[5, 10, 20, 30, 40, 50]} />
            </>
          )}
        </>
      );
    case 'rewards': {
      const perVisit = c.earnBy === 'visit' ? c.pointsPerVisit : c.pointsPerEuro * 12;
      return (
        <>
          <H sub="One to five rewards, and the points each one costs.">What can they get with points?</H>
          {c.rewards.map((r: { title: string; points: number }, i: number) => (
            <span key={i} className="k-prizerow">
              <Field label={`Reward ${i + 1}`}><input className="k-input" value={r.title} maxLength={40} onChange={(e) => cfg((x) => (x.rewards[i].title = e.target.value))} /></Field>
              <Field label={`Points for reward ${i + 1}`}><input className="k-input" type="number" min={1} value={r.points} onChange={(e) => cfg((x) => (x.rewards[i].points = Math.max(1, Number(e.target.value) || 1)))} /></Field>
              <span className="k-help">points, after {Math.max(1, Math.ceil(r.points / perVisit))} visits</span>
              <button type="button" className="k-link" disabled={c.rewards.length <= 1} onClick={() => cfg((x) => x.rewards.splice(i, 1))} aria-label={`Remove ${r.title || `reward ${i + 1}`}`}>Remove</button>
            </span>
          ))}
          <span className="k-actions"><button type="button" className="k-btn" disabled={c.rewards.length >= 5} onClick={() => cfg((x) => x.rewards.push({ title: '', points: 800 }))}><Icon name="plus" size={18} /> Add a reward</button></span>
        </>
      );
    }
    case 'levels':
      return (
        <>
          <H sub="Every visit counts. Nobody moves down.">Which levels, and what does each one get?</H>
          {c.levels.map((l: { name: string; after: number; perk?: string | null }, i: number) => (
            <span key={i} className="k-levelrow">
              <Field label={`Level ${i + 1} name`}><input className="k-input" value={l.name} maxLength={24} onChange={(e) => cfg((x) => (x.levels[i].name = e.target.value))} /></Field>
              {i === 0 ? <span className="k-help">from the first visit</span> : (
                <Field label={`Visits for ${l.name || `level ${i + 1}`}`}><input className="k-input" type="number" min={1} value={l.after} onChange={(e) => cfg((x) => (x.levels[i].after = Math.max(1, Number(e.target.value) || 1)))} /></Field>
              )}
              <Field label={`Perk for ${l.name || `level ${i + 1}`}`}><input className="k-input" placeholder="A perk (optional)" maxLength={60} value={l.perk ?? ''} onChange={(e) => cfg((x) => (x.levels[i].perk = e.target.value || null))} /></Field>
              {i > 0 && <button type="button" className="k-link" disabled={c.levels.length <= 2} onClick={() => cfg((x) => x.levels.splice(i, 1))}>Remove {l.name}</button>}
            </span>
          ))}
          <span className="k-actions"><button type="button" className="k-btn" disabled={c.levels.length >= 5} onClick={() => cfg((x) => x.levels.push({ name: '', after: (x.levels.at(-1).after ?? 0) + 10, perk: null }))}><Icon name="plus" size={18} /> Add a level</button></span>
          {c.levels.some((l: { after: number }, i: number) => i > 0 && l.after <= c.levels[i - 1].after) && <p className="k-err">Each level needs more visits than the one before.</p>}
        </>
      );
    case 'topups':
      return (
        <>
          <H sub="Up to three amounts your customers can pick at the counter.">How much can they top up?</H>
          <span className="k-grid3">
            {[0, 1, 2].map((i) => (
              <Field key={i} label={`Amount ${i + 1} in ${cur}`}>
                <span className="k-affix"><span>{cur}</span><input className="k-input" type="number" min={1} value={c.amountsCents[i] != null ? c.amountsCents[i] / 100 : ''} onChange={(e) => cfg((x) => { const v = Number(e.target.value); const arr = [...x.amountsCents]; if (!e.target.value) arr.splice(i, 1); else arr[i] = Math.round(v * 100); x.amountsCents = arr.filter((n: number) => n > 0).slice(0, 3); if (!x.amountsCents.length) x.amountsCents = [2000]; })} /></span>
              </Field>
            ))}
          </span>
          <p className="k-help">They pay you at your till as usual. The card keeps the balance. Leave a box empty to offer fewer.</p>
          <p className="k-banner k-banner--warn">Prepaid credit is customer money. It stays a design preview until it has had a legal check.</p>
        </>
      );
    case 'bonus': {
      const top = Math.max(...c.amountsCents);
      return (
        <>
          <H sub="A little extra is why people pay upfront.">Extra credit on every top-up?</H>
          <span className="k-readout">{c.bonusPercent}%<small>extra</small></span>
          <Slider label="Extra credit" min={0} max={30} step={5} value={c.bonusPercent} onChange={(n) => cfg((x) => (x.bonusPercent = n))} />
          <p className="k-help">They pay {euro(top)} and get {euro(Math.round((top * (100 + c.bonusPercent)) / 100))} to spend.</p>
        </>
      );
    }
    case 'visits':
      return (
        <>
          <H sub="What one member can use each period.">How many visits a {c.period}?</H>
          <Seg label="How often it renews" value={c.period} options={[['month', 'Every month'], ['week', 'Every week']]} onChange={(v) => cfg((x) => { x.period = v; if (/^(Monthly|Weekly) membership$/.test(x.planName)) x.planName = v === 'month' ? 'Monthly membership' : 'Weekly membership'; })} />
          <span className="k-readout">{c.visits}<small>{c.visits === 1 ? 'visit' : 'visits'} a {c.period}</small></span>
          <Slider label={`Visits a ${c.period}`} min={1} max={30} value={c.visits} onChange={(n) => cfg((x) => (x.visits = n))} ticks={[1, 10, 20, 30]} />
          <Field label="Plan name"><input className="k-input" value={c.planName} maxLength={40} onChange={(e) => cfg((x) => (x.planName = e.target.value))} /></Field>
        </>
      );
    case 'price':
      return (
        <>
          <H sub="They pay you at your till. HuhPerks never takes a share.">{d.kind === 'membership' ? `What does it cost a ${c.period}?` : 'What does the pack cost?'}</H>
          <Field label={d.kind === 'membership' ? `Price a ${c.period} in ${cur}` : `Price of the pack in ${cur}`}>
            <span className="k-affix"><span>{cur}</span><input className="k-input" type="number" min={1} value={c.priceCents / 100} onChange={(e) => cfg((x) => (x.priceCents = Math.max(100, Math.round(Number(e.target.value) * 100) || 100)))} /></span>
          </Field>
          <p className="k-help">That is {euro(Math.round(c.priceCents / c.visits))} a visit, for {plural(c.visits, 'visit')}.</p>
        </>
      );
    case 'pack':
      return (
        <>
          <H sub="They pay for the pack once. Each visit uses one.">How many visits in a pack?</H>
          <span className="k-readout">{c.visits}<small>visits</small></span>
          <Slider label="Visits in a pack" min={2} max={20} value={c.visits} onChange={(n) => cfg((x) => { x.visits = n; if (/^\d+ visit pack$/.test(x.packName)) x.packName = `${n} visit pack`; })} ticks={[2, 5, 10, 15, 20]} />
          <span className="k-grid2">
            <Field label="Pack name"><input className="k-input" value={c.packName} maxLength={40} onChange={(e) => cfg((x) => (x.packName = e.target.value))} /></Field>
            <Field label="Valid for">
              <select className="k-select" value={c.validDays} onChange={(e) => cfg((x) => (x.validDays = Number(e.target.value)))}>
                {[30, 90, 180, 365].map((n) => <option key={n} value={n}>{n === 365 ? 'A year' : `${n} days`}</option>)}
              </select>
            </Field>
          </span>
        </>
      );
    case 'offer':
      return (
        <>
          <H sub="Each customer can use it once.">What is the offer?</H>
          <Options label="Offer" value={place.offers.includes(c.offer) ? c.offer : null} options={place.offers.map((o) => [o, o])} onChange={(v) => cfg((x) => (x.offer = v))} />
          <Field label="Or write your own"><input className="k-input" placeholder="Your own offer" maxLength={60} value={place.offers.includes(c.offer) ? '' : c.offer} onChange={(e) => cfg((x) => (x.offer = e.target.value || place.offers[0]))} /></Field>
        </>
      );
    case 'days': {
      const opts: [string, string][] = [['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['60', '60 days'], ['90', '3 months'], ['none', 'No end date']];
      const val = c.days == null ? 'none' : String(c.days);
      return (
        <>
          <H sub="Counted from the day they add the card.">How long do they have to use it?</H>
          <Options label="Time to use it" cols={2} value={opts.some(([v]) => v === val) ? val : null} options={opts} onChange={(v) => cfg((x) => (x.days = v === 'none' ? null : Number(v)))} />
          <Field label="Or your own number of days"><input className="k-input" type="number" min={1} max={730} placeholder="45" value={opts.some(([v]) => v === val) ? '' : String(c.days ?? '')} onChange={(e) => cfg((x) => (x.days = e.target.value ? Math.min(730, Math.max(1, Number(e.target.value))) : 30))} /></Field>
        </>
      );
    }
    case 'print':
      return (
        <>
          <H sub="It goes on the back of the card.">Any small print?</H>
          <Field label="Small print (optional)" help={`${150 - (c.smallPrint?.length ?? 0)} letters left.`}>
            <textarea className="k-textarea" maxLength={150} value={c.smallPrint} onChange={(e) => cfg((x) => (x.smallPrint = e.target.value))} />
          </Field>
        </>
      );
    case 'colours': {
      const bg = BACKGROUNDS;
      const isPattern = d.design.background === 'pattern';
      const isFixed = isPattern && Boolean(patternById(d.design.pattern).fixed);
      const hasLines = isPattern && !isFixed && d.design.pattern !== 'plain';
      return (
        <>
          <H sub="Your dashboard picks them up too.">Which colours?</H>
          <span className="k-swatches" role="radiogroup" aria-label="Colour pairs">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={d.design.cardColor === p.card && d.design.stampColor === p.stamp} aria-label={p.label} className="k-swatch" style={{ background: p.card }} onClick={() => des((x) => { x.cardColor = p.card; x.stampColor = p.stamp; })}>
                <i style={{ background: p.stamp }} />
              </button>
            ))}
          </span>
          {d.logoUrl && <LogoColours logoUrl={d.logoUrl} card={d.design.cardColor} stamp={d.design.stampColor} onPick={(p) => des((x) => { x.cardColor = p.card; x.stampColor = p.stamp; })} />}
          <span className="k-field">
            <span>Looks</span>
            <span className="k-palettes" role="group" aria-label="Artwork looks">
              {BACKGROUNDS.looks.filter((l) => !(l as { retired?: boolean }).retired).map((l) => {
                const on = d.design.cardColor === l.card && d.design.background === l.background && (l.background === 'photo' ? d.design.photo === l.photo : d.design.pattern === l.pattern);
                return (
                  <button key={l.id} type="button" className="k-btn k-btn--sm" aria-pressed={on} onClick={() => des((x) => { x.cardColor = l.card; if (l.stamp) x.stampColor = l.stamp; x.background = l.background; if (l.pattern) x.pattern = l.pattern; if (l.photo) x.photo = l.photo; x.lineSame = true; x.lineOpacity = l.lineOpacity; })}>
                    <span className="k-palette-dots" aria-hidden="true"><i style={{ background: l.card }} /><i style={{ background: l.stamp ?? d.design.stampColor }} /></span>{l.label}
                  </button>
                );
              })}
            </span>
          </span>
          <span className="k-field">
            <span>Palettes</span>
            <span className="k-palettes" role="group" aria-label="Colour palettes">
              {BACKGROUNDS.palettes.map((p) => (
                <button key={p.id} type="button" className="k-btn k-btn--sm" aria-pressed={d.design.cardColor === p.card && d.design.stampColor === p.stamp} onClick={() => des((x) => { x.cardColor = p.card; x.stampColor = p.stamp; x.lineColor = p.line; x.lineSame = false; })}>
                  <span className="k-palette-dots" aria-hidden="true"><i style={{ background: p.card }} /><i style={{ background: p.line }} /><i style={{ background: p.stamp }} /></span>{p.label}
                </button>
              ))}
            </span>
          </span>
          <SwatchRow label="Card" value={d.design.cardColor} options={CARD_SWATCHES} onChange={(v) => des((x) => (x.cardColor = v))} />
          <SwatchRow label="Stamps" value={d.design.stampColor} options={STAMP_SWATCHES} onChange={(v) => des((x) => (x.stampColor = v))} />
          <div className="k-art-colours" role="group" aria-labelledby="art-colours-h">
            <h2 id="art-colours-h">Lines and watermark</h2>
            {hasLines ? (
              <>
                <Switch label={bg.line.matchLabel} checked={d.design.lineSame} onChange={(v) => des((x) => { x.lineSame = v; if (!x.lineColor) x.lineColor = x.stampColor; })} />
                {!d.design.lineSame && (
                  <Field label={bg.line.colourLabel}>
                    <input type="color" className="k-colorwell" value={(d.design.lineColor ?? d.design.stampColor).toLowerCase()} onChange={(e) => des((x) => (x.lineColor = e.target.value.toUpperCase()))} />
                  </Field>
                )}
                <div className="k-field">
                  <span>{bg.line.intensityLabel}</span>
                  <Slider label={bg.line.intensityLabel} min={bg.line.min} max={bg.line.max} value={d.design.lineOpacity} valueText={d.design.lineOpacity + '%'} onChange={(n) => des((x) => (x.lineOpacity = n))} />
                </div>
              </>
            ) : (
              <p className="k-help">{isFixed
                ? 'Original artwork keeps its own card and line colours. Choose another pattern in Background to customise its lines.'
                : isPattern
                  ? 'Solid ink has no lines. Pick a line pattern in Background to change their colour or intensity.'
                  : 'Photos use tint and crop instead. Adjust them in Background, or choose a pattern to use lines and a watermark.'}</p>
            )}
            {isPattern && <Switch label={bg.watermark.label} sub={bg.watermark.help} checked={d.design.watermark} onChange={(v) => des((x) => (x.watermark = v))} />}
          </div>
        </>
      );
    }
    case 'background': {
      const bg = BACKGROUNDS;
      const groups = [...new Set(bg.photos.map((p) => p.group))];
      return (
        <>
          <H sub="Choose a line pattern, your original artwork or a photo.">What&apos;s behind your card?</H>
          <Seg label="Background source" value={d.design.background} options={[['pattern', 'Pattern'], ['photo', 'Photo or gallery']]} onChange={(v) => des((x) => (x.background = v))} />
          {d.design.background === 'pattern' ? (
            <>
              <span className="k-thumbs" role="radiogroup" aria-label="Background style">
                {bg.patterns.map((p) => (
                  <button key={p.id} type="button" role="radio" aria-checked={d.design.pattern === p.id} className="k-thumb" onClick={() => des((x) => (x.pattern = p.id))}>
                    <span className="k-thumb-art" style={{ background: p.fixed?.base ?? d.design.cardColor }}><CardArt design={{ ...d.design, pattern: p.id, background: 'pattern', watermark: false, lineOpacity: Math.max(d.design.lineOpacity, 45) }} /></span>
                    {p.label}
                  </button>
                ))}
              </span>
              {artwork}
              <p className="k-help">Set line colour, intensity and watermark in Colours.</p>
            </>
          ) : (
            <>
              <button type="button" className="k-btn k-btn--block" disabled style={{ borderStyle: 'dashed' }}>Add your own photo (coming soon)</button>
              {groups.map((g) => (
                <span key={g} className="k-field">
                  <span>{g}</span>
                  <span className="k-thumbs" role="radiogroup" aria-label={g}>
                    {bg.photos.filter((p) => p.group === g).map((p) => (
                      <button key={p.id} type="button" role="radio" aria-checked={d.design.photo === p.id} className="k-thumb" onClick={() => des((x) => (x.photo = p.id))}>
                        <span className="k-thumb-art" style={{ background: p.tone }}><img src={photoThumbUrl(p.id)} alt="" loading="lazy" decoding="async" width={240} height={82} /></span>
                        {p.label}
                      </button>
                    ))}
                  </span>
                </span>
              ))}
              {artwork}
              <Slider label={bg.photo.shadeLabel} min={bg.photo.shadeMin} max={bg.photo.shadeMax} value={d.design.photoShade} onChange={(n) => des((x) => (x.photoShade = n))} />
              <span className="k-field"><span>{bg.photo.cropLabel}</span><Seg label={bg.photo.cropLabel} value={String(d.design.photoCrop)} options={bg.photo.crops.map(([v, l]) => [String(v), l] as [string, string])} onChange={(v) => des((x) => (x.photoCrop = Number(v)))} /></span>
            </>
          )}
        </>
      );
    }
    case 'stamp':
      return (
        <>
          <H sub={d.kind === 'challenge' ? 'This design appears on the day markers when you use the Stamps layout.' : d.kind !== 'stamps' && d.kind !== 'spin' ? 'Choose the mark shown in the card artwork. This does not change how customers earn.' : undefined}>What is your stamp?</H>
          <span className="k-thumbs k-thumbs--3" role="radiogroup" aria-label="Your stamp">
            {(['logo', 'seal', 'symbol'] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={d.design.stampStyle === s} className="k-thumb" disabled={s === 'logo' && !d.logoUrl} title={s === 'logo' && !d.logoUrl ? 'Add your logo under Name and logo first' : undefined} onClick={() => des((x) => (x.stampStyle = s))}>
                <span className="k-thumb-art k-thumb-art--seal" aria-hidden="true">
                  <span className="k-seal" style={{ width: 64, height: 64, background: s === 'logo' && !d.logoUrl ? 'transparent' : d.design.stampColor, color: inkOn(d.design.stampColor), border: s === 'logo' && !d.logoUrl ? '2px dashed var(--k-line-strong)' : 0 }}>
                    {s === 'logo' ? (d.logoUrl ? <img src={d.logoUrl} alt="" /> : null) : s === 'seal' ? <strong style={{ fontSize: 26 }}>{cardInitials(d.shopName)}</strong> : <Glyph s={d.design.symbol} />}
                  </span>
                </span>
                {s === 'logo' ? 'Your logo' : s === 'seal' ? 'Name seal' : 'Symbol'}
              </button>
            ))}
          </span>
          <p className="k-help">{d.design.stampStyle === 'logo' ? (d.logoUrl ? 'Your logo goes on every stamp.' : 'Add your logo under Name and logo first.') : d.design.stampStyle === 'seal' ? 'Your shop initials in a seal.' : 'Pick the symbol your stamps carry.'}</p>
          {d.design.stampStyle === 'symbol' && (
            <span className="k-symbols" role="radiogroup" aria-label="Stamp symbol">
              {STAMP_SYMBOLS.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={d.design.symbol === s} aria-label={SYMBOL_LABEL[s]} className="k-symbol" onClick={() => des((x) => (x.symbol = s))}>
                  <Glyph s={s} />
                </button>
              ))}
            </span>
          )}
        </>
      );
    case 'name':
      return <NamePart d={d} set={set} tid={tid} H={H} />;
    default:
      return <H>{PART_LABEL[part]}</H>;
  }
}

function NamePart({ d, set, tid, H }: { d: CardDraft; set: Setter; tid: string | null; H: (p: { children: ReactNode; sub?: ReactNode }) => ReactNode }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      {H({ children: 'Your name and logo' })}
      <Field label="Name on the card" error={d.shopName.trim().length < 2 ? 'At least 2 letters' : null}>
        <input className="k-input" value={d.shopName} maxLength={40} onChange={(e) => set((x) => ({ ...x, shopName: e.target.value }))} />
      </Field>
      <span className="k-field">
        <span>Logo</span>
        <span className="k-actions">
          {d.logoUrl && <img src={d.logoUrl} alt="Your logo" width={56} height={56} style={{ borderRadius: 12, objectFit: 'cover' }} />}
          <button type="button" className="k-btn" disabled={busy} onClick={() => file.current?.click()}>{d.logoUrl ? 'Change your logo' : 'Add your logo'}</button>
          {d.logoUrl && <button type="button" className="k-link" onClick={() => set((x) => ({ ...x, logoUrl: null, logoAssetId: null, design: { ...x.design, stampStyle: x.design.stampStyle === 'logo' ? 'symbol' : x.design.stampStyle } }))}>Remove</button>}
        </span>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setErr(null);
          setBusy(true);
          try {
            if (!tid) throw new Error('Add your logo after you save the card.');
            const r = await uploadLogo(tid, f);
            set((x) => ({ ...x, logoUrl: r.url, logoAssetId: r.assetId }));
          } catch (ex) {
            setErr((ex as Error).message);
          } finally {
            setBusy(false);
          }
        }} />
        <small className="k-help">A PNG, JPG or WebP up to 256 KB. A square works best.</small>
        {err && <small className="k-err">{err}</small>}
      </span>
    </>
  );
}

/** "From your logo": card + stamp pairs from the logo's dominant colours (drawn small in a canvas, read once). */
function LogoColours({ logoUrl, card, stamp, onPick }: { logoUrl: string; card: string; stamp: string; onPick: (p: { card: string; stamp: string }) => void }) {
  const [pairs, setPairs] = useState<{ card: string; stamp: string }[] | null>(null);
  useEffect(() => {
    let live = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const n = 48;
        const cv = document.createElement('canvas');
        cv.width = n;
        cv.height = n;
        const g = cv.getContext('2d', { willReadFrequently: true });
        if (!g) return;
        g.drawImage(img, 0, 0, n, n);
        if (live) setPairs(logoPairs(dominantColours(g.getImageData(0, 0, n, n).data)));
      } catch {
        if (live) setPairs([]); // a logo the browser will not let us read (other origin) just offers nothing
      }
    };
    img.onerror = () => live && setPairs([]);
    img.src = logoUrl;
    return () => { live = false; };
  }, [logoUrl]);
  if (!pairs?.length) return null;
  return (
    <span className="k-field" data-testid="logo-colours">
      <span>From your logo</span>
      <span className="k-palettes" role="group" aria-label="Colours from your logo">
        {pairs.map((p, i) => (
          <button key={`${p.card}${p.stamp}`} type="button" className="k-btn k-btn--sm" aria-pressed={card === p.card && stamp === p.stamp} onClick={() => onPick(p)}>
            <span className="k-palette-dots" aria-hidden="true"><i style={{ background: p.card }} /><i style={{ background: p.stamp }} /></span>Logo {i + 1}
          </button>
        ))}
      </span>
    </span>
  );
}

function SwatchRow({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  return (
    <span className="k-field">
      <span>{label}</span>
      <span className="k-swatches" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value.toUpperCase() === o} aria-label={`${label} ${o}`} className="k-swatch" style={{ background: o }} onClick={() => onChange(o)} />
        ))}
        <label className="k-swatch k-swatch--any" aria-label={`${label}, any other`}>
          <Icon name="plus" size={18} />
          <input type="color" value={value.toLowerCase()} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label={`${label}, any other`} />
        </label>
      </span>
    </span>
  );
}

/** The owner's reward wording without a trailing full stop ("A free cut"). */
function rewardLine(s: string): string {
  return s.trim().replace(/[.!]+$/, '');
}
