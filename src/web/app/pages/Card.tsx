import './card/editor-actions.css';
import './card/mini-preview.css';
/**
 * Card hub (/app/card) and the card designer (/app/card/design?part=…): sticky live pass preview with
 * Apple/Google toggle and "Publish changes" while dirty; setting tiles per kind open one focused part at
 * a time with Done / "Next: …" chaining; the kind picker is a coverflow of live previews of all 8 kinds.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { A, navigate, useLocation } from '../../lib/router';
import { useCurrency, useShop } from '../shell';
import { Field, Icon, Options, Seg, Slider, Status, Switch, plural, useApi, useConfirm, useSaver } from '../ui';
import { Glyph, Pass, PrizeWheel, MiniQr, CardArt, SYMBOLS } from '../pass';
import { useQr } from '../../components/cards';
import { effectName } from './CardPages';
import { CARD_DESIGN_PATH, cardLabel, confirmStampDrop, draftFrom, keepDraft, keptDraft, kindDefaults, presetDesign, publishFull, publishedText, takeFlash, uploadLogo, type CardDraft } from '../cardState';
import { KIND_META, KIND_ORDER, PARTS, PART_LABEL, earnSummary, fillPlaceholders, rewardMidSentence, partValue, placeById, type PartId } from '../../../shared/card-model';
import { inkOn, BACKGROUNDS, CARD_SWATCHES, PATTERNS, PATTERN_LABELS, PHOTOS, PHOTO_LABELS, patternById, photoThumbUrl, photoUrl, PRESETS, STAMP_SWATCHES, type CardDesign } from '../../../shared/schemas/design';
import { MAX_CARD_STAMPS, MIN_CARD_STAMPS, MAX_PREPAID_AMOUNTS, PREPAID_MAX_TOP_UP_CENTS, prepaidBonusCents, prizeChances, type KindConfig, type ProgramKind } from '../../../shared/schemas/programs';
import { dominantColours, logoPairs } from '../../../shared/logoColours';
import { programTitle } from '../../../shared/wallet-rules';
import { StudioFrame, StampStage, bentoSummary, TILE_KEY } from '../desk/studio';
import { CardKindIcon } from '../desk/CardKindIcon';
import { StudioKindChooser } from '../desk/KindChooser';
import { CARD_SAMPLE_CODE, CARD_SAMPLE_MEMBER } from '../desk/protoKinds';
import { LiveCardArtwork, ProgrammeFrame } from '../desk/ProgrammeFrame';
import { ProgrammeScope } from '../desk/ProgrammeScope';
import { isProgrammeKind } from '../desk/protoProgramme';
import { sampleFilled } from '../../../shared/card-scene';
import { FitBox } from '../fit';
import { previewStampGift, protoPassTitle, renderStampArt } from '../../../shared/proto-card';
import { UI } from '../../../shared/ui-ids';
import { usePreviewPlatform } from '../previewPlatform';
import '../desk/proto.css';
import '../desk/studio.css';
import './hub-platform.css';
import './card-editor-preview.css';

// ================================================================== hub
/** Fit the complete Apple face to the actual desktop space, including longer programme faces.
 * Phones and landscape retain natural page scrolling rather than shrinking the text. */
function HubAppleFit({ children, fit = true }: { children: ReactNode; fit?: boolean }) {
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
      const scale = fit && desktop.matches && height > 0 ? Math.max(.72, Math.min(1, room / height)) : 1;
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
  }, [fit]);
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

/** The hub's card preview panel: the ported Wallet pass (StudioFrame for Stamps, the programme phone for the other
 *  kinds) on the remembered Apple/Google platform, with its switch and fit. "What they earn" draws the same panel
 *  with the draft's config, so the two previews are the same drawing. Place it inside `.hp-desk .card-hub`. */
export function CardPreviewPanel({ kind, config, design, cardName, shopName, logoUrl, rewardText, wallet, setWallet, intro, fitHeight = true }: {
  kind: ProgramKind; config: unknown; design: CardDesign; cardName: string; shopName: string; logoUrl: string | null | undefined;
  rewardText: string; wallet: 'apple' | 'google'; setWallet: (w: 'apple' | 'google') => void; intro: ReactNode;
  /** the hub shrinks the Apple phone to the screen height; a page where the panel sits lower keeps the full size */
  fitHeight?: boolean;
}) {
  const cfg = config as any;
  const earn = earnSummary(kind, config as never);
  const reward = cfg.reward ?? cfg.line ?? rewardText;
  const stampKind = kind === 'stamps' || kind === 'spin';
  const total = stampKind ? (cfg.stamps as number) : 1;
  const n = stampKind ? sampleFilled(total) : 0;
  const preview = kind === 'stamps' || !isProgrammeKind(kind) ? (
    <StudioFrame platform={wallet} kind={kind} design={design} shopName={cardName} title={protoPassTitle(shopName, kind, cardName)}
      inStudio={wallet === 'google'} reward={reward} rule={earn.line} logoUrl={logoUrl} n={n} count={total}
      previewGift={previewStampGift(cfg.gift, total)} member={CARD_SAMPLE_MEMBER} code={CARD_SAMPLE_CODE} />
  ) : (
    // every other kind: the ported programme phone, as the prototype's setup stepper draws it, on the remembered Wallet
    <ProgrammeScope kind={kind} variant="hub">
      <ProgrammeFrame kind={kind} config={config as never} design={design} shopName={cardName} logoUrl={logoUrl} member={CARD_SAMPLE_MEMBER} platform={wallet} mode="setup" />
    </ProgrammeScope>
  );
  return (
    <div className="card-hub-preview studio-workspace">
      <div className="card-hub-toolbar">
        <div className="card-hub-intro">{intro}</div>
        <div className="card-hub-platform" role="group" aria-label="Wallet preview" data-hp-id={UI.previewPlatform.hubGroup}>
          {(['apple', 'google'] as const).map((k) => (
            <button key={k} type="button" data-hub-preview={k} aria-label={k === 'apple' ? 'Apple Wallet' : 'Google Wallet'} aria-pressed={wallet === k} onClick={() => setWallet(k)} data-hp-id={k === 'apple' ? UI.previewPlatform.hubApple : UI.previewPlatform.hubGoogle}>
              {k === 'apple' ? 'Apple' : 'Google'}
            </button>
          ))}
        </div>
      </div>
      {wallet === 'apple' ? <>
        <HubAppleFit fit={fitHeight}>{preview}</HubAppleFit>
        <small>Sample only · Not scannable</small>
      </> : <HubGooglePreview>{preview}</HubGooglePreview>}
    </div>
  );
}

export function CardHubPage() {
  const { tid, program } = useShop();
  const rev = program!.revision!;
  // card-section: card faces carry the card's own name; the shop name stays in the app chrome
  const shopName = cardLabel(rev);
  const nums = useApi<{ cards: number; inWallet?: number; inWalletPct: number }>(`/api/t/${tid}/numbers?days=30`);
  const cards = nums.data?.cards ?? 0;
  const inWallet = nums.data?.inWallet ?? Math.round((cards * (nums.data?.inWalletPct ?? 0)) / 100);
  const earn = earnSummary(rev.kind, rev.config);
  const cfg = rev.config as any;
  const reward = cfg.reward ?? cfg.line ?? rev.rewardText;
  const stampKind = rev.kind === 'stamps' || rev.kind === 'spin';
  const total = stampKind ? (cfg.stamps as number) : 1;
  const effect = cfg.moment?.effect as string | undefined;
  const qr = useQr(program!.joinUrl, 216);
  const [wallet, setWallet] = usePreviewPlatform();
  const arrow = <small aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l8-8M6 4h6v6" /></svg></small>;
  return (
    <div className="hp-desk hp-studio-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <section className="card-hub" aria-label="Your card overview" data-hp-id={UI.card.hub.section} data-hub-wallet={wallet} data-hub-platform={wallet}>
          <CardPreviewPanel kind={rev.kind} config={rev.config} design={rev.design} cardName={shopName} shopName={rev.shopName}
            logoUrl={rev.logoUrl} rewardText={rev.rewardText} wallet={wallet} setWallet={setWallet}
            intro={<>
              <h1 tabIndex={-1}>Your card</h1>
              <p>{nums.data ? `${plural(cards, 'person has', 'people have')} it, ${inWallet} in their Wallet.` : '\u00a0'}</p>
            </>} />
          <div className="card-hub-actions">
            <A className="card-hub-tile" data-hub-tile="design" data-hp-id={UI.card.hub.design} href="/app/card/design"><span>Change your card</span><strong>{shopName}</strong><span className="hub-seal" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[rev.design.symbol]}</svg></span>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="earn" data-hp-id={UI.card.hub.earn} href="/app/programs"><span>What they earn</span><div className="hub-earn-summary"><strong>{earn.big}</strong><span>{rev.kind === 'stamps' ? `${total === 1 ? 'stamp' : 'stamps'}, then ${rewardMidSentence(reward)}` : earn.line}</span></div>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="full" data-hp-id={UI.card.hub.full} href="/app/reward"><span>When it’s full</span><strong>{stampKind ? effectName(effect) : 'Reward moment'}</strong><span className="hub-art" aria-hidden="true">✷</span>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="join" data-hp-id={UI.card.hub.join} href="/app/join-page"><span>The page they join on</span><strong>Join link, buttons and preview</strong><span className="hub-art" aria-hidden="true">✷</span>{arrow}</A>
            <A className="card-hub-tile" data-hub-tile="print" data-hp-id={UI.card.hub.print} href="/app/poster"><span>Print the code</span><strong>Counter sign and poster</strong><span className="hub-qr" aria-hidden="true">{qr && <img className="hp-practice-qr" width={216} height={216} alt="" src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`} />}</span>{arrow}</A>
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
  // card-section (f): leaving without Done never publishes; the draft stays for this tab and the overview says so.
  useEffect(() => { keepDraft(tid, dirty ? d : null); }, [tid, d, dirty]);
  // A save that finished on another page (setup's Done) leaves its confirmation here.
  const [flash, setFlashText] = useState<string | null>(() => takeFlash(tid));
  const confirm = useConfirm();
  const [wallet, setWallet] = usePreviewPlatform();
  const [stage, setStage] = useState<'auto' | 'empty' | 'mid' | 'full' | `n${number}`>('auto');
  const saver = useSaver();
  const nums = useApi<{ cards: number }>(`/api/t/${tid}/numbers?days=30`);
  const cards = nums.data?.cards ?? 0;
  const heading = useRef<HTMLHeadingElement>(null);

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
    if (part === 'kind') {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else heading.current?.focus();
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
  const gift = stampKind ? previewStampGift(cfg.gift, cfg.stamps) : undefined;
  const giftBalance = part === 'gift' ? gift?.at : undefined;
  const partFilled = part === 'reward' && stampKind ? cfg.stamps - 1 : undefined;
  // Preview at a chosen balance: empty, halfway or full (the reward-ready state); "auto" follows the part being edited.
  const partSample = giftBalance ?? (stampKind && stage !== 'auto' ? (stage === 'empty' ? 0 : stage === 'full' ? cfg.stamps : stage === 'mid' ? Math.floor(cfg.stamps / 2) : Math.min(cfg.stamps, Number(stage.slice(1)))) : partFilled);

  const stampsChanged = (d.kind === 'stamps' || d.kind === 'spin') && d.kind === rev.kind && (d.config as KindConfig['stamps']).stamps !== (rev.config as KindConfig['stamps']).stamps;
  const runPublish = async () => {
    // card-section fix 4: a lower stamp count asks the server who it affects first
    if (!(await confirmStampDrop(tid, rev, { kind: d.kind, config: d.config }, confirm.ask))) return { ok: false, text: '' };
    let text = '';
    const ok = await saver.run(async () => {
      const r = await publishFull(tid, program!, d);
      setProgram(r.program);
      keepDraft(tid, null);
      setD(draftFrom(r.program.revision!));
      text = publishedText(r, { stampsChanged, kind: d.kind });
      return r;
    }, () => text);
    return { ok, text };
  };
  const doPublish = async () => { setFlashText(null); const r = await runPublish(); if (r.ok) setFlashText(r.text); };
  /** Done (every part): publish what is set (parts never opened keep their defaults), confirm it, and return to the designer overview. */
  const doDone = async () => {
    setFlashText(null);
    if (!dirty) { keepDraft(tid, null); navigate(CARD_DESIGN_PATH); return; }
    const r = await runPublish();
    if (r.ok) { setFlashText(r.text); navigate(CARD_DESIGN_PATH); }
  };

  const kindDrafts = useMemo(() => Object.fromEntries(KIND_ORDER.map((k) =>
    [k, k === d.kind ? d : { ...d, kind: k, config: kindDefaults(k, d.placeType, d) }]
  )) as Record<ProgramKind, CardDraft>, [d]);
  const idx = part ? parts.indexOf(part) : -1;
  const next = idx >= 0 && idx < parts.length - 1 ? parts[idx + 1]! : null;
  const shopLabel = d.shopName || rev.shopName;
  const total = stampKind ? (cfg.stamps as number) : null;
  // Tap a stamp to preview a balance (sample only, nothing is stamped); otherwise follow the part being edited.
  const shown = stampKind ? Math.min(total!, partSample ?? sampleFilled(total!)) : 0;
  const tapSlot = (tap: number) => { const n = tap === shown ? 0 : tap; setStage(n === 0 ? 'empty' : n >= total! ? 'full' : `n${n}`); };
  const { code: tileCurrency } = useCurrency();
  const membership = d.kind === 'membership' ? d.config as KindConfig['membership'] : null;
  const reward = stampKind ? (cfg.reward ?? cfg.line ?? '') : partValue(parts[1]!, d.kind, d.config, { name: shopLabel });
  // Ram's prototype title ("<Shop> stamp card"); see protoPassTitle for how it relates to the real pass title.
  // card-section: a card name of its own is the title; a card named like the shop keeps "<name> stamp card"
  const title = protoPassTitle(rev.shopName, d.kind, shopLabel);
  // design-2: stamp-like kinds draw the studio phone; every other kind draws its one shared pass (a single Google
  // phone or the Apple card), never a pass nested inside the studio phone.
  const frame = d.kind !== 'stamps' && isProgrammeKind(d.kind) ? (
    // every other kind: the ported programme dashboard face (program-studio.js programmeWallet), in its start state
    <ProgrammeScope kind={d.kind} variant="dashboard">
      <ProgrammeFrame kind={d.kind} config={d.config} design={d.design} shopName={shopLabel} logoUrl={d.logoUrl} member={CARD_SAMPLE_MEMBER} platform={wallet} mode={d.kind === 'points' ? 'setup' : 'start'} editor practice={giftBalance} />
    </ProgrammeScope>
  ) : (
    <StudioFrame
      platform={wallet}
      kind={d.kind}
      design={d.design}
      shopName={shopLabel}
      title={title}
      reward={reward}
      rule={stampKind ? `One stamp per paid visit. Collect ${total} stamps for ${rewardMidSentence(reward)}.` : earnSummary(d.kind, d.config).line}
      logoUrl={d.logoUrl}
      n={shown}
      count={total ?? 1}
      previewGift={gift}
      member={CARD_SAMPLE_MEMBER}
      code={CARD_SAMPLE_CODE}
      inStudio
      onSlot={stampKind ? tapSlot : undefined}
    />
  );

  return (
    <div className="hp-desk hp-studio-page">
      <div className="desk-shell dark-desk studio-editorial-page"><div className="dark-main"><div className="desk-workarea" data-desk-page="card"><div className="desk-content">
        <div className="hp-card-editor card-editor-bento studio-workspace studio-bento-layout studio-shared-layout">
          <article id="card-editor-live-preview" data-gift-focus={part === 'gift' || undefined} className="desk-panel desk-mobile-studio studio-shared-preview" aria-label="Live preview">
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
            <div key={`${d.kind}:${wallet}:${part ?? 'overview'}`} id="studio-frame" className="studio-frame" tabIndex={-1} aria-live="polite">{frame}</div>
            <p className="studio-note">
              {d.kind === 'stamps' ? (wallet === 'google' ? 'Tap the stamps to preview progress. This is the picture Google Wallet shows. No real stamps are added.' : 'Tap a stamp to preview progress. Apple Wallet is a design preview for now. No real stamps are added.') : d.kind === 'points' ? 'Sample customer. Points cards cannot be saved to Wallet yet.' : wallet === 'apple' ? 'Apple Wallet is a design preview for now.' : 'The pass as Google Wallet lists it.'}
            </p>
            <p className="studio-note">{cards === 0 ? 'Nobody has this card yet.' : `${plural(cards, 'person has', 'people have')} this card.`}</p>
          </article>
          <MiniPreview
            title={title}
            status={stampKind ? `${shown} of ${total} stamps${gift ? ` · gift at stamp ${gift.at}` : ''}` : KIND_META[d.kind]?.name ?? 'Your card'}
            art={d.kind === 'stamps' ? renderStampArt({ design: d.design, n: shown, count: total ?? 1, shopName: shopLabel, logoUrl: d.logoUrl, previewGift: gift }).replace('class="stamp-panel"', 'class="stamp-panel-mini"') : null}
            design={d.design}
            part={part}
          />
          <div className="studio-side">
            <form className="desk-panel studio-bento-form" id="desk-card-form" data-studio-view={part ?? 'overview'} noValidate onSubmit={(e) => { e.preventDefault(); if (dirty) doPublish(); }}>
              {!part ? (
                <>
                  {flash && <p className="card-editor-flash" role="status" data-hp-id={UI.cardDesigner.flash}>{flash}</p>}
                  <h2 id="studio-bento-title" ref={heading} tabIndex={-1}>Change your card</h2>
                  {dirty && <p className="card-editor-unpublished" data-hp-id={UI.cardDesigner.unpublished}><strong>Unpublished changes</strong> They stay in this preview until you publish them.</p>}
                  <div id="studio-overview" className="studio-bento-grid" role="group" aria-label="Card settings">
                    {parts.map((p) => {
                      const v = partValue(p, d.kind, d.config, { name: shopLabel, currency: tileCurrency });
                      const label = `${PART_LABEL[p]}${v && !['colours', 'background', 'stamp'].includes(p) ? `: ${v}` : ''}`;
                      return (
                        <button key={p} type="button" className="studio-bento-tile" data-studio-tile={TILE_KEY[p] ?? 'reward'} data-part={p} aria-label={label} title={label} onClick={() => open(p)}>
                          <span className="studio-tile-label">{PART_LABEL[p]}</span>
                          {bentoSummary(p, {
                            kind: d.kind, design: d.design, shopName: shopLabel, logoUrl: d.logoUrl, count: (cfg.stamps ?? cfg.visits ?? 0) as number, value: v,
                            allowance: membership ? { period: membership.period, name: membership.planName } : undefined,
                          })}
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
                    <StudioKindChooser drafts={kindDrafts} current={rev.kind}
                      currency={tileCurrency} onUse={(draft) => toSetup(draft.kind, draft)} />
                  </fieldset>
                  ) : (
                  <fieldset data-studio-panel={TILE_KEY[part] ?? part} className="k-part hp-studio-part">
                    <PartEditor part={part} d={d} set={set} headingRef={heading} tid={tid}
                      artwork={part === 'background' && <LiveCardArtwork kind={d.kind} config={d.config} design={d.design} shopName={shopLabel} logoUrl={d.logoUrl}
                        platform={wallet} mode="start" stampCount={total ?? 1} stampBalance={shown} />} />
                  </fieldset>
                  )}
                  <div className="studio-focus-actions desk-actions">
                    <button type="button" className="editor-action" aria-label={dirty ? 'Done: publish these settings and finish' : 'Done: finish'} disabled={saver.busy} onClick={doDone} data-hp-id={UI.card.designer.done}>Done</button>
                    {next && <button type="button" className="editor-action editor-action--publish" onClick={() => open(next)}>Next: {PART_LABEL[next]} →</button>}
                  </div>
                  {dirty && <p className="studio-note card-editor-done-hint">Done publishes these changes. Back to your card keeps them as an unpublished draft.</p>}
                </>
              )}
              <div className="desk-actions studio-save-actions">
                <button className="desk-btn" type="submit" disabled={!dirty || saver.busy}>{dirty ? 'Publish changes' : 'Published'}</button>
                <button type="button" className="desk-btn desk-btn-alt" disabled={!dirty || saver.busy} onClick={() => { saver.setStatus(null); keepDraft(tid, null); setD(draftFrom(rev)); }}>Discard edits</button>
              </div>
              {confirm.node}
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
  if (part === 'stamp') art = <span className="k-art"><span className="k-seal" style={{ width: 84, height: 84, background: d.design.stampColor, color: inkOn(d.design.stampColor) }}><Glyph s={d.design.symbol} /></span></span>;
  if (part === 'kind') art = <span className="k-art"><CardKindIcon kind={d.kind} /></span>;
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

function PrepaidAmounts({ amounts, symbol, currency, onChange }: { amounts: number[]; symbol: string; currency: string; onChange: (cents: number[]) => void }) {
  // Keep the four fields stable while editing. Only compact blanks when writing the draft.
  const [values, setValues] = useState(() => Array.from({ length: MAX_PREPAID_AMOUNTS }, (_, i) => { const val = amounts[i]; return val != null && val > 0 ? String(val / 100) : ''; }));
  const toCents = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(whole) * 100 + Number(fraction.padEnd(2, '0')) : -1;
  };
  const cents = values.filter(Boolean).map(toCents);
  const invalid = (n: number) => !Number.isSafeInteger(n) || n < 100 || n > PREPAID_MAX_TOP_UP_CENTS;
  const error = !cents.length ? 'Enter at least one top-up amount.'
    : cents.some(invalid) ? 'Use amounts from 1 to 10,000, with no more than two decimal places.'
    : new Set(cents).size !== cents.length ? 'Use a different amount for each top-up option.' : null;
  return <>
    <span className="k-grid3">
      {values.map((value, i) => (
        <Field key={i} label={`Amount ${i + 1} in ${currency}`}>
          <span className="k-affix"><span aria-hidden="true">{symbol}</span>
            <input className="k-input" type="number" inputMode="decimal" min={1} max={PREPAID_MAX_TOP_UP_CENTS / 100} step=".01"
              value={value} onChange={(e) => {
                const next = values.map((v, j) => i === j ? e.target.value : v);
                setValues(next);
                onChange(next.filter(Boolean).map((value) => {
                  const parsed = toCents(value);
                  return invalid(parsed) ? -1 : parsed;
                }));
              }} />
          </span>
        </Field>
      ))}
    </span>
    {error && <p className="k-err" role="status">{error}</p>}
  </>;
}

function NumberStepper({ label, inputLabel = 'Visit count', step = 1, fewer = 'Fewer visits', more = 'More visits', unit, value, min, max, ticks, onChange }: { label: string; inputLabel?: string; step?: number; fewer?: string; more?: string; unit: string; value: number; min: number; max: number; ticks: number[]; onChange: (value: number) => void }) {
  return <>
    <div className="hp-pack-count">
      <label><input className="k-input" aria-label={inputLabel} type="number" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><span>{unit}</span></label>
      <div className="hp-pack-steppers">
        <button type="button" className="k-roundbtn" aria-label={fewer} disabled={value <= min} onClick={() => onChange(Math.max(min, Math.min(max, Math.ceil(value / step) * step - step)))}>−</button>
        <button type="button" className="k-roundbtn" aria-label={more} disabled={value >= max} onClick={() => onChange(Math.max(min, Math.min(max, Math.floor(value / step) * step + step)))}>+</button>
      </div>
    </div>
    <Slider label={label} min={min} max={max} step={step} value={Math.max(min, Math.min(max, value))} onChange={onChange} ticks={ticks} />
  </>;
}

function CardPrice({ cents, label, symbol, onChange }: { cents: number; label: string; symbol: string; onChange: (cents: number) => void }) {
  const [value, setValue] = useState(cents > 0 ? String(cents / 100) : '');
  return <Field label={label}>
    <span className="k-affix"><span aria-hidden="true">{symbol}</span>
      <input className="k-input" type="number" min={1} max={10000} step=".01" inputMode="decimal" value={value}
        onChange={(e) => {
          const raw = e.target.value;
          const [whole, fraction = ''] = raw.split('.');
          const n = /^\d+(?:\.\d{1,2})?$/.test(raw) ? Number(whole) * 100 + Number(fraction.padEnd(2, '0')) : -1;
          setValue(raw);
          onChange(n >= 100 && n <= 1_000_000 ? n : -1);
        }} />
    </span>
  </Field>;
}

export function PartEditor({ part, d, set, headingRef, tid, wheelInPreview = false, artwork }: { part: PartId; wheelInPreview?: boolean; d: CardDraft; set: Setter; headingRef: React.RefObject<HTMLHeadingElement | null>; tid: string | null; artwork?: ReactNode }) {
  const c = d.config as any;
  const { symbol: cur, code: currencyCode } = useCurrency();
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
          <p className="k-help">Every spin wins a prize. Customers can see these rounded chances on their web card.</p>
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
              <Field label="What is the gift?" error={!c.gift.text.trim() ? 'Name the gift.' : null}>
                <input className="k-input" placeholder={place.gift} maxLength={40} value={c.gift.text} aria-invalid={!c.gift.text.trim() || undefined} onChange={(e) => cfg((x) => (x.gift.text = e.target.value))} />
              </Field>
              <span className="k-field">
                <span>At which stamp?</span>
                <strong aria-live="polite">{at} of {c.stamps}{at === Math.round(c.stamps / 2) ? ', the middle' : ''}</strong>
                <Slider label="The stamp that earns the gift" min={2} max={c.stamps - 1} value={at} onChange={(n) => cfg((x) => (x.gift.atStamp = n))} />
              </span>
              <p className="k-help">The gift unlocks at this stamp. To claim it, the customer shows their card and staff tap Give the gift. Previewing it does not add stamps or award anything.</p>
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
              <NumberStepper label={`Points for every ${cur}1 spent`} inputLabel="Points per unit of spend" fewer="Fewer points per purchase" more="More points per purchase"
                unit={`${c.pointsPerEuro === 1 ? 'point' : 'points'} for every ${cur}1`} min={1} max={20} ticks={[1, 5, 10, 15, 20]} value={c.pointsPerEuro} onChange={(n) => cfg((x) => (x.pointsPerEuro = n))} />
              <p className="k-help">This previews what a customer would earn from the bill. Points checkout is not enabled yet.</p>
            </>
          ) : (
            <>
              <NumberStepper label="Points for each visit" inputLabel="Points per visit" fewer="Fewer points per visit" more="More points per visit"
                unit={`${c.pointsPerVisit === 1 ? 'point' : 'points'} a visit`} min={1} max={50} value={c.pointsPerVisit} onChange={(n) => cfg((x) => (x.pointsPerVisit = n))} ticks={[1, 10, 20, 30, 40, 50]} />
              <p className="k-help">Each qualifying visit earns the same number of sample points.</p>
            </>
          )}
        </>
      );
    case 'rewards': {
      const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode, minimumFractionDigits: 0, maximumFractionDigits: 2 });
      const threshold = (points: number) => {
        if (!Number.isInteger(points) || points < 1 || points > 100_000) return 'Enter 1 to 100,000 points';
        if (c.earnBy === 'spend') return `After ${money.format(Math.ceil(points * 100 / c.pointsPerEuro) / 100)} spent`;
        const visits = Math.ceil(points / c.pointsPerVisit);
        return `After ${visits} ${visits === 1 ? 'visit' : 'visits'}`;
      };
      return (
        <>
          <H sub="One to five rewards, and the points each one costs.">What can they get with points?</H>
          {c.rewards.map((r: { title: string; points: number }, i: number) => (
            <span key={i} className="k-prizerow">
              <Field label={`Reward ${i + 1}`}><input className="k-input" value={r.title} maxLength={40} onChange={(e) => cfg((x) => (x.rewards[i].title = e.target.value))} /></Field>
              <Field label={`Points for reward ${i + 1}`}><input className="k-input" type="number" min={1} max={100000} step={1} value={r.points || ''} onChange={(e) => cfg((x) => (x.rewards[i].points = Number(e.target.value)))} /></Field>
              <span className="k-help">{threshold(r.points)}</span>
              <button type="button" className="k-link" disabled={c.rewards.length <= 1} onClick={() => cfg((x) => x.rewards.splice(i, 1))} aria-label={`Remove ${r.title || `reward ${i + 1}`}`}>Remove</button>
            </span>
          ))}
          <span className="k-actions"><button type="button" className="k-btn" disabled={c.rewards.length >= 5} onClick={() => cfg((x) => { const max = Math.max(...x.rewards.map((r: {points: number}) => r.points)); x.rewards.push({ title: '', points: Math.min(100000, Math.max(1, max + 50)) }); })}><Icon name="plus" size={18} /> Add a reward</button></span>
        </>
      );
    }
    case 'points-welcome':
      return <>
        <H sub="Set a sample starting balance for a new customer. This does not award real points.">Points just for joining?</H>
        <NumberStepper label="Points for joining" inputLabel="Welcome points" fewer="Fewer welcome points" more="More welcome points"
          unit={c.welcomePoints === 0 ? 'No welcome points' : c.welcomePoints === 1 ? 'welcome point' : 'welcome points'} min={0} max={100} value={c.welcomePoints} ticks={[0, 25, 50, 75, 100]} onChange={(n) => cfg((x) => { x.welcomePoints = n; })} />
      </>;
    case 'points-expiry':
      return <>
        <H sub="Counted from the last qualifying visit. Try the rule in Review. No real balances expire and no reminders are sent.">When do unused points end?</H>
        <Options label="Points expiry" cols={2} value={String(c.expiryMonths ?? 'never')}
          options={[[ 'never', 'Never' ], ...[6, 12, 24].map((n): [string, string] => [String(n), `After ${n} months`])]}
          onChange={(v) => cfg((x) => { x.expiryMonths = v === 'never' ? null : Number(v); })} />
      </>;
    case 'levels':
      return (
        <>
          <H sub="Set the visits needed for each level and the perks, if any. In this preview, sample visits only move customers up.">Which levels, and what does each one get?</H>
          {c.levels.map((l: { name: string; after: number; perk?: string | null }, i: number) => (
            <span key={i} className="k-levelrow">
              <Field label={`Level ${i + 1} name`}><input className="k-input" value={l.name} maxLength={24} onChange={(e) => cfg((x) => (x.levels[i].name = e.target.value))} /></Field>
              {i === 0 ? <span className="k-help">from the first visit</span> : (
                <Field label={`Visits for ${l.name || `level ${i + 1}`}`}><input className="k-input" type="number" min={1} max={1000} value={l.after} step={1} onChange={(e) => cfg((x) => (x.levels[i].after = Number(e.target.value)))} /></Field>
              )}
              <Field label={`Perk for ${l.name || `level ${i + 1}`}`}><input className="k-input" placeholder="A perk (optional)" maxLength={60} value={l.perk ?? ''} onChange={(e) => cfg((x) => (x.levels[i].perk = e.target.value || null))} /></Field>
              {i > 0 && <button type="button" className="k-link" disabled={c.levels.length <= 2} onClick={() => cfg((x) => x.levels.splice(i, 1))}>Remove {l.name}</button>}
            </span>
          ))}
          <span className="k-actions"><button type="button" className="k-btn" disabled={c.levels.length >= 5 || c.levels.at(-1).after >= 1000} onClick={() => cfg((x) => {
                const names = new Set(x.levels.map((tier: {name: string}) => tier.name.trim().toLowerCase()));
                const name = ['Platinum', 'Diamond', 'Elite', 'VIP', 'Premier'].find((title) => !names.has(title.toLowerCase()))!;
                x.levels.push({ name, after: Math.min(1000, x.levels.at(-1).after + 10), perk: null });
              })}><Icon name="plus" size={18} /> Add a level</button></span>
          {c.levels.some((l: { after: number }, i: number) => i > 0 && l.after <= c.levels[i - 1].after) && <p className="k-err">Each level needs more visits than the one before.</p>}
        </>
      );
    case 'topups':
      return (
        <>
          <H sub="Set one to four sample top-up amounts. Leave unused boxes empty.">How much can they top up?</H>
          <PrepaidAmounts amounts={c.amountsCents} symbol={cur} currency={currencyCode} onChange={(amounts) => cfg((x) => { x.amountsCents = amounts; })} />
          <p className="k-banner k-banner--warn">Design only. This does not take payments or store customer credit.</p>
        </>
      );
    case 'bonus': {
      const top = Math.max(0, ...c.amountsCents);
      const format = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode }).format(n / 100);
      return (
        <>
          <H sub="A little extra is why people pay upfront.">Extra credit on every top-up?</H>
          <NumberStepper label="Extra credit" inputLabel="Extra credit, in percent" fewer="Less extra credit" more="More extra credit"
            unit="percent extra" min={0} max={30} step={5} ticks={[0, 5, 10, 15, 20, 25, 30]} value={c.bonusPercent}
            onChange={(n) => cfg((x) => (x.bonusPercent = n))} />
          <p className="k-help">{top > 0 ? `Example: ${format(top)} paid gives ${format(top + prepaidBonusCents(top, c.bonusPercent))} in sample credit.` : 'Set a top-up amount to see an example.'}</p>
        </>
      );
    }
    case 'visits':
      return (
        <>
          <H sub="What one member can use each period.">How many visits a {c.period}?</H>
          <Seg label="Membership period" value={c.period} options={[['month', 'Every month'], ['week', 'Every week']]} onChange={(v) => cfg((x) => { x.period = v; if (/^(Monthly|Weekly) membership$/.test(x.planName)) x.planName = v === 'month' ? 'Monthly membership' : 'Weekly membership'; })} />
          <NumberStepper label={`Visits a ${c.period}`} unit={`${c.visits === 1 ? 'visit' : 'visits'} a ${c.period}`} value={c.visits} min={1} max={30} ticks={[1, 10, 20, 30]} onChange={(n) => cfg((x) => { x.visits = n; })} />
          <Field label="Plan name"><input className="k-input" value={c.planName} maxLength={40} onChange={(e) => cfg((x) => (x.planName = e.target.value))} /></Field>
        </>
      );
    case 'price':
      if (d.kind === 'membership') {
        const format = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode }).format(n / 100);
        return <>
          <H sub="Set a sample membership price. This does not start billing.">What does it cost a {c.period}?</H>
          <CardPrice key={c.period} cents={c.priceCents} label={`Price a ${c.period} in ${currencyCode}`} symbol={cur} onChange={(n) => cfg((x) => { x.priceCents = n; })} />
          {c.priceCents >= 100 && <p className="k-help">That is {format(Math.round(c.priceCents / c.visits))} a visit, for {plural(c.visits, 'visit')}.</p>}
        </>;
      }
      return (
        <>
          <H sub="Set a sample price for the whole pack. This does not take a payment.">What does the pack cost?</H>
          <CardPrice cents={c.priceCents} label={`Price of the pack in ${currencyCode}`} symbol={cur} onChange={(n) => cfg((x) => { x.priceCents = n; })} />
          {c.priceCents >= 100 && <p className="k-help">That is {new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode }).format(Math.round(c.priceCents / c.visits) / 100)} a visit, for {plural(c.visits, 'visit')}.</p>}
        </>
      );
    case 'pack': {
      const resize = (n: number) => cfg((x) => {
        if (x.packName === `${x.visits} visit pack`) x.packName = `${n} visit pack`;
        x.visits = n;
      });
      return (
        <>
          <H sub="Customers pay upfront. Each visit uses one place in the pack.">How many visits in a pack?</H>
          <NumberStepper label="Visits in a pack" unit="visits" value={c.visits} min={2} max={20} ticks={[2, 5, 10, 15, 20]} onChange={resize} />
          <Field label="Pack name"><input className="k-input" value={c.packName} maxLength={40} onChange={(e) => cfg((x) => (x.packName = e.target.value))} /></Field>
        </>
      );
    }
    case 'offer':
      return (
        <>
          <H sub="Each customer can use it once. Try it on Review.">What is the offer?</H>
          <Options label="Offer" value={place.offers.includes(c.offer) ? c.offer : null} options={place.offers.map((o) => [o, o])} onChange={(v) => cfg((x) => (x.offer = v))} />
          <Field label="Or write your own"><input className="k-input" placeholder="Your own offer" maxLength={60} value={place.offers.includes(c.offer) ? '' : c.offer} onChange={(e) => cfg((x) => (x.offer = e.target.value))} /></Field>
        </>
      );
    case 'days': {
      if (d.kind === 'visit_pack') {
        const choices: [string, string][] = [['90', '3 months'], ['180', '6 months'], ['365', 'A year'], ['none', 'No end date']];
        const selected = c.validDays === null ? 'none' : String(c.validDays);
        return <>
          <H sub="Counted from the day they buy the pack. The preview uses a sample pack bought today.">How long do they have to use it?</H>
          <Options label="Time to use it" cols={2} value={choices.some(([v]) => v === selected) ? selected : null} options={choices}
            onChange={(v) => cfg((x) => { x.validDays = v === 'none' ? null : Number(v); })} />
          <Field label="Or your own number of days"><input className="k-input" type="number" min={7} max={730} step={1} inputMode="numeric"
            placeholder="120" value={c.validDays || ''} onChange={(e) => cfg((x) => { x.validDays = Number(e.target.value); })} /></Field>
        </>;
      }
      const opts: [string, string][] = [['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['60', '60 days'], ['90', '3 months'], ['none', 'No end date']];
      const val = c.days == null ? 'none' : String(c.days);
      return (
        <>
          <H sub="Counted from the day they add the card. The date shown is an example for a card added today.">How long do they have to use it?</H>
          <Options label="Time to use it" cols={2} value={opts.some(([v]) => v === val) ? val : null} options={opts} onChange={(v) => cfg((x) => (x.days = v === 'none' ? null : Number(v)))} />
          <Field label="Or your own number of days"><input className="k-input" type="number" min={1} max={730} step={1} inputMode="numeric" placeholder="45" value={c.days || ''} onChange={(e) => cfg((x) => (x.days = Number(e.target.value)))} /></Field>
        </>
      );
    }
    case 'print':
      return (
        <>
          <H sub="Shown under Small print in both Wallet previews. Leave it empty if there are no terms.">Any small print?</H>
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
          <H sub={d.kind === 'challenge' ? 'Your stamp appears on day markers in the Stamps layout.' : d.kind !== 'stamps' && d.kind !== 'spin' ? 'Choose the mark shown on the card. This does not change how customers earn.' : 'Choose a stamp and see it on your Wallet preview.'}>What is your stamp?</H>
          <StampPart key={d.kind} d={d} set={set} tid={tid} />
        </>
      );
    case 'name':
      return <NamePart d={d} set={set} tid={tid} H={H} />;
    default:
      return <H>{PART_LABEL[part]}</H>;
  }
}

function StampPart({ d, set, tid }: { d: CardDraft; set: Setter; tid: string | null }) {
  // Preview an empty logo slot without saving logo mode until an image exists.
  const [choosingLogo, setChoosingLogo] = useState(false);
  const design = choosingLogo && !d.logoUrl ? { ...d.design, stampStyle: 'logo' as const } : d.design;
  return (
    <StampStage
      design={design}
      shopName={d.shopName}
      logoUrl={d.logoUrl}
      businessSymbol={placeById(d.placeType).symbol}
      onSymbol={(symbol) => set((x) => ({ ...x, design: { ...x.design, symbol } }))}
      onEdge={(edge) => set((x) => ({ ...x, design: { ...x.design, stampEdge: edge === 'round' ? undefined : edge } }))}
      onStyle={(style) => {
        setChoosingLogo(style === 'logo' && !d.logoUrl);
        if (style !== 'logo' || d.logoUrl) set((x) => ({ ...x, design: { ...x.design, stampStyle: style } }));
      }}
      logoTools={design.stampStyle === 'logo' ? (
        <LogoPicker tid={tid} logoUrl={d.logoUrl}
          onUpload={(r) => {
            setChoosingLogo(false);
            set((x) => ({ ...x, logoUrl: r.url, logoAssetId: r.assetId, design: { ...x.design, stampStyle: 'logo' } }));
          }} />
      ) : null}
    />
  );
}

function LogoPicker({ logoUrl, tid, onUpload, onRemove }: {
  logoUrl: string | null;
  tid: string | null;
  onUpload: (result: { assetId: string; url: string }) => void;
  onRemove?: () => void;
}) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  return (
    <div className="k-field hp-stamp-logo-tools" role="group" aria-label="Logo upload" aria-busy={busy}>
      <div className="k-actions">
        {onRemove && logoUrl && <img src={logoUrl} alt="Your logo" width={56} height={56} style={{ borderRadius: 12, objectFit: 'contain' }} />}
        <button type="button" className="k-btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Uploading…' : logoUrl ? 'Change your logo' : 'Add your logo'}</button>
        {onRemove && logoUrl && <button type="button" className="k-link" disabled={busy} onClick={onRemove}>Remove</button>}
      </div>
      <input ref={file} type="file" aria-label="Upload shop logo" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        const id = ++request.current;
        setErr(null);
        setBusy(true);
        try {
          if (!tid) throw new Error('Add your logo after you save the card.');
          const r = await uploadLogo(tid, f);
          if (request.current === id) onUpload(r);
        } catch (ex) {
          if (request.current === id) setErr((ex as Error).message);
        } finally {
          if (request.current === id) setBusy(false);
        }
      }} />
      <small className="k-help">PNG, JPG or WebP up to 256 KB. A square or transparent PNG works best.</small>
      {err && <small className="k-err" role="alert">{err}</small>}
    </div>
  );
}

function NamePart({ d, set, tid, H }: { d: CardDraft; set: Setter; tid: string | null; H: (p: { children: ReactNode; sub?: ReactNode }) => ReactNode }) {
  return (
    <>
      {H({ children: 'Your card’s name and logo' })}
      <Field label="Card name" help="The name on the card and in Wallet. Your shop’s own name is in Shop details." error={d.shopName.trim().length < 2 ? 'At least 2 letters' : null}>
        <input className="k-input" value={d.shopName} maxLength={40} onChange={(e) => set((x) => ({ ...x, shopName: e.target.value }))} />
      </Field>
      <LogoPicker tid={tid} logoUrl={d.logoUrl}
        onUpload={(r) => set((x) => ({ ...x, logoUrl: r.url, logoAssetId: r.assetId }))}
        onRemove={() => set((x) => ({ ...x, logoUrl: null, logoAssetId: null, design: { ...x.design, stampStyle: x.design.stampStyle === 'logo' ? 'symbol' : x.design.stampStyle } }))} />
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


/**
 * roadmap3 bug 8 (21 Dec 2026): on a phone the live preview sits above the form, so editing a part scrolls it out of
 * view. Once the preview has scrolled UP past the app header (less than a fifth of it shows below the header, its top
 * is above the header and its Apple / Google toolbar is gone too) and the form is on screen, a compact copy of the card
 * rides under the header: the same stamp band the preview draws (renderStampArt, same inputs), the title and the
 * balance, and a button back to the full preview. It never covers a control:
 *  - it only shows once every control of the live preview is above the header;
 *  - the Stamp part keeps it hidden: that part has its own large stamp stage (and its edge / style choices sit at the
 *    top of the form, right where the compact copy would ride);
 *  - while it shows, the page's scroll padding grows by its height, so focusing or scrolling to a field stops below it.
 * Visibility is worked out from the layout on every scroll frame (and on the IntersectionObserver with a header-aware
 * rootMargin), and written straight to the element, so it is never a frame behind a scroll. Phones only (CSS shows it
 * at <= 760 px); hidden from assistive tech while hidden.
 */
function MiniPreview({ title, status, art, design, part }: { title: string; status: string; art: string | null; design: CardDesign; part: string | null }) {
  const ref = useRef<HTMLElement>(null);
  const blocked = part === 'stamp';
  useEffect(() => {
    const el = ref.current;
    const preview = document.getElementById('studio-frame');
    const article = document.getElementById('card-editor-live-preview');
    const form = document.getElementById('desk-card-form');
    const root = document.documentElement;
    const hide = () => { if (el) el.hidden = true; root.style.removeProperty('scroll-padding-top'); };
    if (!el || !preview || !form || blocked || typeof IntersectionObserver === 'undefined') { hide(); return; }
    const headerBottom = () => { const h = document.querySelector('.hp-deck'); return h ? Math.max(0, Math.round(h.getBoundingClientRect().bottom)) : 0; };
    const phone = matchMedia('(max-width: 760px)'); // the CSS breakpoint the compact copy shows at
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = headerBottom();
      const vh = innerHeight;
      const p = preview.getBoundingClientRect();
      const seen = Math.max(0, Math.min(p.bottom, vh) - Math.max(p.top, top));
      const tools = article?.firstElementChild?.getBoundingClientRect();
      const previewOut = p.height > 0 && seen / p.height < 0.2 && p.top < top && (!tools || tools.bottom <= top);
      const f = form.getBoundingClientRect();
      const formIn = f.bottom > top && f.top < vh;
      const show = phone.matches && previewOut && formIn;
      el.style.top = `${top + 8}px`;
      if (el.hidden === show) el.hidden = !show;
      if (show) root.style.setProperty('scroll-padding-top', `${top + 16 + el.getBoundingClientRect().height}px`);
      else root.style.removeProperty('scroll-padding-top');
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(update); };
    const io = new IntersectionObserver(update, { threshold: [0, 0.2, 0.5, 1], rootMargin: `-${headerBottom()}px 0px 0px 0px` });
    io.observe(preview);
    io.observe(form);
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', soon);
    update();
    return () => { io.disconnect(); removeEventListener('scroll', update); removeEventListener('resize', soon); if (frame) cancelAnimationFrame(frame); hide(); };
  }, [blocked]);
  const back = () => {
    const frame = document.getElementById('studio-frame');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const article = document.getElementById('card-editor-live-preview');
    const h = document.querySelector('.hp-deck');
    // to the top of the live preview, just under the sticky app header (scrollIntoView would tuck it under the header)
    if (article) window.scrollBy({ top: article.getBoundingClientRect().top - (h ? h.getBoundingClientRect().bottom : 0) - 8, behavior: reduce ? 'auto' : 'smooth' });
    frame?.focus({ preventScroll: true });
  };
  return (
    <aside ref={ref} className="studio-mini-preview" aria-label="Card preview, compact" data-hp-id={UI.cardDesigner.miniPreview} hidden>
      {art
        // nosemgrep: react-dangerouslysetinnerhtml -- reviewed: renderStampArt escapes every text and URL it writes (proto-card esc/safeImageUrl); the same markup the live preview renders
        ? <span className="studio-mini-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: art }} />
        : <span className="studio-mini-art studio-mini-swatch" aria-hidden="true" style={{ background: design.cardColor, color: design.stampColor }}><i /></span>}
      <span className="studio-mini-text"><strong>{title}</strong><span>{status}</span></span>
      <button type="button" className="studio-mini-show" data-hp-id={UI.cardDesigner.miniPreviewShow} onClick={back}>Preview</button>
    </aside>
  );
}
