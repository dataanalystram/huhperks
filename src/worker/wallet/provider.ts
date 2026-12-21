import type { HeroBand } from '../../shared/card-scene';
import type { CardView } from '../../shared/rules';
import type { ProgramInput } from '../../shared/program';

/** What a wallet provider needs to render a program (Class). */
export interface ProgramSnapshot extends ProgramInput {
  tenantId: string;
  programId: string;
  revisionId: string;
  revision: number;
  logoUrl: string | null;
  privacyUrl: string;
  /** v2 look and shop settings that flow into the Wallet class (optional so v1 callers and tests still build). */
  wallet?: WalletExtras;
}

/** Shop-level data shown on the pass: colours, art, links, places. All URLs are https and public. */
export interface WalletExtras {
  kind: string;
  /** The name customers see on the card: the card's own name (design.cardName), else the shop name. Never empty. */
  cardName: string | null;
  /** N12: how stamps are earned (stamp kinds), so the Reward line says visits, items or money spent. */
  earn?: { model: 'per_visit' | 'per_item' | 'per_amount'; amountPerStampCents: number } | null;
  /** The shop's currency (ISO 4217), for money in pass text. */
  currency?: string;
  cardColor: string;
  stampColor: string;
  /** v3.2: base colour of the generated stamp hero: the card colour, or a photo background's own tone. */
  heroColor?: string;
  /** v3.2 hero layering: the designer's line pattern (generator id), line colour and intensity for the generated hero.
   *  Absent for photo backgrounds, which keep the v1 hero. */
  heroPattern?: { generator: string; line: string; opacity: number };
  /** Design pass 1 (P5): the stamp face (design.stampStyle) and the faint watermark, drawn into the generated hero. */
  heroFace?: { stampStyle: 'symbol' | 'seal' | 'logo'; watermark: boolean };
  /** roadmap3: what the v5 hero draws beyond colours and pattern, exactly as the editor preview band does: stamp edge,
   *  halfway gift, Original artwork, photo (src/shared/card-scene.ts heroBandOf). Absent on snapshots from older code. */
  heroBand?: HeroBand;
  /** roadmap3: the pass header colour when it is not the card colour (Original artwork: the preview's #151515). */
  headerColor?: string;
  /** Issued Google artwork uses the same visual settings as the card designer. */
  googleArt?: { pattern: string; base: string; edge?: import('../../shared/schemas/design').StampEdge; photo?: { id: string; shade: number; crop: number } };
  /** Card Studio stamp symbol (design.symbol); picks the pre-rendered stamp artwork theme with the colours above. */
  symbol?: string;
  /** design-2: Challenge cards: the day layout and closed weekdays the hero draws, the length and the reward. */
  challenge?: { layout: 'weeks' | 'calendar' | 'count' | 'ring' | 'stamps'; closedWeekdays: number[]; days: number; reward: string };
  /** Square PNG used when the shop has not uploaded a logo. */
  fallbackLogoUrl: string;
  /** Wide banner (JPEG) for the photo backgrounds; null for line-art patterns. */
  heroImageUrl: string | null;
  website: string | null;
  /** Google review link, only when the owner switched the review prompt on. */
  reviewUrl: string | null;
  address: string | null;
  hours: string | null;
  /** Up to 10 shop locations with coordinates (Google merchantLocations: lock-screen nearby notice). */
  locations: { latitude: number; longitude: number }[];
}

/** A Wallet message (Messages tab, automations). */
export interface WalletMessage {
  id: string;
  header: string;
  body: string;
  /** TEXT_AND_NOTIFY pushes an Android notification (Google: at most 3 per pass per 24 h); TEXT only adds it to the pass. */
  notify: boolean;
  /** Optional end of display, epoch ms. */
  until?: number | null;
}

/** What a wallet provider needs to render one member's card (Object). */
export interface MemberSnapshot {
  tenantId: string;
  memberId: string;
  memberCode: string;
  /** Customer's first name, only when they ticked the consent box on joining (null otherwise: the field is hidden). */
  firstName?: string | null;
  stamps: number;
  version: number;
  view: CardView;
  /** design-2: a Challenge card's day state (src/worker/services/challenge.ts stateOf); absent for other kinds. */
  challenge?: { done: number; days: number; status: string; countsAtText: string | null; todayDone?: boolean; startWeekday: number | null; toGo: number };
}

export interface ProviderResult {
  ok: boolean;
  /** true when retrying later could succeed (429, 5xx, network) */
  retryable: boolean;
  detail: string;
}

/**
 * Provider contract shared by mock, Google and (later) Apple.
 * Implementations must be idempotent: calling ensureClass/upsertObject twice is harmless.
 */
export interface WalletProvider {
  readonly mode: 'mock' | 'google' | 'apple';
  /** Plain-language label shown to owners and staff. */
  readonly label: string;
  /** `<issuer>.huhperks_<shopid>_<programid>` */
  classId(tenantId: string, programId: string): string;
  /** `<issuer>.huhperks_<shopid>_<memberid>`: stable per member, so a saved pass is updated, never re-added. */
  objectId(tenantId: string, memberId: string): string;
  /** Check credentials/issuer access without changing issuer settings. */
  verifyIssuer(): Promise<ProviderResult>;
  ensureClass(p: ProgramSnapshot): Promise<ProviderResult>;
  /** Create the object if missing, else update its balance. Never decreases `version` on the provider side. */
  upsertObject(p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult>;
  /** URL that opens the provider's save flow for this member. */
  saveUrl(p: ProgramSnapshot, m: MemberSnapshot): Promise<string>;
  /** Mark the pass as no longer valid (member deleted their card). */
  expireObject(m: Pick<MemberSnapshot, 'memberId' | 'tenantId'>): Promise<ProviderResult>;
  /** Add a message to every holder (class) or one pass (object). */
  addMessage(target: { type: 'class' | 'object'; id: string }, msg: WalletMessage): Promise<ProviderResult>;
  /** Take one message (by its id) off a class or object; the rest stay. A message that is already gone is a success. */
  removeMessage(target: { type: 'class' | 'object'; id: string }, messageId: string): Promise<ProviderResult>;
  /** Read a class/object back from the provider (staging diagnostics only). null = not found. */
  readBack(target: { type: 'class' | 'object'; id: string }): Promise<Record<string, unknown> | null>;
}
