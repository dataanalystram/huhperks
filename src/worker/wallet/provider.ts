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
}

/** What a wallet provider needs to render one member's card (Object). */
export interface MemberSnapshot {
  tenantId: string;
  memberId: string;
  memberCode: string;
  stamps: number;
  version: number;
  view: CardView;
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
  classId(programId: string): string;
  objectId(memberId: string): string;
  /** Check credentials/issuer access without changing issuer settings. */
  verifyIssuer(): Promise<ProviderResult>;
  ensureClass(p: ProgramSnapshot): Promise<ProviderResult>;
  /** Create the object if missing, else update its balance. Never decreases `version` on the provider side. */
  upsertObject(p: ProgramSnapshot, m: MemberSnapshot): Promise<ProviderResult>;
  /** URL that opens the provider's save flow for this member. */
  saveUrl(p: ProgramSnapshot, m: MemberSnapshot): Promise<string>;
  /** Mark the pass as no longer valid (member deleted their card). */
  expireObject(m: Pick<MemberSnapshot, 'memberId'>): Promise<ProviderResult>;
}
