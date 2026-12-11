import { MAX_STAMPS, MIN_STAMPS } from './rules';

export type TemplateId = 'barber' | 'cafe' | 'beauty';
export type StampIcon = 'scissors' | 'comb' | 'cup' | 'bean' | 'mark' | 'leaf';

export const STAMP_ICONS: readonly StampIcon[] = ['scissors', 'comb', 'cup', 'bean', 'mark', 'leaf'];

export interface ProgramInput {
  template: TemplateId;
  shopName: string;
  accent: string;
  stampIcon: StampIcon;
  stampsRequired: number;
  rewardText: string;
  rewardTerms: string;
  bookingUrl?: string | null;
}

export interface TemplateDef {
  id: TemplateId;
  label: string;
  blurb: string;
  defaults: ProgramInput;
  /** card palette for previews (background, ink) — accent comes from the program */
  surface: string;
  ink: string;
  font: 'serif' | 'grotesk' | 'rounded';
}

export const TEMPLATES: Record<TemplateId, TemplateDef> = {
  barber: {
    id: 'barber',
    label: 'Barber',
    blurb: 'Straight-razor classic. Tenth cut on the house.',
    surface: '#1C1A17',
    ink: '#F4EFE6',
    font: 'serif',
    defaults: {
      template: 'barber',
      shopName: 'Shannon Street Barbers',
      accent: '#C8553D',
      stampIcon: 'scissors',
      stampsRequired: 9,
      rewardText: 'Free skin fade',
      rewardTerms: 'One stamp per paid cut. Reward valid for one standard cut, not beard add-ons. No cash value.',
      bookingUrl: null,
    },
  },
  cafe: {
    id: 'cafe',
    label: 'Café',
    blurb: 'Counter-friendly coffee card. Every 8th cup free.',
    surface: '#F3EBDD',
    ink: '#2B2118',
    font: 'grotesk',
    defaults: {
      template: 'cafe',
      shopName: 'Little Milk Bar',
      accent: '#2F6B4F',
      stampIcon: 'cup',
      stampsRequired: 7,
      rewardText: 'Any regular coffee on us',
      rewardTerms: 'One stamp per paid hot drink. Reward is one regular-size coffee. No cash value.',
      bookingUrl: null,
    },
  },
  beauty: {
    id: 'beauty',
    label: 'Beauty',
    blurb: 'Soft, considered, yours. Use your own mark.',
    surface: '#F7EEF0',
    ink: '#3A2430',
    font: 'rounded',
    defaults: {
      template: 'beauty',
      shopName: 'Juniper Brow Studio',
      accent: '#8E3B5E',
      stampIcon: 'mark',
      stampsRequired: 6,
      rewardText: '€15 off your next brow lamination',
      rewardTerms: 'One stamp per paid treatment over €20. Reward applies to one treatment. No cash value.',
      bookingUrl: null,
    },
  },
};

export interface FieldError {
  field: keyof ProgramInput;
  message: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Server and client share this validation. Returns a normalised copy or field errors. */
export function validateProgram(raw: unknown): { ok: true; value: ProgramInput } | { ok: false; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (k: keyof ProgramInput, min: number, max: number): string => {
    const v = r[k];
    if (typeof v !== 'string') {
      errors.push({ field: k, message: 'Required' });
      return '';
    }
    const t = v.trim().replace(/\s+/g, ' ');
    if (t.length < min) errors.push({ field: k, message: `At least ${min} characters` });
    if (t.length > max) errors.push({ field: k, message: `At most ${max} characters` });
    if (/[<>]/.test(t)) errors.push({ field: k, message: 'Angle brackets are not allowed' });
    return t;
  };
  const template = r.template;
  if (template !== 'barber' && template !== 'cafe' && template !== 'beauty') {
    errors.push({ field: 'template', message: 'Pick one of the three templates' });
  }
  const shopName = str('shopName', 2, 40);
  const rewardText = str('rewardText', 3, 60);
  const rewardTerms = str('rewardTerms', 10, 300);
  const accent = typeof r.accent === 'string' && HEX.test(r.accent) ? r.accent.toUpperCase() : '';
  if (!accent) errors.push({ field: 'accent', message: 'Use a colour like #C8553D' });
  const stampIcon = r.stampIcon as StampIcon;
  if (!STAMP_ICONS.includes(stampIcon)) errors.push({ field: 'stampIcon', message: 'Pick a stamp icon' });
  const n = r.stampsRequired;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < MIN_STAMPS || n > MAX_STAMPS) {
    errors.push({ field: 'stampsRequired', message: `Between ${MIN_STAMPS} and ${MAX_STAMPS} paid visits` });
  }
  let bookingUrl: string | null = null;
  if (r.bookingUrl != null && r.bookingUrl !== '') {
    if (typeof r.bookingUrl !== 'string' || r.bookingUrl.length > 300) {
      errors.push({ field: 'bookingUrl', message: 'Booking link is too long' });
    } else {
      try {
        const u = new URL(r.bookingUrl.trim());
        if (u.protocol !== 'https:' || u.username || u.password) throw new Error('bad');
        bookingUrl = u.toString();
      } catch {
        errors.push({ field: 'bookingUrl', message: 'Use a full https:// link' });
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      template: template as TemplateId,
      shopName,
      accent,
      stampIcon,
      stampsRequired: n as number,
      rewardText,
      rewardTerms,
      bookingUrl,
    },
  };
}

/** Plain-language program status, shown to owners. */
export function statusCopy(status: 'draft' | 'test' | 'live' | 'paused', walletMode: WalletMode): string {
  switch (status) {
    case 'draft':
      return 'Draft — customers cannot join yet.';
    case 'test':
      return walletMode === 'google'
        ? 'Test — Google demo issuer. Only allow-listed Google test accounts can save the pass.'
        : 'Test — simulated wallet. Nothing is added to a real Google Wallet.';
    case 'live':
      return 'Live — customers can join and save the card to Google Wallet.';
    case 'paused':
      return 'Paused — the join QR shows a polite "not taking new members" page.';
  }
}

export type WalletMode = 'mock' | 'google' | 'off';
