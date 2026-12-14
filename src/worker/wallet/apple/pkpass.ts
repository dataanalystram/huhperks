/**
 * .pkpass bundle: pass.json + images + manifest.json (SHA-1 of every file, Apple's format) + `signature`
 * (PKCS #7 detached signature of manifest.json made with the Pass Type ID certificate, chained to Apple WWDR).
 * Zipped with STORE (no compression: the images are already PNG-compressed and it keeps the Worker CPU low).
 *
 * The signer is an interface. `MockPassSigner` makes the bundle end to end in simulated mode and writes a signature
 * file that says so; Wallet on a real iPhone REJECTS it. A real signer needs the Pass Type ID certificate + key and
 * the WWDR intermediate (docs/APPLE-WALLET.md §6) and a CMS/PKCS #7 library; nothing here hand-rolls cryptography.
 */
import { hex } from '../../lib/crypto';

export interface PassSigner {
  /** 'mock' never produces a pass a real device accepts. */
  readonly kind: 'mock' | 'pkcs7';
  /** Algorithm + key id recorded with every signed artefact (crypto agility). */
  readonly alg: string;
  readonly kid: string;
  sign(manifest: Uint8Array): Promise<Uint8Array>;
}

export class MockPassSigner implements PassSigner {
  readonly kind = 'mock' as const;
  readonly alg = 'mock-pkcs7';
  readonly kid = 'simulated';
  async sign(manifest: Uint8Array): Promise<Uint8Array> {
    const digest = hex(await crypto.subtle.digest('SHA-256', manifest as BufferSource));
    return new TextEncoder().encode(`HUHPERKS-SIMULATED-SIGNATURE alg=${this.alg} kid=${this.kid} sha256(manifest)=${digest}\nNot signed by Apple. A real device rejects this pass.\n`);
  }
}

/** Real signer slot: refuses until the certificates exist (APPLE_PASS_CERT / APPLE_PASS_KEY / APPLE_WWDR_CERT). */
export class UnconfiguredPkcs7Signer implements PassSigner {
  readonly kind = 'pkcs7' as const;
  readonly alg = 'pkcs7-rsa-sha256';
  readonly kid = 'not-configured';
  async sign(): Promise<Uint8Array> {
    throw new Error('Apple pass signing is not configured: Pass Type ID certificate, key and WWDR certificate are missing');
  }
}

export async function sha1Hex(b: Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-1', b as BufferSource));
}

export async function buildManifest(files: Record<string, Uint8Array>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const name of Object.keys(files).sort()) out[name] = await sha1Hex(files[name]!);
  return out;
}

// ---------------------------------------------------------------- minimal ZIP (STORE) writer
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStore(files: Record<string, Uint8Array>): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const name of Object.keys(files)) {
    const data = files[name]!;
    const nb = enc.encode(name);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true); lh.setUint16(28, 0, true);
    locals.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nb.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
    ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    centrals.push(new Uint8Array(ch.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const cdSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Read back a STORE zip (tests and the simulated web view). */
export function unzipStore(z: Uint8Array): Record<string, Uint8Array> {
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const out: Record<string, Uint8Array> = {};
  let o = 0;
  const dec = new TextDecoder();
  while (o + 30 <= z.length && dv.getUint32(o, true) === 0x04034b50) {
    const size = dv.getUint32(o + 18, true), nlen = dv.getUint16(o + 26, true), xlen = dv.getUint16(o + 28, true);
    const name = dec.decode(z.subarray(o + 30, o + 30 + nlen));
    out[name] = z.subarray(o + 30 + nlen + xlen, o + 30 + nlen + xlen + size);
    o += 30 + nlen + xlen + size;
  }
  return out;
}

export async function buildPkpass(passJson: unknown, images: Record<string, Uint8Array>, signer: PassSigner): Promise<{ bytes: Uint8Array; manifest: Record<string, string>; signer: { kind: string; alg: string; kid: string } }> {
  const files: Record<string, Uint8Array> = { 'pass.json': new TextEncoder().encode(JSON.stringify(passJson)), ...images };
  const manifest = await buildManifest(files);
  const mBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const signature = await signer.sign(mBytes);
  return { bytes: zipStore({ ...files, 'manifest.json': mBytes, signature }), manifest, signer: { kind: signer.kind, alg: signer.alg, kid: signer.kid } };
}
