// RS256 JWT signing with WebCrypto (no Node APIs, runs in Workers).
import { b64url, b64urlDecode } from '../lib/crypto';

export function pemToPkcs8(pem: string): Uint8Array {
  const body = pem
    .replace(/\\n/g, '\n') // keys pasted from JSON often keep literal \n
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  if (!body || /BEGIN RSA PRIVATE KEY/.test(pem)) throw new Error('Expected a PKCS#8 "BEGIN PRIVATE KEY" service-account key');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

export function importRsaKey(pem: string): Promise<CryptoKey> {
  let k = keyCache.get(pem);
  if (!k) {
    k = crypto.subtle.importKey('pkcs8', pemToPkcs8(pem) as BufferSource, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    keyCache.set(pem, k);
    k.catch(() => keyCache.delete(pem));
  }
  return k;
}

export async function signJwtRS256(payload: Record<string, unknown>, pem: string, kid?: string): Promise<string> {
  const header = { alg: 'RS256', typ: 'JWT', ...(kid ? { kid } : {}) };
  const enc = new TextEncoder();
  const h = b64url(enc.encode(JSON.stringify(header)));
  const p = b64url(enc.encode(JSON.stringify(payload)));
  const key = await importRsaKey(pem);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${h}.${p}`));
  return `${h}.${p}.${b64url(sig)}`;
}

/** Decode without verifying (tests and debugging only). */
export function decodeJwt(jwt: string): { header: Record<string, unknown>; payload: Record<string, unknown> } {
  const [h, p] = jwt.split('.');
  const dec = new TextDecoder();
  return {
    header: JSON.parse(dec.decode(b64urlDecode(h!))),
    payload: JSON.parse(dec.decode(b64urlDecode(p!))),
  };
}
