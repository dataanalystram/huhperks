/**
 * Camera QR scanning for the counter (Stamp a card).
 *
 * Why this exists (v3 camera bug): the v2 scanner (1) refused to start at all when `BarcodeDetector` was missing
 * (Firefox, Samsung Internet, iOS Safari, and Android Chrome builds whose Play-services barcode module is absent —
 * there `getSupportedFormats()` returns []), (2) attached the stream to a hidden <video> that React then threw
 * away when the panel switched layout, so the visible preview had no stream and detection ran on a detached,
 * paused element, and (3) reported every failure as "denied". This module keeps one decoder interface with the
 * native detector when it really supports QR and a self-hosted jsQR fallback (Apache-2.0, loaded on demand), and
 * classifies camera errors so the page can say what actually went wrong.
 */

export type CamProblem = 'denied' | 'no-camera' | 'in-use' | 'insecure' | 'unsupported' | 'failed';

/** Member card codes: HP + 10 characters (see humanCode in the Worker). */
export const CARD_CODE_RE = /^HP[A-Z0-9]{10}$/;

/**
 * Pull a card code out of whatever the QR holds: the bare code (Wallet barcode), or any text containing it
 * (a link or "HP… code" label). Returns null for anything else, so a random QR never looks up a card.
 */
export function extractCode(raw: string): string | null {
  const t = raw.trim().toUpperCase();
  if (CARD_CODE_RE.test(t)) return t;
  const m = /(?:^|[^A-Z0-9])(HP[A-Z0-9]{10})(?![A-Z0-9])/.exec(t);
  return m ? m[1]! : null;
}

/** Map a getUserMedia / play() failure to something the page can explain. */
export function cameraProblem(err: unknown): CamProblem {
  const name = (err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '') || '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'no-camera';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    case 'TypeError':
    case 'NotSupportedError':
      return 'unsupported';
    default:
      return 'failed';
  }
}

/** Plain-language text for each problem (shown in the scanner panel; manual entry stays available). */
export const PROBLEM_TEXT: Record<CamProblem, string> = {
  denied: 'Camera access is blocked. Allow the camera for this site in your browser settings (the lock icon next to the address), then tap Try again. Or type the code under their QR.',
  'no-camera': 'No camera was found on this device. Type the code under their QR, or pick the customer from the list.',
  'in-use': 'The camera is busy in another app or tab. Close it and tap Try again, or type the code under their QR.',
  insecure: 'The camera only works on a secure (https) page. Open HuhPerks from its https address, or type the code under their QR.',
  unsupported: 'This browser cannot open the camera. Type the code under their QR, or pick the customer from the list.',
  failed: 'The camera did not start. Tap Try again, or type the code under their QR.',
};

/** Checks that need no permission prompt. */
export function preflight(w: { isSecureContext?: boolean; navigator?: { mediaDevices?: { getUserMedia?: unknown } } }): CamProblem | null {
  if (w.isSecureContext === false) return 'insecure';
  if (typeof w.navigator?.mediaDevices?.getUserMedia !== 'function') return 'unsupported';
  return null;
}

/** Back camera by preference (ideal, not exact, so laptops with one front camera still work). */
export function cameraConstraints(facing: 'environment' | 'user' = 'environment'): MediaStreamConstraints {
  return { audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } };
}

export interface QrDetector {
  readonly kind: 'native' | 'jsqr';
  detect(v: HTMLVideoElement): Promise<string[]>;
}

type NativeCtor = {
  new (o: { formats: string[] }): { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
  getSupportedFormats?: () => Promise<string[]>;
};

/** Native BarcodeDetector when it supports QR codes; otherwise the bundled jsQR decoder. */
export async function createDetector(w: { BarcodeDetector?: NativeCtor } = window as never): Promise<QrDetector> {
  const Native = w.BarcodeDetector;
  if (Native) {
    try {
      const formats = Native.getSupportedFormats ? await Native.getSupportedFormats() : ['qr_code'];
      if (formats.includes('qr_code')) {
        const det = new Native({ formats: ['qr_code'] });
        return { kind: 'native', detect: async (v) => (await det.detect(v)).map((c) => c.rawValue) };
      }
    } catch {
      /* fall through to jsQR */
    }
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return {
    kind: 'jsqr',
    async detect(v) {
      if (!ctx || v.readyState < 2 || !v.videoWidth) return [];
      const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
      const w2 = Math.round(v.videoWidth * scale);
      const h2 = Math.round(v.videoHeight * scale);
      if (canvas.width !== w2) canvas.width = w2;
      if (canvas.height !== h2) canvas.height = h2;
      ctx.drawImage(v, 0, 0, w2, h2);
      const img = ctx.getImageData(0, 0, w2, h2);
      const hit = jsQR(img.data, w2, h2, { inversionAttempts: 'attemptBoth' });
      return hit ? [hit.data] : [];
    },
  };
}

/** Torch support on the live track (Android Chrome exposes it; most others do not). */
export function hasTorch(track: MediaStreamTrack | undefined): boolean {
  const caps = (track as (MediaStreamTrack & { getCapabilities?: () => Record<string, unknown> }) | undefined)?.getCapabilities?.();
  return Boolean(caps && (caps as { torch?: boolean }).torch);
}
