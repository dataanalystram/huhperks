import { describe, expect, it } from 'vitest';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { cameraConstraints, cameraProblem, createDetector, extractCode, hasTorch, preflight, PROBLEM_TEXT } from '../../src/web/lib/scan';

/** Render a QR into an RGBA buffer the way a camera frame arrives (scale px per module, 4-module quiet zone). */
function qrFrame(text: string, scale = 6) {
  const q = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = q.modules.size;
  const size = (n + 8) * scale;
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      if (q.modules.get(y, x))
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) {
            const i = (((y + 4) * scale + dy) * size + (x + 4) * scale + dx) * 4;
            data[i] = data[i + 1] = data[i + 2] = 0;
          }
  return { data, size };
}

describe('scanner: card codes', () => {
  it('accepts the bare Wallet barcode value and normalises case/space', () => {
    expect(extractCode('HPABCDEFGHJK')).toBe('HPABCDEFGHJK');
    expect(extractCode('  hpabcdefghjk \n')).toBe('HPABCDEFGHJK');
  });
  it('finds a code inside a link or label', () => {
    expect(extractCode('https://perks.example/card?code=HP23456789AB')).toBe('HP23456789AB');
    expect(extractCode('Card HP23456789AB')).toBe('HP23456789AB');
  });
  it('rejects anything else (join QR, random text, too long)', () => {
    expect(extractCode('https://perks.example/j/JABCDEFGHJKM')).toBeNull();
    expect(extractCode('HPABCDEFGHJKX')).toBeNull();
    expect(extractCode('')).toBeNull();
  });
});

describe('scanner: camera errors', () => {
  it('classifies getUserMedia failures', () => {
    const e = (name: string) => Object.assign(new Error('x'), { name });
    expect(cameraProblem(e('NotAllowedError'))).toBe('denied');
    expect(cameraProblem(e('SecurityError'))).toBe('denied');
    expect(cameraProblem(e('NotFoundError'))).toBe('no-camera');
    expect(cameraProblem(e('OverconstrainedError'))).toBe('no-camera');
    expect(cameraProblem(e('NotReadableError'))).toBe('in-use');
    expect(cameraProblem(e('TypeError'))).toBe('unsupported');
    expect(cameraProblem(e('NotSupportedError'))).toBe('unsupported');
    expect(cameraProblem('weird')).toBe('failed');
    for (const t of Object.values(PROBLEM_TEXT)) expect(t).toMatch(/code|list/); // manual entry always offered
  });
  it('preflight: insecure page and missing mediaDevices', () => {
    expect(preflight({ isSecureContext: false, navigator: { mediaDevices: { getUserMedia: () => 0 } } })).toBe('insecure');
    expect(preflight({ isSecureContext: true, navigator: {} })).toBe('unsupported');
    expect(preflight({ isSecureContext: true, navigator: { mediaDevices: { getUserMedia: () => 0 } } })).toBeNull();
  });
  it('asks for the back camera as a preference, never as a hard requirement', () => {
    const c = cameraConstraints();
    expect(c.audio).toBe(false);
    expect((c.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' });
  });
  it('torch only when the track says so', () => {
    expect(hasTorch(undefined)).toBe(false);
    expect(hasTorch({ getCapabilities: () => ({ torch: true }) } as never)).toBe(true);
    expect(hasTorch({ getCapabilities: () => ({}) } as never)).toBe(false);
  });
});

describe('scanner: decoders', () => {
  it('uses BarcodeDetector only when it really supports qr_code', async () => {
    class Det { constructor(public o: unknown) {} async detect() { return [{ rawValue: 'HPABCDEFGHJK' }]; } static async getSupportedFormats() { return ['qr_code', 'ean_13']; } }
    const d = await createDetector({ BarcodeDetector: Det as never });
    expect(d.kind).toBe('native');
    expect(await d.detect({} as never)).toEqual(['HPABCDEFGHJK']);
  });
  it('falls back to jsQR when the native detector lists no QR support (Android without the barcode module)', async () => {
    class Det { static async getSupportedFormats() { return []; } }
    const g = globalThis as { document?: unknown };
    const had = g.document;
    g.document = { createElement: () => ({ getContext: () => null }) };
    try {
      expect((await createDetector({ BarcodeDetector: Det as never })).kind).toBe('jsqr');
      expect((await createDetector({})).kind).toBe('jsqr');
    } finally {
      g.document = had;
    }
  });
  it('the bundled jsQR decoder reads a HuhPerks card QR from a frame', () => {
    const { data, size } = qrFrame('HP23456789AB');
    const hit = jsQR(data, size, size);
    expect(extractCode(hit!.data)).toBe('HP23456789AB');
  });
});
