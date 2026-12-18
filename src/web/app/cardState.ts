/** Helpers shared by the card designer and the card sub-pages: build the save payload, kind defaults per place. */
import { api } from '../lib/api';
import type { ProgramKind, AnyKindConfig, KindConfig } from '../../shared/schemas/programs';
import { defaultKindConfig } from '../../shared/schemas/programs';
import type { CardDesign } from '../../shared/schemas/design';
import { PRESETS } from '../../shared/schemas/design';
import { KIND_META, placeById } from '../../shared/card-model';
import type { ProgramView, Revision } from './shell';

export interface CardDraft {
  kind: ProgramKind;
  config: AnyKindConfig;
  design: CardDesign;
  shopName: string;
  logoUrl: string | null;
  logoAssetId: string | null;
  placeType: string | null;
}

export function draftFrom(rev: Revision): CardDraft {
  return { kind: rev.kind, config: structuredClone(rev.config), design: { ...rev.design, cardName: rev.design.cardName ?? rev.shopName }, shopName: rev.design.cardName ?? rev.shopName, logoUrl: rev.logoUrl, logoAssetId: rev.logoAssetId, placeType: rev.placeType };
}

/** Defaults for a kind, adapted to the shop's place type (stamp count, rewards, prizes, offers). */
export function kindDefaults(kind: ProgramKind, placeType: string | null, from?: CardDraft): AnyKindConfig {
  const p = placeById(placeType);
  const base = defaultKindConfig(kind) as any;
  const prev = from?.config as any;
  if (kind === 'stamps' || kind === 'spin') {
    base.stamps = prev?.stamps ?? p.stamps;
    base.reward = prev?.reward ?? p.rewards[0];
    if (typeof prev?.firstStampFree === 'boolean') base.firstStampFree = prev.firstStampFree;
    if (prev?.earn) base.earn = prev.earn;
    if (prev?.moment) base.moment = prev.moment;
    if (prev?.gift) base.gift = prev.gift;
    if (kind === 'spin') base.prizes = (prev?.prizes as unknown) ?? [{ title: p.prizes[0], odds: 'very_often' }, { title: p.prizes[1], odds: 'sometimes' }, { title: p.prizes[2], odds: 'rarely' }];
  }
  if (kind === 'points') base.rewards = [{ title: p.rewards[0], points: 50 }, { title: p.rewards[2], points: 150 }];
  if (kind === 'coupon') base.offer = p.offers[0];
  return base as AnyKindConfig;
}

export function presetDesign(kind: ProgramKind, current: CardDesign): CardDesign {
  const pr = PRESETS.find((x) => x.id === KIND_META[kind].preset)!;
  return { ...current, cardColor: pr.card, stampColor: pr.stamp };
}

/** The body "Publish changes" sends: the draft as the new revision; the v1 columns ride along unchanged. */
export function publishBody(rev: Revision, d: CardDraft) {
  return {
    program: {
      template: rev.template,
      shopName: d.shopName.trim() || rev.shopName,
      accent: rev.accent,
      stampIcon: rev.stampIcon,
      stampsRequired: rev.stampsRequired,
      rewardText: rev.rewardText,
      rewardTerms: rev.rewardTerms,
      bookingUrl: rev.bookingUrl,
    },
    v2: { kind: d.kind, config: d.config, design: { ...d.design, cardName: d.shopName.trim() || rev.shopName }, placeType: d.placeType },
    logoAssetId: d.logoAssetId,
  };
}

/** Save a new revision (= publish). The v1 columns are kept in step by the server. */
export async function publish(tid: string, program: ProgramView, d: CardDraft): Promise<ProgramView> {
  const r = await api<{ program: ProgramView }>('PUT', `/api/t/${tid}/program`, publishBody(program.revision!, d));
  return r.program;
}

/**
 * "Done" on any setup step (the stepper, the stamp designer and the signed-out wizard): publish the draft as it
 * stands, so a step the owner never opened keeps the default it was given when the kind was picked (kindDefaults),
 * then go to the card hub. That holds for a first setup too: the prototype's Done opens the programme's own dashboard
 * (#dashboard/program/<kind>), which is the hub here, never the reward moment or the join page.
 */
export const isFirstSetup = (publishedKind: ProgramKind, kind: ProgramKind) => publishedKind !== kind;
export const DONE_TARGET = '/app/card';
export function doneTarget(_kind?: ProgramKind, _firstSetup?: boolean): string {
  return DONE_TARGET;
}

export async function uploadLogo(tid: string, file: File): Promise<{ assetId: string; url: string }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPG or WebP image.');
  if (file.size > 256 * 1024) throw new Error('The image must be 256 KB or smaller.');
  const png = await asPng(file).catch(() => null);
  const body = png ?? file;
  return api('POST', `/api/t/${tid}/program/logo`, undefined, { raw: body, contentType: body.type });
}

/**
 * Design pass 1 (P5): the Wallet hero draws "Your logo" stamps in the Worker, which reads PNG only, so a logo is
 * stored as a PNG of at most 512px (smaller again if that is over 256 KB). Null when the browser cannot convert it:
 * the original file is uploaded and the hero shows the stamp symbol for it.
 */
async function asPng(file: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
  const bmp = await createImageBitmap(file);
  for (const max of [512, 384, 256]) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(64, Math.round(bmp.width * k)), h = Math.max(64, Math.round(bmp.height * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (out && out.size <= 256 * 1024) return out;
  }
  return null;
}

export const isStampKind = (k: ProgramKind): k is 'stamps' | 'spin' => k === 'stamps' || k === 'spin';
export type StampCfg = KindConfig['stamps'] & Partial<KindConfig['spin']>;

/** Upload a data-URL logo picked in the signed-out wizard once the shop exists. */
async function dataUrlToBlob(u: string): Promise<Blob> {
  return (await fetch(u)).blob();
}

export async function pushLogo(tid: string, logoDataUrl: string | null): Promise<string | null> {
  if (!logoDataUrl) return null;
  const raw = await dataUrlToBlob(logoDataUrl);
  const blob = (await asPng(raw).catch(() => null)) ?? raw;
  const r = await api<{ assetId: string }>('POST', `/api/t/${tid}/program/logo`, undefined, { raw: blob, contentType: blob.type });
  return r.assetId;
}

/**
 * design-2: an unpublished draft carried between the designer and the setup stepper (one per shop, this tab only).
 * Nothing leaves the browser until "Publish changes".
 */
const DRAFT_KEY = (tid: string) => `huhperks.card-draft.${tid}`;
export function keepDraft(tid: string, d: CardDraft | null) {
  try {
    if (d) sessionStorage.setItem(DRAFT_KEY(tid), JSON.stringify(d));
    else sessionStorage.removeItem(DRAFT_KEY(tid));
  } catch { /* private mode: the draft lives in memory only */ }
}
export function keptDraft(tid: string): CardDraft | null {
  try {
    const v = sessionStorage.getItem(DRAFT_KEY(tid));
    return v ? (JSON.parse(v) as CardDraft) : null;
  } catch {
    return null;
  }
}
